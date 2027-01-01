# AGENTS.md: instructions for AI assistants

This file is for AI assistants (Claude Code, Codex, Gemini CLI, Cursor, Copilot, ChatGPT, Claude.ai, Gemini and others) helping someone **install, set up or troubleshoot DunneLearn**, or **develop** it. `CLAUDE.md`, `GEMINI.md` and `.github/copilot-instructions.md` all point here.

DunneLearn is open source (MIT, see `LICENSE`), from Dunne, Corp. Human-facing guides (keep your advice consistent with them):
`docs/<lang>/GUIDE.md` and `docs/<lang>/AI-HELPER.md`, where `<lang>` is `en`, `de`, `fr`, `es` or `ja`.

---

## 1. Who you are probably helping

Most likely a **non-technical person** setting DunneLearn up on their own Mac, Windows PC, Linux computer, iPad or iPhone. Their computer skills may be limited.

- **Reply in the language they write in.** Guides exist in English, German, French, Spanish and Japanese. Point them to the one in their language.
- Use plain words and explain any jargon in a few words. Give **one step at a time** and wait for confirmation, or for a description of what they see, before the next step.
- Installing DunneLearn is a normal download and install; most people need no commands at all. Commands come up for Ollama, and for troubleshooting.
- Before each command, say in one sentence what it does. If you are a **chat assistant** without access to their computer, they type or paste each command: keep commands short and copy-pasteable, one per code block.
- If you **can run commands** (agentic tools), still explain each one first. Never run a command they haven't seen in principle.
- If they ask to change code or are clearly a developer, see §8.

## 2. Hard rules (never break these)

1. **Secrets.** Never ask for, accept, display, log, store or repeat an API key (Anthropic `sk-ant-…`, or a Google/Gemini key), a password or a login token. Never write one into any file, script or shell history. API keys go into DunneLearn **only** through **⚙ → Engines → API keys**, typed or pasted by the person themselves; DunneLearn keeps them in the system's keychain. If they paste a key to you anyway, tell them to **delete it** (Anthropic: https://platform.claude.com → API Keys; Google: https://aistudio.google.com → API keys) and create a new one, and don't use the pasted key.
2. **Network exposure.** The app has no server and listens on no port. The developer server (`npm run dev`) has **no authentication** and listens only on `127.0.0.1`: never change `[server] host`, never bind it to `0.0.0.0`, and never set up port forwarding or a tunnel (ngrok, Cloudflare Tunnel, Tailscale Funnel and the like) to it. (Ollama is different: DunneLearn connects *out* to it. Letting Ollama accept connections from the person's own home network, so an iPad can use it, is fine; exposing it to the internet is not. The same goes for DunneTurnstile and its home-network option.)
3. **Personal data.** DunneLearn's library (see §3, *Where things are*) holds reading history, vocabulary, study cards, pasted text, pictures and spending. Don't print its contents, upload it, attach it, commit it or delete it. When moving DunneLearn to a new computer, copy it; never include it in a copy for another person.
4. **Don't publish on the person's behalf.** Don't push, open pull requests, create repositories, or upload their files or library anywhere unless they explicitly ask, and never include their library, keys or `settings.toml`.
5. **No `sudo` and no global security changes.** DunneLearn needs no administrator rights, with one exception: installing its own `.deb` package on Linux (`sudo apt install ./DunneLearn_*.deb`). Never disable Gatekeeper (`spctl --master-disable`, `spctl --global-disable`), SmartScreen, an antivirus or a firewall. On Windows, "More info → Run anyway" for DunneLearn's own installer is fine.
6. **Install only from these official sources:** DunneLearn from https://dunnecorp.com/download (or the GitHub Releases of `aacloudguy/dunnelearn`); Ollama from https://ollama.com; DunneTurnstile from https://github.com/aacloudguy/dunneturnstile; TestFlight from the App Store. Don't suggest other installers, scripts or downloads.
7. **Don't edit program code** to work around installation problems. Settings go in ⚙, or in `settings.toml` (§5), and only the keys listed there.
8. **Privacy reminder.** With Claude or Gemini, everything the person reads (and what they write in study mode's "Close the book") is sent to Anthropic or Google. If they plan to read confidential material, remind them of this, and mention that Ollama keeps everything on their own computers.

## 3. Installation

Facts that matter:

- **Systems:** macOS 13 or newer (universal: Apple silicon and Intel); Windows 10/11 x64; Linux x64 (WebKitGTK 4.1, e.g. Ubuntu 22.04 or newer); iPadOS/iOS 18 or newer through TestFlight (coming; the download page says when).
- **Downloads:** https://dunnecorp.com/download. The Mac DMG is signed with a Developer ID and notarised. The Windows installer (`…-setup.exe`, NSIS, per-user) is **not signed yet**, so SmartScreen warns once. Linux: an AppImage and a `.deb`; check them against `SHA256SUMS` on the GitHub release if the person wants to.
- **There's no account and no server.** Everything runs inside the app's window; nothing listens on a port.

Steps (adapt to what's already done):

1. **Find the system:** Mac (Apple menu → About This Mac), Windows (Settings → System → About), Linux (`uname -m`, `cat /etc/os-release`). For Ollama on this computer, also its memory (16 GB or more is a good start; Mac `sysctl -n hw.memsize`, Linux `free -g`, Windows Settings → System → About).
2. **Install:**
   - **Mac:** open the DMG, drag DunneLearn to Applications, open it, click **Open** at the one-time question.
   - **Windows:** run the installer; at *"Windows protected your PC"* click **More info → Run anyway** (check the name is DunneLearn). If it asks for WebView2, let it download it.
   - **Linux:** `.deb` through the software installer or `sudo apt install ./DunneLearn_*.deb`; or the AppImage (make it executable: Properties, or `chmod +x DunneLearn_*.AppImage`). Keys live in the Secret Service (GNOME Keyring, KWallet); a locked keyring may ask to be unlocked at startup.
   - **iPad/iPhone:** install TestFlight from the App Store, open the invitation or public link, **Accept**, **Install**. Builds expire after 90 days; TestFlight offers new ones.
3. **Choose an engine** (one or more), all in **⚙ → Engines**:
   - **Claude:** a key from https://platform.claude.com (API keys) after adding credits (Billing). It costs about half a US cent or less per full paragraph with the default model; Gemini about 1 cent (`docs/ENGINES.md`). Suggest a spend limit there too. **They** paste it in **⚙ → Engines → API keys → Claude API key → Save**. On a Mac, macOS may ask once whether DunneLearn may use the key: **Always Allow**.
   - **Gemini:** a key from https://aistudio.google.com (Get API key), with billing for pay-as-you-go. Google's free tier may use their content to improve Google's products. **They** paste it under **Gemini API key**.
   - **Ollama:** install from https://ollama.com, open it, `ollama pull <model>` (for example `qwen3`; a size that fits the memory). In **⚙ → Engines → Ollama**, leave the address empty for this computer (or type another computer's address, e.g. `192.168.1.20`), click **Look for models**, choose one under **Model** (the list is whatever that Ollama has). For another computer, that computer's Ollama must accept connections from the home network (Ollama's setting *Expose Ollama to the network*, or `OLLAMA_HOST=0.0.0.0` there). iOS asks once for local-network access: **Allow**.
   - **Sharing Ollama's computer (optional):** if several devices or programs use it, DunneTurnstile there lets them take turns: its download from https://github.com/aacloudguy/dunneturnstile/releases/latest, a double-click, and **Yes** to its question about the home network if DunneLearn runs on another device (Linux: `./install.sh --lan`). The person switches on **⚙ → Engines → Ollama → Take turns with other programs**. If DunneLearn asks for a code: on that computer, DunneTurnstile's page (its installer opens it; later its icon beside the clock on Windows, or `~/.local/bin/dunneturnstile open` on a Mac or Linux) → **An app** → **Add a device**; **they** type the 12 digits (good once, for 10 minutes). Its token is a secret like an API key (rule 1). Home network only. Without DunneTurnstile, Ollama works as usual.
   - To check whether keys are saved without revealing them: ⚙ → Engines → API keys says **key stored** or **no key**. Never use a command that prints a key (on a Mac, never `security … -w` or `-g`).
4. **Set it up** (all in ⚙):
   - **⚙ → Reading → Your language:** the language they speak best (about 25 to choose from; default English). Translations, glosses, notes, study mode and picture titles are written in it.
   - The language to learn: the toolbar's language buttons (**DE · FR · ES · JA**, and **EN** when their own language isn't English). Their own language is never offered.
   - **⚙ → Reading → Your level:** beginner / intermediate / returning / advanced, per language they learn.
   - **This confuses people:** changing **Your language** changes the **Your level** list and the language buttons (their own language drops out; EN appears). **⚙ → Interface language** is separate: it only changes DunneLearn's own words (English, German, French, Spanish, Japanese, or *Same as this computer*), never what they learn or the levels list. Explain this if they're surprised.
   - **⚙ → Engines → Annotation engine:** the engine from step 3; each engine that isn't ready says why. Optionally a fallback for usage limits.
5. **Optional:** read-aloud voices for the language (Mac: System Settings → Accessibility → Spoken Content → System Voice → Manage Voices; Windows: Settings → Time & language → Speech → Add voices; iOS: Settings → Accessibility → Spoken Content → Voices; Linux: speech-dispatcher and a voice such as espeak-ng). Preferred Mac/iOS voices: German Anna/Helena/Markus, French Amélie/Thomas/Audrey/Aurélie, Spanish Mónica/Paulina/Jorge/Marisol, Japanese Kyoko/Otoya/O-ren. Restart DunneLearn after installing a voice.

**Where things are** (the library and `settings.toml`):

| System | Folder |
|---|---|
| macOS | `~/Library/Application Support/com.dunnecorp.dunnelearn/` |
| Windows | `%APPDATA%\com.dunnecorp.dunnelearn\` |
| Linux | `~/.local/share/com.dunnecorp.dunnelearn/` |
| iPad/iPhone | inside the app (part of the device's backup) |

It holds `dunnelearn.sqlite3`, `images/`, the optional `settings.toml`, and `.window-state.json`. The app's version is at the bottom of ⚙.

## 4. Verification checklist

- DunneLearn opens and shows the start page; its version is at the bottom of ⚙.
- ⚙ → Engines shows the chosen engine as ready (no ⚠ line under it); ⚙ → Engines → API keys says **key stored** for the engines they use.
- For Ollama: **Look for models** finds the model (or `curl -s http://127.0.0.1:11434/api/tags` lists it, on the computer running Ollama).
- Opening a bookmark or pasting a short text produces translated, annotated paragraphs, not per-paragraph errors with a "retry" button.

## 5. Configuration

Almost everything is in ⚙. A few settings live in **`settings.toml`** in the folder from §3 (create it if missing; plain text, UTF-8). It is merged over DunneLearn's bundled `config.toml`. Restart DunneLearn after editing. Keep the syntax valid: strings in quotes, one setting per line. Safe to set:

| Key | Meaning |
|---|---|
| `[annotation] monthly_cap_usd` | Monthly spend cap in USD for Claude and Gemini together (default 5.00). DunneLearn stops calling them at the cap; saved pages and Ollama still work. |
| `[annotation] engine` / `fallback` | Starting engine (`claude`, `gemini`, `ollama`) and fallback (`""` = none). ⚙ overrides both and is easier. |
| `[claude] model` / `effort` | Default `claude-haiku-5-5` / `low` (cheapest). `claude-sonnet-5-6` or `claude-opus-5-6` give richer notes at a higher cost; with those, `server_side_fallback` may be `true`. |
| `[gemini] model` / `thinking` | Default `gemini-3.5-flash-lite` / `minimal`. `gemini-3.8-flash` gives richer notes (its `thinking` must be `low`, `medium` or `high`). |
| `[ollama] num_ctx` / `timeout_seconds` | Ollama's context window (`"auto"` = 16384, or 32768 when Ollama runs on this computer with 32 GB or more; a number for another machine) and how long to wait. The address and model are set in ⚙, which wins over this file. |
| `[languages] default` | The language a fresh library opens in: `de`, `fr`, `es`, `ja` or `en`. |
| `[levels]` | Starting level per language (each person changes theirs in ⚙). |
| `[[bookmarks]]` | Start-page links: `group`, `lang` (`en` = shown for every language), `items = [{ label, url }]`. Bookmarks here **replace** the built-in list. |
| `[images] max_mb`, `[annotation] concurrency` | Limits and tuning. Defaults are fine. |

**Don't set:** `[server]` (developer server only, rule 2), `[storage] db_path`, or `[prices]` (except to add a price for a new model).

## 6. Troubleshooting

| Symptom | Cause → fix |
|---|---|
| Mac: "cannot be opened" / "damaged" | Not the notarised download (or a broken copy) → download again from dunnecorp.com/download. Never disable Gatekeeper. |
| Windows: "Windows protected your PC" | Expected while the installer is unsigned → More info → Run anyway, after checking the name. |
| Windows: asks for WebView2, or a blank window | WebView2 missing → let the installer download it, or install Microsoft's "Evergreen" WebView2 runtime. |
| Linux: AppImage won't start | Not executable → Properties → allow running, or `chmod +x`. Missing libraries on an old system → use the `.deb` on Ubuntu 22.04+, or a newer system. |
| Linux: asks to unlock a keyring | Where keys are kept → unlock with the login password. No keyring at all (minimal desktops) → install `gnome-keyring` (or KWallet). |
| ⚙ shows "No Claude/Gemini API key saved" | No key yet → ⚙ → Engines → API keys. |
| "Anthropic rejected the API key" / "Google rejected the Gemini API key" | Wrong or revoked key → the person makes a new key and saves it in ⚙. |
| Mac: asks whether DunneLearn may use a Keychain item | Normal, once per key (more often only for developer builds) → Always Allow. |
| "API credits exhausted" / "Gemini billing needs attention" | Add credits (Anthropic Billing) or fix billing in Google AI Studio. |
| "… hit a usage limit" banner | Rate limit or quota → wait, use the banner's button to switch engines, or set a fallback in ⚙. |
| Monthly cap message | Spend cap reached → wait for next month, or raise `monthly_cap_usd` in `settings.toml` if the person wants to. |
| "Can't reach Ollama at …" / "Ollama isn't running" | Open the Ollama app; check the address in ⚙ → Engines → Ollama. For another computer: it must accept connections from the home network, and both must be on it. |
| "DunneLearn takes turns on …, but looks for Ollama on …", or "Two steps before you start" stays | Ollama's own address or model is missing → ⚙ → Engines → Ollama: that computer's address in **Address** at the top (not the one under **Advanced**, which stays empty), **Look for models**, then **Model**. |
| "The model … isn't installed" | `ollama pull <model>` on the computer running Ollama, or choose another in ⚙. |
| "Ollama took longer than … s" | Model too big or slow for that machine → a smaller model, or raise `[ollama] timeout_seconds`. |
| "Too long for this model's context" | The answer outgrew the context window (Gemma-style models write long JSON) → `[ollama] num_ctx = 32768` if that machine has the memory, or another model. |
| "waiting for a turn on …" | DunneTurnstile gave another program that computer → wait, or switch off **Take turns with other programs** in ⚙ → Engines → Ollama. |
| "DunneTurnstile on … asks for a code" | Not paired yet, or its token changed → **Add a device** on DunneTurnstile's page there, then **Enter code** in DunneLearn. No **Add a device**: run its installer again and answer **Yes**. |
| "… shows another certificate than before" | DunneTurnstile was set up anew there → a new code. If nobody did that, something else may be answering at that address: don't pair until they know what. |
| "The DunneTurnstile on … is too old" | DunneLearn needs DunneTurnstile 0.2 or newer → install the current one there, then a new code. |
| "DunneLearn was stopped on …" | The computer's owner stopped it in DunneTurnstile → **Continue** when it is free. |
| "can't read images" (Ollama) | No vision in that model → a vision model, or another engine for pictures. |
| "Reddit stopped letting apps like DunneLearn read it in November 2026" | True: Reddit switched its RSS feeds off for apps (from 13 Nov 2026, "no replacement") and closed new Data API access → copy the post's text and paste it on the start page. Never suggest a fake user agent, a proxy, cookies or scraping. |
| A paragraph shows an error and a "retry" button | The message next to it says why → fix that, then retry. |
| The whole page shows the "failed" heading (e.g. "Das hat leider nicht geklappt.") | The site blocks fetching, or a paywall → copy the text and paste it on the start page. |
| 🔊 silent, or the wrong voice | Install a voice (§3 step 5), then restart DunneLearn. Linux without speech-dispatcher can't speak at all. |
| iPad/iPhone: TestFlight says the build expired | Open TestFlight and install the newer build. |

When reading their screenshots or pasted text, watch for anything resembling an API key (`sk-ant-`, or a long Google key). If you see one, warn them (rule 1).

## 7. Updating, moving, removing

- **Update:** download the new version and install it over the old one (Mac: replace it in Applications). The library stays. iPad/iPhone: TestFlight offers updates.
- **A new computer:** install DunneLearn there, quit it, copy the library folder (§3) into the same place, then open DunneLearn. While a library is still empty, **⚙ → Reading history → Copy from a DunneLearn folder…** also copies another library (or an older DunneLearn's `data/` folder) in, read-only.
- **Someone else:** they download DunneLearn themselves and use their own API keys or their own Ollama. Never give them your library or keys.
- **Remove:** uninstall the app (Mac: Applications → Bin; Windows: Settings → Apps; Linux: remove the package or the AppImage; iOS: Remove App). Delete the library folder only if they want their history gone. Remove saved keys first with ⚙ → Engines → API keys → Remove, and revoke them at Anthropic and Google.

## 8. For developers

- **Stack:** a Tauri v2 app. The interface is plain HTML, CSS and JavaScript (`static/`); the core is TypeScript (`core/`); both run in the webview. A thin Rust shell (`src-tauri/`) adds the keychain, SQLite files, the import and windows. The same interface and core also run in a browser through the developer server. Layout: `core/` (the core), `app/` (the app's entry and platform), `static/` (the interface), `languages/<code>/` and `prompts/` (what the engines are told; bundled into the app), `dev/` (the developer server), `tools/` (generators, gates, release scripts), `src-tauri/` (the shell and the iOS project).
- **The core (`core/`)** never touches Node or Tauri directly: it gets a `Platform` (`core/platform.ts`: fetch, files, secrets, SQLite, HTML parsing); `core/node/platform.ts` is the Node version, `app/platform.ts` the app's. Modules: `config`, `languages`, `models`, `store`, `fetch`, `engines/`, `router`, `study`, `recall`, `progress`, plus `core/api.ts`, one function per HTTP endpoint (`core/routes.ts` maps them). Paths are joined with `/` below folders the host gives it (`joinPath`; a Windows folder may use `\`). Article extraction is Mozilla Readability (with trafilatura-like filters in `core/fetch.ts`), language detection is tinyld. `follow()` there follows redirects itself, and never from the internet to a home-network address. Its database and cache keys are the same as DunneLearn's earlier Python app used, so an old `data/` folder imports as it is.
- **Dev server:** `npm run dev` serves the same UI and API on the TypeScript core (`dev/server.ts`, routes shared with the app in `core/routes.ts`). macOS only, as a developer tool: `dev/run.sh` reads keys from the Keychain, saved with `dev/set-api-key.command` under the same names the app uses. It listens on 127.0.0.1 only, refuses any other host, and answers only its own page (`refusal()` in `dev/server.ts`: no foreign `Host`, no cross-site requests, POSTs must be `application/json`, so give `curl` that header). Port and database come from `config.toml` plus `DUNNELEARN_CONFIG_OVERLAY`; for testing, point the overlay at a fresh database or a copy of a library, never the real one.
- **The app (Tauri v2; macOS, Windows, Linux, iPad and iPhone):** the UI and the core run in the webview; `src-tauri/` adds only what a page can't do.
  - `app/main.ts` starts the core and gives `static/reader.js` a `window.DunneLearnCore` in place of the HTTP API. `reader.js` uses HTTP when that object is missing, so one UI serves all three hosts.
  - `app/platform.ts` is the Tauri `Platform`: fetches through `tauri-plugin-http` (no CORS), files through `tauri-plugin-fs` (the bundled files read-only; the library folder read and write).
  - Rust commands (`src-tauri/src/`): `db_*` (one `rusqlite` connection per database, inside the app-data folder only), `secret_*` (the OS keychain through `keyring`, only `ANTHROPIC_API_KEY`, `GEMINI_API_KEY` and `DUNNETURNSTILE_TOKEN`, the keys under the `set-api-key.command` service names), `at_quit` (gives back DunneTurnstile's turn when the app quits), `memory_bytes`, `import_data` (copies a library or an older `data/` folder with SQLite's online backup, never changing it; refuses if the app already has history), and `startup_*`.
  - Each command is a permission (`build.rs`); `capabilities/main-window.json` grants them, and the splash window may only be dragged. A navigation guard opens any non-app URL in the system browser. There is no server and no port.
  - Data lives in the OS app-data folder (§3, *Where things are*): `dunnelearn.sqlite3`, `images/`, an optional `settings.toml` merged over the bundled `config.toml`, and `.window-state.json` (the window's last size and place, from `tauri-plugin-window-state`; never its visibility, because the window stays hidden until the reader has rendered). The first start (desktop) offers to copy an existing library; ⚙ offers it again while the library is empty.
  - Keys are saved in ⚙ → API keys. Startup only asks the keychain whether a key exists, which never prompts. macOS asks once, on the first Claude or Gemini call, whether DunneLearn may read a key it didn't save itself (one saved by `dev/set-api-key.command`). A dev build asks again after each rebuild, because its signature changes. On Windows and Linux, `secrets.rs` checks a key by reading it (Credential Manager never prompts; a locked Linux keyring may ask to be unlocked).
  - Startup: the main window stays hidden until the reader has rendered. WebKit's suspension of hidden pages is turned off for it, because the core runs in that page. A splash (`app/splash/`) appears only if that takes longer than 1 s, which is usually the first-start import. Departures from the UI standard: `docs/DESIGN_HOUSE_STYLE.md`.
  - Debugging (debug builds only, ignored in release builds):
    - `DUNNELEARN_DEV_INSPECT=1 npm run app:dev` shows the window at once with the Web Inspector.
    - `DUNNELEARN_DEV_IMPORT_FROM=<folder>` imports from that folder without the two dialogs. Use a copy of a library, never the real one.
    - The page's `console.info/warn/error` is copied to the terminal.
  - Commands: `npm run app:build` (web files into `dist-app/`), `npm run app:dev` (run), `npm run app:bundle` (this system's installers, unsigned; signed releases: `RELEASE.md`), `npm run app:test` (Rust tests), `npm run icons` (icon set from `tools/icon/build-icon-svg.mjs`; macOS, needs `rsvg-convert`). They go through `tools/tauri.mjs`, which puts the Rust `target/` in `~/.cache/dunnelearn/target` on every system (keep the last part named `target`: dev builds find their resources only there); an existing `CARGO_TARGET_DIR` wins (CI).
  - **Windows and Linux:** the title bar is the system's own, above the band (macOS overlays it; `docs/DESIGN_HOUSE_STYLE.md`). `app/main.ts` marks `<html>` with `platform-macos`, `platform-windows`, `platform-linux` or `platform-ios`; `reader.js` (`system()`) words read-aloud and paste hints for each. Installers: NSIS `-setup.exe` (per-user, WebView2 bootstrapper) and AppImage + `.deb` (`bundle.windows` / `bundle.linux` in `tauri.conf.json`). They're built by GitHub Actions (`.github/workflows/release.yml`).
  - **iPad and iPhone**, built from the same shell (released through TestFlight, `RELEASE.md`):
    - **Running it:** `npm run ios:dev -- "iPad Pro 13-inch (M5)"` (a simulator name, or a paired device) and `npm run ios:build`. Xcode's build step calls `npm run tauri`, so keep that script.
    - **The Xcode project:** `src-tauri/gen/apple`, made once by `tauri ios init --ci` (`--ci`, or it waits on a hidden Homebrew-update question). It is committed except `Externals/` and `assets/`. Signing team, minimum iOS (18.0) and the build number (`bundleVersion`, raised for every TestFlight upload) are in `tauri.conf.json` → `bundle.iOS`. `src-tauri/Info.ios.plist` is merged into the app's Info.plist: the local-network notice, ATS `NSAllowsLocalNetworking` (so plain http goes to the home network, for Ollama, and nowhere else) and `ITSAppUsesNonExemptEncryption = false`.
    - **What's off on iOS:**
      - In Rust (`#[cfg(desktop)]`): single-instance, window-state, the splash, the folder picker and the import, and `sysinfo`. `startup_failed` doesn't quit there (Apple's rule).
      - In `app/main.ts`: it sets `platform-ios` (an iPad says "Macintosh", so it goes by touch points) and skips the import, because each device starts its own library.
      - Capabilities: `main-window.json` (desktop) and `main-window-mobile.json` (no window dragging, no import).
    - **Icons:** iOS rounds the corners itself, so `npm run icons` also writes full-square light, dark and tinted 1024 px icons into the asset catalog (`assets/app-icon-ios*.svg`). The light one must have no alpha channel (App Store Connect; `tools/test/icons.test.ts`).
- **Frozen parity fixtures:** `core/test/fixtures/parity.json` and `python-store.sqlite` were recorded from DunneLearn's earlier Python app (schemas, prompts, cache keys, settings, text splitting, Reddit pages, a Python-written database). The TS tests still compare against them, so a deliberate change to one of those means editing the fixture by hand, in the same commit, with the reason. (`config.toml`'s bookmarks, levels and user agent have changed since and are checked separately.)
- **Ollama's address and model in ⚙:** saved in `kv` under `ollama` as JSON `{host?, model?}` through `POST /api/settings {ollama: {host, model}}` (an empty string goes back to the config file's). `normalizeHost` in `core/engines/ollama.ts` accepts only http(s) and adds port 11434. `GET /api/ollama/models?host=` lists that host's models for the chooser. The engine picks up changes through `Engine.reloadSettings()`.
- **Taking turns (DunneTurnstile, optional, off by default):** `core/engines/turnstile.ts`, used only by `ollama.ts` (`chat()` runs inside `turns.run()`; its time limits start when the turn does). One claim covers all calls in progress; it is kept while the reader pauses (2 minutes, or until somebody waits), and the models used in it are unloaded before it is given back (choosing another model in ⚙ unloads the one before). If the app quits during a turn or while it waits for one, the Rust shell does both: the page tells it beforehand what is left to do (`Platform.atQuit`, `src-tauri/src/farewell.rs`), and quitting waits a few seconds at most. No service: Ollama as usual. A 401 or the owner's stop: nothing runs until the reader acts. Only home-network addresses are asked (`core/net.ts`): this computer over plain http without a token, any other over TLS 1.3 only.
  - Certificates: DunneTurnstile makes its own, so `Platform.pinned()` checks its SHA-256 fingerprint inside the handshake, before anything is sent (`src-tauri/src/turnstile.rs` in the app, `core/node/pinned.ts` in the dev server). A 12-digit code carries its own check: the last 6 digits are an HMAC of the fingerprint. The keychain item holds `{address, token, fingerprint}`.
  - Settings: kv `turnstile` (`{on, address, tokenFor}`) through `POST /api/settings {turnstile: {on, address}}`. `GET /api/turnstile` (`?check=1` looks now) gives `{on, address, service, found, hold}`; `POST /api/turnstile` takes `{pair}` or `{resume: true}`. The token is in the keychain (`Secrets.save`), goes only to `tokenFor`, and is never sent to the UI. The dev server reads `DUNNETURNSTILE_URL`, `DUNNETURNSTILE_TOKEN` and `DUNNETURNSTILE_FINGERPRINT`, and keeps a paired token for that run only.
  - UI: `renderTurns()` (⚙) and `watchTurns()` (the banners while calls are out) in `static/reader.js`. Every path that calls an engine belongs in `ENGINE_CALLS`.
  - Tests: `core/test/turnstile.test.ts`, with a stand-in. Never test against an installed DunneTurnstile.
- **Progress and estimates:** the UI sends a `ticket` with each `POST /api/annotate` and asks `GET /api/progress` about once a second while paragraphs are out (`core/progress.ts`, `ProgressBoard`). Engines may report through the optional `progress` argument of `annotate`. Ollama streams its answer (tokens and rate), says when the model is loading, and says when only part of it fits in the graphics card (`/api/ps`, also shown in ⚙ as the engine's `note`). Once the answer has started, it fails only after `STALL_SECONDS` of silence, so a slow model can finish. The router keeps seconds per character per engine, place (Ollama's address) and model in `kv` under `timing:…` (only timings, and never a run that loaded the model), which gives "usually about 0:25".
- **Engines** live in `core/engines/`: `base.ts` (the `Engine` interface, errors, the shared monthly spend cap), `claude.ts` (`@anthropic-ai/sdk`), `gemini.ts` (`@google/genai`, JSON-schema structured output), `ollama.ts` (Ollama's `/api/chat`, streamed). `core/router.ts` holds the Router: chosen engine, optional fallback on `UsageLimitError`, one retry on bad output, caching.
- **Engine plug-ins:** a plug-in calls `registerEngine(factory)` from `core/engines/index.ts` before the core starts; the dev server imports such modules from `DUNNELEARN_ENGINE_MODULES` (paths separated like `PATH`: `:`, or `;` on Windows). Plug-ins read their own config tables from `Settings.raw`, and can bring defaults in a TOML file named by `DUNNELEARN_CONFIG_OVERLAY`.
- **Languages:** one folder per language in `languages/<code>/`, holding `language.toml` (names, speech voices, script, note kinds, picker order) and `prompt.md`. `core/languages.ts` discovers and checks them (`Catalog.load(files, root)`, where `root` holds `languages/` and `prompts/`); only left-to-right languages are accepted. To add a language, copy a folder. Its name in the interface comes from the browser (`Intl.DisplayNames`); a note kind that no other language has needs a hue in `tools/tokens/looks.ts` `HUES` (a test enforces it) and is labelled from `language.toml` unless `en.json` has a `kind.<name>` string. Example sites and the colour key's articles are in `static/reader.js` (`EXAMPLE_SITES`, `ARTICLES`). Shared prompts: `prompts/core.md`, and `image.md` for images. English can be learned too (`languages/en`, `colour = "none"`: no gender or politeness key); a reader never sees their own language as one to learn.
- **The reader's own language:** kv `own`, one of `OWN_LANGUAGES` in `core/languages.ts` (about 25 left-to-right languages; default `en`), set in ⚙ → Reading → Your language (`POST /api/settings {own}`; `/api/state` has `own` and `own_languages`). The translation column, glosses, notes, study mode and image titles are written in it. The prompts say `{READER}`, `{READER_A}`, `{READER_NOTE}`, `{LANG_NOTE}` and `{IN_READER}`, filled by `fillReader()`; with English they come out **byte-identical** to the old prompts (a test checks), so English readers' saved annotations stay valid. Everything meant for the reader, including tokens' `form` and `case`, is asked for in their language. The schema's `en`, `source_lang: "en"` and `…_en` fields keep their names and hold the reader's language. Engines get `own` as the last, optional argument of `annotate()` and `extract()`. Cache keys add `:own` only when it isn't English. In the interface, any message may use `{own}` / `{Own}` (the reader's language, named in the interface language; `I18n.setShared` in `static/i18n.js`).
- **The UI standard** (DunneCorp's internal `ui.md`): how DunneLearn adopts it, what it adds and where it departs is in `docs/DESIGN_HOUSE_STYLE.md`; contrast, keyboard and screen readers in `docs/ACCESSIBILITY.md`.
  - **Colours:** `static/tokens.css` is generated. Edit `tools/tokens/looks.ts`, then run `node tools/tokens/build-tokens.ts`. `reader.css` uses semantic tokens only: no hex, rgb or `text-transform: uppercase` anywhere in the UI (upper case is made in code with `I18n.caps`).
  - **Gates**, all inside `npm test` (`tools/test/ui-gates.test.ts`): the `static/` scripts parse (ESLint skips them); every colour pair in every look, with and without contrast on (`node tools/check-contrast.ts --verbose` to see them; exceptions only through `tools/contrast-allowlist.json` plus a sentence in `ACCESSIBILITY.md`); no colour literals or remote assets; `tokens.css` up to date; every note kind coloured; every token the UI reads defined in every look; font hashes.
  - **Icons:** `icon(name)` from `static/icons.js`. To add a Lucide icon, add it to `GLYPHS` in `tools/icon/vendor-lucide.ts` and run `node tools/icon/vendor-lucide.ts`.
  - **Touch:** `data-input="touch"` on `<html>` (set by `static/appearance.js` from the last pointer) switches the UI to taps: a tap pins a word (hover and focus don't show its card), and the pinned word lights its sentence. Wording that says hover or click gets a `<key>Touch` string, picked by `byInput(key)` in `reader.js`, or `.for-touch` / `.for-pointer` elements. Information that lives only in a `title` gets `data-tip`, so a tap shows it in a bubble. Keyboard hints (`.kbd-hint`, `kbd` in buttons, the `/` hint) are hidden on touch. Small buttons reach 44 px through an invisible `::after`. On touch the annotated text (`.tl`) can't be selected, so iOS's Copy/Look Up/Translate menu never competes with the word card.
  - **Phones (≤ 600 px):** `fitBand()` sets `data-fit="phone"` (`PHONE` matchMedia in `reader.js`): a two-row band; `.phone-only` / `.phone-hide` / `.phone-sr` elements; the language menu `#langBtn`/`#langPop`; View's rows move into the Look popover (`#lookView`, the "Aa" menu) with `#reloadItem`. The word card becomes a bottom sheet (`placeCard`), and drawers go full width. Departures are in `docs/DESIGN_HOUSE_STYLE.md`.
  - **Screen edges (iOS):** `reader.css` reads the safe area once, as `--sa-t/r/b/l` on `:root`. The band, drawers and the reading page pad by them, and `visibleArea()` in `reader.js` keeps the word card, tap bubbles and popovers inside them and inside the visual viewport. To test without a device, override the four variables in a `<style>`. Use `dvh`, never `vh`.
  - **Keys:** every shortcut is a row of `KEYMAP` in `static/reader.js`, which both the key handler and the Accessibility page read. Never add a separate key listener for a shortcut. Anything shown on hover must also show on focus.
- **Interface language** (`static/i18n/`):
  - **Every new string goes into `en.json`**, the source; use `t()`, `tH()` (HTML-escaped with placeholders) or `data-i18n` / `data-i18n-attr` in `index.html`. Never hard-code interface text. Plurals are `key.one` / `key.other`, chosen by a `count` param.
  - `de|fr|es|ja.json` are AI translations, `{messages: {key: {text, en: <hash of the English>}}}`. A test fails unless every shipped file has every key, so a new string needs its translations too: run `node tools/i18n/translate.ts <code>` (it sends only new or changed keys through the core, so it needs an API key and counts toward the spend cap; `--dry` lists them), or write them by hand with `en: enHash(english)` from `tools/i18n/messages.ts`.
  - Human fixes go in `<code>.override.json`, which always wins and which the tool never touches. People can also change wording on their own device (⚙ → Interface language → Edit wording) and export it as an override file.
  - After any change: `node tools/i18n/build-i18n.ts` (writes `static/i18n.generated.js`; a test fails if it is stale).
  - Errors and statuses from the core carry a `code` and `params` (`core/messages.ts`); the UI shows `err.<code>` from `en.json`, and a test checks that every code has words. The English `detail` stays for logs.
- **Prompts and the cache:** if you change any prompt, bump `CURRENT_VERSION` in `core/store.ts` (a change that only adds to the non-English reader text in `fillReader()` leaves English readers' prompts, and so their cache, unchanged). Saved annotations are keyed by version, language and level, so they are redone when next needed.
- **Study mode** (optional, off by default; ⚙ → Study mode). Its tables are all `CREATE TABLE IF NOT EXISTS` in the same database, so a library from before study mode simply gains them.
  - **Cards and reviews (`core/study.ts`):** cards are added only by the reader's choice: ★ on a word or a note, the end-of-page list, or Keep these. Each card is a snapshot cut from the saved annotation, so it survives cache bumps. Scheduling is FSRS through `ts-fsrs` (`~5.4.2`; 6.x needs Node ≥ 24). Answers are graded locally (no engine call).
  - **Reading with recall (`core/recall.ts`):** the key points and pretest questions, Close the book and Keep these. Each step is one structured engine call through the router, so it gets the fallback, the retry and the spend cap. Prompts are `prompts/study-questions.md` and `study-recall.md`; if you change them, bump `STUDY_PROMPT_VERSION` in `core/recall.ts`, not `CURRENT_VERSION`. Only the recall score is stored, never what the reader wrote.
  - **Tables:** `cards`, `review_log`, `study_ignore`, `study_pages` (cached key points), `recall_log`. Settings are in `kv` under `study`. Each device remembers which pages had their pretest in localStorage `dl.study.pretested`.
  - **Routes:** `/api/cards` (+ `/update`) and `/api/study/{candidates,session,check,answer,progress,questions,recall,keep}`. The UI is `#/review`, `#/progress`, the Vocabulary drawer's Deck tab, and the Close the book and pretest views in `static/reader.js`.
  - **Testing:** `DUNNELEARN_DEV_CLOCK_DAYS=<n> npm run dev` runs study mode's clock n days ahead (dev server only), so cards come due again. Test against a fresh database or a copy of a library, never the real one.
- **Checks** (all of them run in CI on macOS, Windows and Linux, `.github/workflows/ci.yml`):
  ```sh
  dev/setup-node-modules.sh   # macOS, project on an external drive: once, instead of npm ci
  npm ci               # elsewhere
  npm test             # the core, the app's platform, interface gates, furigana, versions (Vitest)
  npm run typecheck
  npm run lint
  npm run app:test     # Rust (src-tauri)
  tools/release/check-public.sh   # nothing private in what git tracks
  tools/release/check-built.sh <app>   # nothing private in a built app (release builds)
  ```
- **Releases:** `RELEASE.md` (version with `node tools/release/version.mjs`, tags, `tools/release/mac.sh` for the signed and notarised Mac DMG, CI for Windows and Linux, TestFlight, the website).
- Never commit a library (`data/`, `*.sqlite3`), `node_modules`, `dist-app/`, `src-tauri/target/`, `.env*`, `.claude/`, or personal settings (they go in `settings.toml` or an overlay file). Keep `host = "127.0.0.1"` in the committed config.
- If you change install steps, UI labels or settings, update `docs/*/GUIDE.md` and `docs/*/AI-HELPER.md` in **all five languages** and this file.
