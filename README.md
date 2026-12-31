# DunneLearn

A reader for language learners in the spirit of *The Annotated Alice*: your own language on one side, the language you're learning on the other, and footnotes in the margin about why every word is where it is. Free and open source (MIT), from Dunne, Corp.

- **Learn** German, French, Spanish, Japanese or English. New languages are added as folders (see [Development](#development)).
- **Your own language** can be any of about 25: translations, word cards, notes and study mode are written in it.
- **Read anything:** a web page, pasted text, or a picture (manga, comics, signs, menus).
- **Study mode** (optional): close the book and recall what you read, get feedback, and keep words and key points as review cards (FSRS spacing).
- **Runs on** macOS, Windows and Linux; iPad and iPhone are coming. There's no account and no server: your library stays on your device.

## Download

Get DunneLearn for your computer at **<https://dunnecorp.com/download>**. iPad and iPhone are coming through TestFlight.

## 📖 The guide

Step by step, for non-technical people, including the safety rules:

| | User guide | Getting help from an AI assistant |
|---|---|---|
| English | [docs/en/GUIDE.md](docs/en/GUIDE.md) | [docs/en/AI-HELPER.md](docs/en/AI-HELPER.md) |
| Deutsch | [docs/de/GUIDE.md](docs/de/GUIDE.md) | [docs/de/AI-HELPER.md](docs/de/AI-HELPER.md) |
| Français | [docs/fr/GUIDE.md](docs/fr/GUIDE.md) | [docs/fr/AI-HELPER.md](docs/fr/AI-HELPER.md) |
| Español | [docs/es/GUIDE.md](docs/es/GUIDE.md) | [docs/es/AI-HELPER.md](docs/es/AI-HELPER.md) |
| 日本語 | [docs/ja/GUIDE.md](docs/ja/GUIDE.md) | [docs/ja/AI-HELPER.md](docs/ja/AI-HELPER.md) |

AI assistants: read [AGENTS.md](AGENTS.md). (`CLAUDE.md`, `GEMINI.md` and `.github/copilot-instructions.md` point there.)

## Engines and cost

DunneLearn doesn't write the notes itself: an AI model does, and you choose which one in ⚙ → Engines. You can also pick a fallback engine for when the first one hits a usage limit.

| Engine | What it uses | Cost |
|---|---|---|
| Claude | your Anthropic API key | per use; the default Claude Haiku costs about half a US cent or less per paragraph |
| Gemini | your Google Gemini API key | per use; the default Gemini Flash-Lite costs about 1 US cent per paragraph |
| Ollama | a model you run yourself through [Ollama](https://ollama.com), on this computer or another one at home | free; needs a capable machine |

Measured in December 2026 with full paragraphs of about 35 words: [docs/ENGINES.md](docs/ENGINES.md). If several programs share the computer that runs Ollama, DunneLearn can take turns with them through [DunneTurnstile](https://github.com/aacloudguy/dunneturnstile) (optional).

Claude and Gemini share one monthly spending cap (default US$5; ⚙ says where to change it). Every annotation is kept in your library, so a page you've read never costs anything again. Notes from the cheapest cloud models and from local models are tagged **double-check**, because they make more mistakes.

## ⚠️ Safety and privacy, in short

- **API keys are like credit card numbers.** Save them only in ⚙ → API keys, which keeps them in your system's keychain. Never put them in a file, a chat or an AI assistant.
- **What you read is sent to the engine you choose** (Anthropic for Claude, Google for Gemini) to be annotated. Don't read confidential material that way; use Ollama, which stays on your own computers.
- **Your library is private.** It holds your reading history, vocabulary, study cards, pictures and spending. DunneLearn sends nothing else anywhere and has no telemetry.

To report a security problem, see [SECURITY.md](SECURITY.md).

## Development

DunneLearn is a [Tauri](https://tauri.app) app. The interface (`static/`, plain HTML, CSS and JavaScript) and the core (`core/`, TypeScript) run inside the app's webview; a thin Rust shell (`src-tauri/`) adds the keychain, the database file and windows. The same interface and core also run in a browser through a developer server.

```sh
npm ci               # (on a Mac with the project on an external drive: dev/setup-node-modules.sh)
npm test             # core, interface gates, app platform (Vitest)
npm run typecheck
npm run lint
npm run app:test     # the Rust shell
npm run app:dev      # run the desktop app
npm run dev          # the developer server on 127.0.0.1 (macOS; keys from the Keychain)
```

- `languages/<code>/`: one folder per language (`language.toml` + `prompt.md`). Copy one to add a language; only left-to-right scripts are supported for now.
- `prompts/`: the shared briefs: `core.md` for annotating, `image.md` for pictures, `study-*.md` for study mode.
- `static/i18n/`: the interface in English, German, French, Spanish and Japanese.
- If you change a brief, bump `CURRENT_VERSION` in `core/store.ts` so saved annotations are redone.

How to contribute: [CONTRIBUTING.md](CONTRIBUTING.md). The full developer notes are in [AGENTS.md](AGENTS.md) §8, releases in [RELEASE.md](RELEASE.md). Third-party software and licences: [NOTICE.md](NOTICE.md).

## Licence

MIT, © Dunne, Corp. See [LICENSE](LICENSE).
