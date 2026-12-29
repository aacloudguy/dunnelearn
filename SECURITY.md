# Security

## How DunneLearn is meant to run

- **It's a local app with no server.** The interface and DunneLearn's core run inside the
  app's own window; nothing listens on a network port. (The developer server, `npm run dev`,
  listens on `127.0.0.1` only and refuses any other address. It has no authentication, so
  it must never be exposed to a network; see AGENTS.md, rule 2.)
- **API keys** are saved in ⚙ → API keys and kept in the system's keychain (macOS Keychain,
  Windows Credential Manager, the Secret Service on Linux, the iOS Keychain). They are
  never written to a file.
- **The library** (reading history, vocabulary, study cards, pictures and spending) stays in
  the app's data folder on the reader's own device.
- **What leaves the device:** pages are fetched by the app and sent, paragraph by paragraph,
  to the engine the reader chose: Anthropic (Claude) or Google (Gemini) with the reader's own
  key, or an Ollama the reader runs themselves. Nothing else is sent anywhere, and there is
  no telemetry.

## Reporting a problem

Please report security problems privately, using GitHub's **Report a vulnerability**
button on this repository's **Security** tab, rather than in a public issue. Include what
you found, how to reproduce it, and which version you used (⚙ shows it).

Things we especially want to hear about: anything that leaks an API key, lets a fetched web
page or picture run code or read local files, or lets another computer reach the developer
server.
