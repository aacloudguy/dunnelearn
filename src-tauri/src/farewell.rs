//! What is left to do on other programs' behalf when DunneLearn quits: take its models out of
//! Ollama's memory and give back its turn (DunneTurnstile). The page knows what that is but is
//! gone too soon to do it, so it says so here beforehand (core/engines/turnstile.ts, `note`).

use std::collections::BTreeMap;
use std::sync::Mutex;
use std::time::Duration;

use reqwest::Url;
use serde::Deserialize;

use crate::turnstile;

/// Quitting waits for this at most, each.
const UNLOAD: Duration = Duration::from_millis(2500);
const RELEASE: Duration = Duration::from_millis(1500);

#[derive(Debug, Clone, Deserialize)]
pub struct Model {
    host: String,
    model: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Farewell {
    base: String,
    id: String,
    token: Option<String>,
    fingerprint: Option<String>,
    models: Vec<Model>,
}

#[derive(Default)]
pub struct AtQuit(Mutex<Option<Farewell>>);

impl AtQuit {
    pub fn set(&self, farewell: Option<Farewell>) {
        *self.0.lock().unwrap_or_else(|p| p.into_inner()) = farewell;
    }
    pub fn take(&self) -> Option<Farewell> {
        self.0.lock().unwrap_or_else(|p| p.into_inner()).take()
    }
}

/// The models first: the next in line may start as soon as the turn is back.
pub async fn say(f: Farewell) {
    for m in &f.models {
        let _ = tokio::time::timeout(UNLOAD, unload(m)).await;
    }
    let _ = tokio::time::timeout(RELEASE, release(&f)).await;
}

async fn unload(m: &Model) -> Result<(), String> {
    let url = Url::parse(&format!("{}/api/generate", m.host.trim_end_matches('/'))).map_err(|e| e.to_string())?;
    let body = serde_json::json!({ "model": m.model, "keep_alive": 0 }).to_string();
    let post = turnstile::plain_client()?.post(url).header("Content-Type", "application/json").body(body);
    post.send().await.map(drop).map_err(|e| e.to_string())
}

async fn release(f: &Farewell) -> Result<(), String> {
    let base = Url::parse(&f.base).map_err(|e| e.to_string())?;
    if base.scheme() == "https" {
        let fields = BTreeMap::from([("id".to_string(), f.id.clone())]);
        let request = turnstile::Request::release(&f.base, fields, f.token.clone(), f.fingerprint.clone());
        return turnstile::send(request).await.map(drop);
    }
    // This computer's own: plain http, no token.
    if !matches!(base.host_str(), Some("127.0.0.1" | "localhost" | "[::1]")) {
        return Err("not on this computer".into());
    }
    let mut url = base;
    url.set_path("/release");
    let form = url.clone().query_pairs_mut().clear().append_pair("id", &f.id).finish().query().unwrap_or_default().to_string();
    let post = turnstile::plain_client()?.post(url).header("Content-Type", "application/x-www-form-urlencoded").body(form);
    post.send().await.map(drop).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    #[tokio::test]
    async fn the_model_leaves_before_the_turn_goes_back() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let here = format!("http://{}", listener.local_addr().unwrap());
        let heard = Arc::new(Mutex::new(Vec::new()));
        let log = heard.clone();
        tokio::spawn(async move {
            while let Ok((mut tcp, _)) = listener.accept().await {
                let mut got = Vec::new();
                let mut part = [0; 2048];
                while !got.windows(4).any(|w| w == b"\r\n\r\n") || !(got.ends_with(b"}") || got.ends_with(b"id=c1")) {
                    let n = tcp.read(&mut part).await.unwrap();
                    if n == 0 {
                        break;
                    }
                    got.extend_from_slice(&part[..n]);
                }
                log.lock().unwrap().push(String::from_utf8_lossy(&got).into_owned());
                let _ = tcp.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}").await;
            }
        });
        let models = vec![Model { host: here.clone(), model: "m:1".into() }];
        say(Farewell { base: here, id: "c1".into(), token: None, fingerprint: None, models }).await;
        let heard = heard.lock().unwrap();
        assert_eq!(heard.len(), 2, "{heard:?}");
        assert!(heard[0].starts_with("POST /api/generate") && heard[0].contains("\"keep_alive\":0") && heard[0].contains("m:1"));
        assert!(heard[1].starts_with("POST /release") && heard[1].ends_with("id=c1"));
    }

    #[tokio::test]
    async fn a_silent_computer_holds_quitting_up_only_briefly() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap(); // takes calls, never answers
        let here = format!("http://{}", listener.local_addr().unwrap());
        let models = vec![Model { host: here.clone(), model: "m".into() }];
        let began = std::time::Instant::now();
        say(Farewell { base: here, id: "c".into(), token: None, fingerprint: None, models }).await;
        assert!(began.elapsed() < Duration::from_secs(5));
    }

    #[tokio::test]
    async fn a_turn_elsewhere_is_never_given_back_over_plain_http() {
        let f = Farewell { base: "http://192.168.1.20:7790".into(), id: "c".into(), token: None, fingerprint: None, models: vec![] };
        assert_eq!(release(&f).await.unwrap_err(), "not on this computer");
    }
}
