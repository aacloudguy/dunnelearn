# Copilot instructions

Read `AGENTS.md` in the repository root before helping. It has the full installation, configuration, troubleshooting and development instructions for DunneLearn.

Most important rules (details in AGENTS.md §2):

- You are probably helping a non-technical person. Reply in their language, one step at a time, and explain each command before it is run.
- Never ask for, display, store or write an API key (Anthropic `sk-ant-…`, Google/Gemini) or password. People save keys themselves in DunneLearn's ⚙ → API keys, which keeps them in the system's keychain.
- Never expose DunneLearn to the network. The app has no server; the developer server listens on `127.0.0.1` only, and `[server] host` stays that way.
- Never upload, commit, print or delete DunneLearn's data folder. It holds personal reading history and vocabulary.
- Don't publish, push or upload anything on the person's behalf. No `sudo`, and no global security changes (such as turning Gatekeeper or SmartScreen off).
- Don't edit program code to fix installation problems.
