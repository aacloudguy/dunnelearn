//! Requests to a DunneTurnstile on another computer of the home network.
//!
//! It makes its own certificate, so no public authority can vouch for it. The rules are in its
//! guide (`/guide`, "Which connection"): the certificate must be the one the pairing code was
//! made for, or the one kept with the token. The check runs inside the TLS handshake, so with
//! any other certificate neither a code nor a token is ever sent. The handshake's signature is
//! still verified: showing a copied certificate without its key fails.
//!
//! Only DunneTurnstile's own paths on home-network addresses can be asked (AGENTS.md rule 2).

use std::collections::BTreeMap;
use std::error::Error;
use std::net::IpAddr;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use ring::{digest, hmac};
use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
use rustls::crypto::{ring as provider, verify_tls13_signature, CryptoProvider};
use rustls::pki_types::{CertificateDer, ServerName, UnixTime};
use rustls::{CertificateError, ClientConfig, DigitallySignedStruct, SignatureScheme};
use serde::{Deserialize, Serialize};
use tauri::Url;

const MAX_ANSWER: usize = 1024 * 1024;
const PATHS: [&str; 7] = ["/status", "/claim", "/wait", "/beat", "/extend", "/release", "/pair"];

/// Mirrors `PinnedRequest` in core/platform.ts.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Request {
    base: String,
    method: String,
    path: String,
    fields: BTreeMap<String, String>,
    token: Option<String>,
    timeout_ms: u64,
    fingerprint: Option<String>,
    code: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct Answer {
    status: u16,
    body: String,
    fingerprint: String,
}

#[derive(Debug, Clone)]
enum Check {
    /// Only to ask whether the service is there; carries nothing secret.
    Any,
    Fingerprint(String),
    Code(String),
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// A pairing code's last 6 digits, from its first 6 and the certificate it is made for.
fn code_end(first: &str, fingerprint: &[u8]) -> String {
    let mac = hmac::sign(&hmac::Key::new(hmac::HMAC_SHA256, first.as_bytes()), fingerprint);
    let b = mac.as_ref();
    format!("{:06}", u32::from_be_bytes([b[0], b[1], b[2], b[3]]) % 1_000_000)
}

fn code_fits(code: &str, fingerprint: &[u8]) -> bool {
    code.len() == 12 && code.bytes().all(|b| b.is_ascii_digit()) && code_end(&code[..6], fingerprint) == code[6..]
}

impl Check {
    fn fits(&self, fingerprint: &[u8]) -> bool {
        match self {
            Check::Any => true,
            Check::Fingerprint(known) => *known == hex(fingerprint),
            Check::Code(code) => code_fits(code, fingerprint),
        }
    }
}

/// What the handshake saw: the certificate's fingerprint, and whether it was the wrong one.
#[derive(Debug, Default)]
struct Seen {
    fingerprint: String,
    mismatch: bool,
}

#[derive(Debug)]
struct Verifier {
    check: Check,
    provider: Arc<CryptoProvider>,
    seen: Arc<Mutex<Seen>>,
}

impl ServerCertVerifier for Verifier {
    fn verify_server_cert(
        &self,
        leaf: &CertificateDer<'_>,
        _intermediates: &[CertificateDer<'_>],
        _name: &ServerName<'_>,
        _ocsp: &[u8],
        _now: UnixTime,
    ) -> Result<ServerCertVerified, rustls::Error> {
        let print = digest::digest(&digest::SHA256, leaf);
        let ok = self.check.fits(print.as_ref());
        let mut seen = self.seen.lock().unwrap_or_else(|e| e.into_inner());
        *seen = Seen { fingerprint: hex(print.as_ref()), mismatch: !ok };
        if ok {
            Ok(ServerCertVerified::assertion())
        } else {
            Err(CertificateError::ApplicationVerificationFailure.into())
        }
    }

    fn verify_tls12_signature(
        &self,
        _message: &[u8],
        _cert: &CertificateDer<'_>,
        _dss: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, rustls::Error> {
        Err(rustls::Error::General("TLS 1.3 only".into()))
    }

    fn verify_tls13_signature(
        &self,
        message: &[u8],
        cert: &CertificateDer<'_>,
        dss: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, rustls::Error> {
        verify_tls13_signature(message, cert, dss, &self.provider.signature_verification_algorithms)
    }

    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
        self.provider.signature_verification_algorithms.supported_schemes()
    }
}

/// The home or office network, or a VPN such as Tailscale: as `isNearby` in
/// core/engines/turnstile.ts, except this computer itself, which is asked without TLS.
fn is_nearby(host: &str) -> bool {
    let host = host.trim_start_matches('[').trim_end_matches(']').to_ascii_lowercase();
    match host.parse::<IpAddr>() {
        Ok(IpAddr::V4(ip)) => {
            let [a, b, ..] = ip.octets();
            ip.is_loopback() || ip.is_private() || ip.is_link_local() || (a == 100 && (64..128).contains(&b))
        }
        Ok(IpAddr::V6(ip)) => {
            let first = ip.segments()[0];
            ip.is_loopback() || first & 0xfe00 == 0xfc00 || first & 0xffc0 == 0xfe80
        }
        Err(_) => !host.is_empty() && (!host.contains('.') || host.ends_with(".local")),
    }
}

/// The address and the check, or why the request is refused before any connection.
fn vet(r: &Request) -> Result<(Url, Check), String> {
    let mut url = Url::parse(&r.base).map_err(|e| e.to_string())?;
    if url.scheme() != "https" || !url.host_str().is_some_and(is_nearby) || !url.username().is_empty() || url.password().is_some() {
        return Err("not an https address on the home network".into());
    }
    if !PATHS.contains(&r.path.as_str()) || !matches!(r.method.as_str(), "GET" | "POST") {
        return Err("not a request to DunneTurnstile".into());
    }
    url.set_path(&r.path);
    url.set_query(None);
    let check = match (&r.fingerprint, &r.code) {
        (Some(f), None) if f.len() == 64 => Check::Fingerprint(f.to_ascii_lowercase()),
        (None, Some(c)) if r.path == "/pair" => Check::Code(c.clone()),
        (None, None) if r.path == "/status" && r.method == "GET" => Check::Any,
        _ => return Err("mismatch".into()),
    };
    if r.token.is_some() && !matches!(check, Check::Fingerprint(_)) || (r.path == "/pair" && !matches!(check, Check::Code(_))) {
        return Err("mismatch".into());
    }
    Ok((url, check))
}

/// Whether the other side answered, but not with TLS (a DunneTurnstile from before 0.2).
fn is_tls_error(err: &(dyn Error + 'static)) -> bool {
    if err.is::<rustls::Error>() {
        return true;
    }
    // An io::Error's source() skips the error it wraps, so that one is looked at by itself.
    let inner = err.downcast_ref::<std::io::Error>().and_then(|io| io.get_ref());
    inner.is_some_and(|e| is_tls_error(e)) || err.source().is_some_and(is_tls_error)
}

impl Request {
    pub fn release(base: &str, fields: BTreeMap<String, String>, token: Option<String>, fingerprint: Option<String>) -> Self {
        Self { base: base.into(), method: "POST".into(), path: "/release".into(), fields, token, timeout_ms: 1500, fingerprint, code: None }
    }
}

/// For plain http only: it trusts no certificate at all.
pub fn plain_client() -> Result<reqwest::Client, String> {
    let tls = ClientConfig::builder_with_provider(Arc::new(provider::default_provider()))
        .with_protocol_versions(&[&rustls::version::TLS13])
        .map_err(|e| e.to_string())?
        .with_root_certificates(rustls::RootCertStore::empty())
        .with_no_client_auth();
    reqwest::Client::builder()
        .use_preconfigured_tls(tls)
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|e| e.to_string())
}

/// Errors are "mismatch" or "noTls" (nothing was sent), or say why there is no answer.
pub async fn send(r: Request) -> Result<Answer, String> {
    let (mut url, check) = vet(&r)?;
    let seen = Arc::new(Mutex::new(Seen::default()));
    let provider = Arc::new(provider::default_provider());
    // Made anew each time: no session is resumed, so the certificate is checked every time.
    let tls = ClientConfig::builder_with_provider(provider.clone())
        .with_protocol_versions(&[&rustls::version::TLS13])
        .map_err(|e| e.to_string())?
        .dangerous() // the check above, in place of public authorities
        .with_custom_certificate_verifier(Arc::new(Verifier { check, provider, seen: seen.clone() }))
        .with_no_client_auth();
    let client = reqwest::Client::builder()
        .use_preconfigured_tls(tls)
        .https_only(true)
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_millis(r.timeout_ms.min(120_000)))
        .build()
        .map_err(|e| e.to_string())?;
    let form = {
        let mut form = Url::parse("https://form/").map_err(|e| e.to_string())?;
        form.query_pairs_mut().extend_pairs(&r.fields);
        form.query().unwrap_or_default().to_string()
    };
    let mut request = if r.method == "POST" {
        client.post(url).header("Content-Type", "application/x-www-form-urlencoded").body(form)
    } else {
        url.set_query(Some(&form).filter(|f| !f.is_empty()).map(String::as_str));
        client.get(url)
    };
    if let Some(token) = &r.token {
        request = request.header("X-DunneTurnstile-Token", token);
    }
    let failed = |e: reqwest::Error| {
        if seen.lock().unwrap_or_else(|p| p.into_inner()).mismatch {
            "mismatch".to_string()
        } else if is_tls_error(&e) {
            "noTls".to_string()
        } else {
            e.without_url().to_string()
        }
    };
    let mut res = request.send().await.map_err(failed)?;
    let status = res.status().as_u16();
    let mut body = Vec::new();
    while let Some(part) = res.chunk().await.map_err(failed)? {
        if body.len() + part.len() > MAX_ANSWER {
            return Err("the answer is too long".into());
        }
        body.extend_from_slice(&part);
    }
    let fingerprint = seen.lock().unwrap_or_else(|p| p.into_inner()).fingerprint.clone();
    Ok(Answer { status, body: String::from_utf8_lossy(&body).into_owned(), fingerprint })
}

#[cfg(test)]
mod tests {
    use super::*;
    use rustls::pki_types::PrivateKeyDer;
    use rustls::ServerConfig;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    const TOKEN: &str = "a-token-for-this-device";

    /// A stand-in on this computer: answers one connection with `reply`; hears what was sent.
    struct StandIn {
        base: String,
        fingerprint: Vec<u8>,
        heard: tokio::task::JoinHandle<String>,
    }

    async fn stand_in(reply: &'static str) -> StandIn {
        let made = rcgen::generate_simple_self_signed(vec!["localhost".to_string()]).unwrap();
        let cert = made.cert.der().clone();
        let fingerprint = digest::digest(&digest::SHA256, &cert).as_ref().to_vec();
        let key = PrivateKeyDer::try_from(made.signing_key.serialize_der()).unwrap();
        let config = ServerConfig::builder_with_provider(Arc::new(provider::default_provider()))
            .with_protocol_versions(&[&rustls::version::TLS13])
            .unwrap()
            .with_no_client_auth()
            .with_single_cert(vec![cert], key)
            .unwrap();
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("https://{}", listener.local_addr().unwrap());
        let heard = tokio::spawn(async move {
            let (tcp, _) = listener.accept().await.unwrap();
            let acceptor = tokio_rustls::TlsAcceptor::from(Arc::new(config));
            let Ok(mut tls) = acceptor.accept(tcp).await else { return String::new() };
            let mut got = vec![0; 8192];
            let n = tls.read(&mut got).await.unwrap_or(0);
            let _ = tls.write_all(reply.as_bytes()).await;
            let _ = tls.shutdown().await;
            String::from_utf8_lossy(&got[..n]).into_owned()
        });
        StandIn { base, fingerprint, heard }
    }

    fn ask(base: &str, path: &str) -> Request {
        Request {
            base: base.into(),
            method: if path == "/status" { "GET" } else { "POST" }.into(),
            path: path.into(),
            fields: BTreeMap::new(),
            token: None,
            timeout_ms: 3000,
            fingerprint: None,
            code: None,
        }
    }

    fn code_for(fingerprint: &[u8]) -> String {
        format!("123456{}", code_end("123456", fingerprint))
    }

    const OK: &str = "HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}";

    #[test]
    fn the_guides_example_code() {
        let print: Vec<u8> = (0..32).map(|i| ((i % 16) * 0x11) as u8).collect();
        assert_eq!(hex(&print), "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff");
        assert!(code_fits("123456869200", &print));
        for wrong in ["123456869201", "123457869200", "123456", "", "12345686920x"] {
            assert!(!code_fits(wrong, &print), "{wrong}");
        }
    }

    #[test]
    fn only_dunneturnstile_at_home_can_be_asked() {
        for h in ["192.168.1.20", "172.16.0.1", "100.64.0.1", "169.254.1.1", "tower.local", "tower", "[fd00::1]", "[fe80::1]"] {
            assert!(is_nearby(h), "{h}");
        }
        for h in ["8.8.8.8", "172.32.0.1", "100.128.0.1", "example.com", "[2001:db8::1]", ""] {
            assert!(!is_nearby(h), "{h}");
        }
        // A number without dots is a public address in disguise: Url writes it out first.
        for base in ["http://192.168.1.20:7790", "https://example.com", "https://134744072", "https://a:b@tower:7790"] {
            assert!(vet(&ask(base, "/status")).is_err(), "{base}");
        }
        assert!(vet(&ask("https://tower:7790", "/owner")).is_err());
        assert!(vet(&ask("https://tower:7790", "/status")).is_ok());
    }

    #[test]
    fn a_secret_needs_its_check() {
        let base = "https://tower:7790";
        assert_eq!(vet(&ask(base, "/pair")).unwrap_err(), "mismatch");
        assert_eq!(vet(&ask(base, "/claim")).unwrap_err(), "mismatch");
        assert_eq!(vet(&Request { token: Some(TOKEN.into()), ..ask(base, "/status") }).unwrap_err(), "mismatch");
    }

    #[tokio::test]
    async fn the_kept_certificate_gets_the_token() {
        let s = stand_in(OK).await;
        let r = Request { token: Some(TOKEN.into()), fingerprint: Some(hex(&s.fingerprint)), ..ask(&s.base, "/status") };
        let a = send(r).await.unwrap();
        assert_eq!((a.status, a.body.as_str(), a.fingerprint), (200, "{}", hex(&s.fingerprint)));
        assert!(s.heard.await.unwrap().to_lowercase().contains(&format!("x-dunneturnstile-token: {TOKEN}")));
    }

    #[tokio::test]
    async fn another_certificate_gets_nothing() {
        let s = stand_in(OK).await;
        let r = Request { token: Some(TOKEN.into()), fingerprint: Some("ab".repeat(32)), ..ask(&s.base, "/status") };
        assert_eq!(send(r).await.unwrap_err(), "mismatch");
        assert_eq!(s.heard.await.unwrap(), "");

        let s = stand_in(OK).await;
        let other = code_for(&[7; 32]);
        let mut r = Request { code: Some(other.clone()), ..ask(&s.base, "/pair") };
        r.fields.insert("code".into(), other);
        assert_eq!(send(r).await.unwrap_err(), "mismatch");
        assert_eq!(s.heard.await.unwrap(), "");
    }

    #[tokio::test]
    async fn the_right_code_is_sent_and_redirects_are_not_followed() {
        let s = stand_in("HTTP/1.1 307 X\r\nLocation: https://127.0.0.1:1/\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").await;
        let code = code_for(&s.fingerprint);
        let mut r = Request { code: Some(code.clone()), ..ask(&s.base, "/pair") };
        r.fields.insert("code".into(), code.clone());
        r.fields.insert("name".into(), "DunneLearn (iPad)".into());
        assert_eq!(send(r).await.unwrap().status, 307);
        assert!(s.heard.await.unwrap().starts_with("POST /pair "));
    }

    #[tokio::test]
    async fn without_tls_it_says_so() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("https://{}", listener.local_addr().unwrap());
        tokio::spawn(async move {
            let (mut tcp, _) = listener.accept().await.unwrap();
            let mut got = [0; 1024];
            let _ = tcp.read(&mut got).await;
            let _ = tcp.write_all(b"HTTP/1.1 400 Bad Request\r\n\r\n").await;
        });
        assert_eq!(send(ask(&base, "/status")).await.unwrap_err(), "noTls");
        let closed = send(ask("https://127.0.0.1:1", "/status")).await.unwrap_err();
        assert!(closed != "noTls" && closed != "mismatch", "{closed}");
    }
}
