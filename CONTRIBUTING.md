# Contributing to DunneLearn

Thank you for helping. Bug reports, translations, new languages and fixes are all welcome.

- **Bugs and ideas:** open an issue. Say which version (⚙ shows it) and system you use, and
  what you did. Never include an API key or your library.
- **Security problems:** report them privately; see [SECURITY.md](SECURITY.md).
- **Code:** open a pull request against `main`. Keep it to one change, with its test.

## Before you send a pull request

```sh
npm test
npm run typecheck
npm run lint
npm run app:test    # if you changed src-tauri/
```

CI runs the same on macOS, Windows and Linux.

## Rules that tests enforce

- **Interface text** goes into `static/i18n/en.json`, never into the code. Every shipped
  language needs the new key too: write the translations by hand with
  `en: enHash(english)` (`tools/i18n/messages.ts`), or run `node tools/i18n/translate.ts <code>`
  with your own API key. Then run `node tools/i18n/build-i18n.ts`.
- **Colours** come from `tools/tokens/looks.ts`; run `node tools/tokens/build-tokens.ts`.
  No colour literals in the interface, and every pair must pass the contrast check.
- **Shortcuts** are rows of `KEYMAP` in `static/reader.js`.
- **Prompts:** if you change a file in `prompts/` or a language's `prompt.md`, bump
  `CURRENT_VERSION` in `core/store.ts` (study prompts: `STUDY_PROMPT_VERSION` in
  `core/recall.ts`), so saved annotations are redone.

## Adding a language

Copy a folder in `languages/`, change `language.toml` and `prompt.md`, and run the tests. Only
left-to-right scripts are supported for now. AGENTS.md §8 has the details.

By contributing, you agree that your contribution is licensed under the MIT licence of this
project.
