# Third-party software

DunneLearn is MIT-licensed (see [LICENSE](LICENSE)). The app is built from these packages, at
the versions pinned in `package-lock.json` (npm) and `src-tauri/Cargo.lock` (Rust). Their
licences apply to them. The main direct dependencies:

## The core and the interface (npm)

| Package | Licence | Used for |
|---|---|---|
| [zod](https://github.com/colinhacks/zod) | MIT | checking data shapes |
| [smol-toml](https://github.com/squirrelchat/smol-toml) | BSD-3-Clause | reading `config.toml` and language files |
| [@mozilla/readability](https://github.com/mozilla/readability) | Apache-2.0 | extracting readable text from web pages |
| [linkedom](https://github.com/WebReflection/linkedom) | ISC | an HTML parser for the developer server |
| [tinyld](https://github.com/komodojp/tinyld) | MIT | detecting a text's language |
| [entities](https://github.com/fb55/entities) | BSD-2-Clause | decoding HTML entities |
| [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) | MIT | scheduling study-mode reviews (FSRS) |
| [@anthropic-ai/sdk](https://github.com/anthropics/anthropic-sdk-typescript) | Apache-2.0 | the Claude engine |
| [@google/genai](https://github.com/googleapis/js-genai) | Apache-2.0 | the Gemini engine |
| [@tauri-apps/api](https://github.com/tauri-apps/tauri), plugin-fs, plugin-http | Apache-2.0 / MIT | the app's bridge to its shell |

## The app shell (Rust)

| Crate | Licence | Used for |
|---|---|---|
| [Tauri](https://github.com/tauri-apps/tauri) and its dialog, fs, http, opener, single-instance and window-state plugins | Apache-2.0 / MIT | the desktop and iOS app |
| [rusqlite](https://github.com/rusqlite/rusqlite) (with SQLite, public domain) | MIT | the library database |
| [keyring](https://github.com/open-source-cooperative/keyring-rs) | Apache-2.0 / MIT | API keys in the system's keychain |
| [security-framework](https://github.com/kornelski/rust-security-framework) | Apache-2.0 / MIT | checking for a key on macOS without reading it |
| [sysinfo](https://github.com/GuillaumeGomez/sysinfo) | MIT | the computer's memory size (for Ollama) |
| [serde](https://github.com/serde-rs/serde), serde_json | Apache-2.0 / MIT | data between the page and the shell |

## Bundled assets

- Fonts (Manrope, Inter, Montserrat): SIL Open Font License 1.1; see `static/fonts/SOURCES.md`
  and the licence files beside them.
- Icons: [Lucide](https://lucide.dev), ISC licence (`static/icons.generated.js`).

Development tools (TypeScript, Vitest, ESLint, the Tauri CLI) aren't part of the app.

Services: Claude is a product of Anthropic, Gemini of Google, and Ollama is an independent
open-source project. DunneLearn isn't affiliated with or endorsed by any of them. Using them
is subject to their own terms.
