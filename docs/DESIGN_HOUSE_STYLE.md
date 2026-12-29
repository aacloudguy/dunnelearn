# DunneLearn and the DunneCorp UI standard

DunneLearn follows the DunneCorp UI standard (DunneCorp's internal `ui.md`, version 2; not published). DunneLens, another DunneCorp app, is its reference app, and many of DunneLearn's pieces are ports of its own. This page records three things:

1. what DunneLearn **adopted**, and where it lives;
2. what DunneLearn **added**, because a reading app needs it and the standard doesn't cover it;
3. where DunneLearn **departs** from a rule, and why.

The accessibility side (contrast bars, the gates, keyboard and screen readers) is in [`ACCESSIBILITY.md`](ACCESSIBILITY.md).

DunneLearn's interface is plain HTML, CSS and JavaScript (`static/`), not React. DunneLens's components were redone as CSS classes and template strings. Its CSS, scripts and Rust carried over almost unchanged. The same `static/` serves both hosts: the app and the developer server.

## 1. Adopted

| Standard | In DunneLearn | Where |
|---|---|---|
| §1 Lockup | "DunneLearn" over "BY DUNNECORP" on the band, the start page and the splash. Upper case is made in code (`toLocaleUpperCase` in the interface language), never with CSS `text-transform`. | `index.html`, `static/i18n.js` (`caps`) |
| §1 Brand colours | Navy band in every look, gold main action on it, steel blue as the action colour on light grounds. The values are emir's, named once. | `tools/tokens/looks.ts` (`BRAND`) |
| §1 App icon | One source SVG and a script for the macOS, Windows, Linux and plain iOS/Android sets. (Departure: iOS variants, below.) | `tools/icon/build-icon-svg.mjs`, `npm run icons` |
| §2 Looks | Day, Night and Sepia (DunneLens's measured sets) plus Paper (added, below). System follows `prefers-color-scheme` live. | `tools/tokens/looks.ts` → `static/tokens.css` |
| §2 Contrast switch | A separate switch on every look: As the system asks / More contrast / Standard. With contrast on, links are underlined. | `static/appearance.js`, ⚙ → Appearance, the Look popover |
| §2 Measured sets, no picker | Every look × contrast combination is generated and measured; there is no colour picker. | `tools/tokens/build-tokens.ts`, the contrast gate |
| §2 Token layers | Primitives (`--p-<family>-…`, brand names) → semantic (DunneLens's names: `bg surface panel subtle line ink accent focus select-* btn-main-* well chrome-*` …) → component (`reader.css`, which reads semantic tokens only). `tokens.css` is generated: edit `looks.ts` and run `node tools/tokens/build-tokens.ts`. | `static/tokens.css`, `tools/check-ui-literals.ts` |
| §2 Colour never alone | Gender and politeness are written on the word card; every note shows its number and names its kind. | `static/reader.js` (`cardHtml`, notes) |
| §3 Type | Manrope (UI and headings on light looks), Inter and Montserrat (Night), Literata (reading). Bundled as woff2, Latin and Latin Extended, with each `OFL-*.txt` and a `SOURCES.md` holding versions and SHA-256 hashes, which a test checks. | `static/fonts/`, `static/fonts.css` |
| §3 Labels, floor, measure | Small upper-case section heads; 13 px floor; reading text capped at 66 characters inside the three-column grid. | `static/reader.css` |
| §4 Size and space | Everything in rem except hairlines and breakpoints. `html { font-size: calc(16px * var(--scale)) }`; Standard ×1, Large ×1.15, Larger ×1.3. Logical properties only. | `static/reader.css`, `static/tokens.css` |
| §5 Control grammar | Raised (`.btn-main`, `.tile`), sunken (`.field`, `.seg`, the address field), flat (`.btn-quiet`, band buttons). One raised main action per view: **Read** on the band. Selected options get an accent wash and an inline-start bar. Pointer targets 2.25rem; touch targets 44/48 px via `data-input`. | `static/reader.css`, `static/appearance.js` |
| §6 Focus | A 3px achromatic ring with a 2px offset on `:focus-visible`; its own colour on the band (`--chrome-focus`); inset in dense lists. | `static/reader.css` |
| §7 Icons | One `icon(name, label?)` function fed by a generated map. Lucide 0.359.0 SVGs vendored and sanitised by a script; `lucide-static` is a dev dependency only. | `static/icons.js`, `static/icons/`, `tools/icon/vendor-lucide.ts` |
| §8 Shell | The navy band holds the lockup, page buttons, the language switch, the address field with its `/` hint, View, Vocabulary, Look, ⚙ and **Read**. It is the drag region; in the macOS app the window has an overlay title bar and the band starts after a traffic-light spacer. | `index.html`, `src-tauri/src/lib.rs`, `capabilities/main-window.json` |
| §8 Drawers and popovers | Vocabulary, Settings and Edit wording are drawers over the page, one at a time; View and Look are popovers on the band. | `index.html`, `static/reader.js` |
| §9 Start page and empty states | A centred column with the lockup and one line of purpose. While the chosen engine can't annotate, "Two steps before you start" says why and opens ⚙. Every empty view (Vocabulary, a failed page, a missing engine) names the cause and the next action. | `static/reader.js` (`renderHome`) |
| §10 Motion | 120–200 ms ease-out. Reduce motion (the system or ⚙) sets every duration to zero; only the "still working" dots move, and they stop too. | `static/reader.css` |
| §11 Accessibility | The contrast and literal gates, forced colours, the keyboard rules, the Accessibility page with its key map, landmarks, a skip link and a polite live region. | [`ACCESSIBILITY.md`](ACCESSIBILITY.md) |
| §12 Device-only preferences | Look, contrast, text size and motion live in `localStorage` (`dl.appearance`), never in the database. So do the interface language (`dl.ui.lang`), wording edits (`dl.ui.edits.<code>`) and column proportions (`columns`). The desktop window's size and place are kept by Tauri's window-state plugin. | `static/appearance.js`, `static/i18n.js` |
| §12 No translate prompt | `<html lang translate="no">` and `<meta name="google" content="notranslate">`. `<html lang>` follows the interface language; content carries its own `lang`. | `index.html`, `app/splash/` |

## 2. Added by DunneLearn

### The Paper look

DunneLearn's own warm reading look: warm paper, brown-black ink and a rust accent, the reader's look since 2025, tuned to the contrast bars. It is the default light look, and **System means Paper by day and Night by night**. It may become a standard look later.

### Content colours

The standard's colours are for chrome. A reading app also colours *content*:

- **word gender** (`--m --f --n --pl`): the underline under each noun;
- **Japanese politeness** (`--pol-*`): the underline under polite, honorific and humble forms;
- **note kinds** (`--k-*`, about 30): the number on a word, the dot beside a note, the bar beside it.

These are tokens in every look, but they aren't written per look. `HUES` in `tools/tokens/looks.ts` gives each one a hue, and the generator finds, for every look, the shade of that hue that passes as text on every ground (5.5:1, or 7.5:1 with contrast on), and so also as a mark. The digit of a note's number, on its coloured dot, is checked too. A new note kind needs a hue in `HUES`; a test fails otherwise.

Colour is never the only sign here either: the card writes out the article or the politeness level, and every note names its kind.

### The three reading columns

The reader's own language (English unless ⚙ → Reading → Your language says otherwise) | the text being learned | margin notes. Every label that used to say "English" (the column heading, View's setting, the origin badge) names the reader's language instead, in the interface language. On screens 1280 px and wider, notes sit in full beside the text, and fold into one-line chips when a row's notes would be much taller than its text. On narrower screens every note is a chip that opens on click. The English can move under the text instead ("English: under"), folded to one line that opens on click or Enter. These are ⚙ → Reading and View settings.

Where the columns stand side by side (wider than 1100 px), the reader can drag a handle between two column headings, or focus it and use ← →, to change the columns' proportions. They are saved on this device as fractions of the row, not sizes, so a layout keeps its shape at any window width: one set for English | text | notes, one for text | notes. Double-click a handle, or ⚙ → Reading → Reset column widths, to go back to the defaults.

### The word card

Pointing at a word, or reaching it with the keyboard, shows a small card: the dictionary form with its article, part of speech, gloss, case or form, plural, reading (Japanese), the notes about it, and how often you've seen it. Clicking or Enter pins it. The keyboard model (one Tab stop per paragraph, arrows between words) is in `ACCESSIBILITY.md`.

### Interface language and Edit wording

The standard asks for an interface language; DunneLearn's model follows emir:

- `static/i18n/en.json` is the source of every interface string.
- `de|fr|es|ja.json` are AI translations, each entry recording the hash of the English it was made from.
- `<code>.override.json` files hold human fixes and always win.
- **Edit wording** (⚙ → Interface language) lets anyone change any line on their own device, with an export that produces an override file.
- Messages from the core (engine readiness, fetch errors, the spend cap) carry a `code` and `params`, so they are shown in the interface language.

The choice is English, Deutsch, Français, Español or 日本語, "Same as this computer", or "Follow the language I'm learning". The design leaves room for on-demand translation into any language later.

### Settings in sections

⚙ has six sections, with links at the top: Reading, Engines, Appearance, Interface language, Reading history (the desktop app, while the library is empty) and Accessibility. Notes and English appear both in View and under Reading, as one setting with two controls.

### Study mode screens

Off by default, so none of this shows until it is turned on.
- **Review** (`#/review`) is the one place with a single task and no reading columns: one card on the plain surface, progress and Leave at the top, the raised button for Check or Show answer, and four rating buttons where the suggested one carries the selection look (wash and bar).
- **The dashboard** (`#/progress`) is drawn as plain SVG, with no chart library. Panels sit on `--surface`, not on the tile gradient, so the status colours (`--ok`, `--warn`, `--err`) and the chart colours stay on grounds the contrast gate checks.
- **Chart colours** `--chart-1…5` are content colours: one hue each in `HUES`, fitted per look like gender and note kinds. A bar or a line therefore passes as text, well above the 3:1 that graphics need. The heatmap's lighter steps are mixes of `--chart-1` with the surface; days are also given in a table, and a "less … more" key sits under it. The standard has no chart section yet, so this is DunneLearn's addition.

### Touch, iPad and iPhone

The same page runs on the iPad and iPhone (Round 6), and on any touch screen. `static/appearance.js` sets `data-input="touch"` on `<html>` from the last pointer used, and the page changes with it:

- **A tap pins a word.** Hover and focus don't open the card on touch (WebKit sends a tap as a hover first, which would swallow it). The pinned word lights its sentence and its notes until another tap elsewhere.
- **Explanations on tap.** Anything a pointer learns from a `title` (the trust tag, the notes' depth, the page's origin) carries `data-tip`, and a tap shows it in a small bubble.
- **Targets** reach 44 px; small buttons (🔊, a note's ★) get an invisible `::after` around them. Keyboard hints (`/`, `kbd` in buttons) are hidden.
- **Words that say "hover" or "click"** have a `…Touch` string ("tap"), chosen by `byInput()`.
- **The annotated text can't be selected on touch**, so iOS's own menu (Copy, Look Up, Translate), which looked like the word card, never competes with it. The English stays selectable.
- **Screen edges:** the safe area (`--sa-t/r/b/l`, read once on `:root`) pads the band, the drawers and the page; cards, bubbles and popovers stay inside it and inside the visual viewport, above the on-screen keyboard. A focused field scrolls up when the keyboard comes.

**Phones (600 px wide or less)** get their own band and card (`fitBand` "phone" in `reader.js`):

- **Band, two rows:** back, home, the language as one button with a menu (DE · FR · ES · JA with their names), Review with its count, Vocabulary, **Aa** and ⚙, each 44 px (in px, so Larger text still fits a 375 px phone); then the address field and Read. Review and Vocabulary keep their names for screen readers.
- **Aa** is View and Look in one menu: Notes, English, furigana, Look, Text size, More contrast, and Reload.
- **The word card is a sheet** along the bottom of the screen, where a thumb reads it; a pinned word it would cover scrolls up above it.
- **Drawers** take the whole screen.

### Lower-trust tag

Notes and cards from the cheapest cloud models and from local models carry a "double-check" tag, with its own measured colours (`--trust-ink` on `--trust-bg`).

## 3. Departures

| Rule | DunneLearn | Why | Until |
|---|---|---|---|
| §12 Platforms: sidebar vibrancy on macOS | None. | DunneLearn has no sidebar. Vibrancy would only show through the drawers, which sit over the page, where translucency makes the text behind them compete with the settings. | Permanent |
| §12 Platforms: Mica on Windows | None. | The same reason as vibrancy: it would only show through the drawers, behind settings text. | Permanent |
| §12 Platforms: the title bar | macOS draws the band as its overlay title bar (traffic lights on the band). Windows and Linux keep their native title bar above the band, which is still a drag region. | An overlay title bar on Windows and Linux needs hand-made window buttons, which would never match every desktop. | Permanent |
| §1 Icon outputs: Android monochrome layer | iOS has its light, dark and tinted icons (full squares; iOS rounds the corners), written into the asset catalog by `npm run icons`. Android has the plain sizes only. | There is no Android build yet. | Android builds |
| §8 Shell: the lockup and the band's buttons | **On phones** (600 px or less) the band drops the lockup, Forward and Reload, turns the language buttons into one menu, and merges View and Look into one **Aa** menu, which also holds Reload. | Seven 44 px targets are all a phone's first row can hold; Forward is rarely used in a reader, and Reload moves into Aa. | Permanent |
| §5 Popovers beside their control | **On phones** the word card is a sheet along the bottom of the screen, not a card beside the word. | A card beside a word covers the lines around it on a narrow screen; a sheet leaves the text readable and sits where a thumb is. | Permanent |
| Text selection | **On touch** the annotated text can't be selected (the English can). | A tap must open DunneLearn's card; iOS's selection menu looked like it and competed with it. | Permanent |
| §3 Bundle the fonts | Japanese uses the system's faces (Hiragino on macOS, Yu Gothic/Mincho on Windows, Noto Sans JP where installed). | Japanese fonts are many megabytes each, and the system faces are good. The Accessibility page lists the visible difference as a known limit. | Permanent |
| §1 Lockup at the start of the toolbar; §8 Shell | When the window is too narrow for the band on one line, DunneLearn first shrinks the address field to half its usual width, then **drops the lockup**, and only then wraps onto two lines (the address field on a row of its own at full width, the lockup back if the first row has room for it). | The owner's choice: the band reads better on one line than with the lockup, and the lockup carries no action. | Permanent |
| §8 Shell: the view controls on the band | Notes, English and furigana always sit in a **View** popover on the band, at every width. | The plan folded them into the popover only below about 1100 px. Keeping them there at every width gives the band one shape at every window width and text size, and leaves the address field its room. | Permanent |
| §9 Startup: a splash only when the app starts helper processes | DunneLearn starts no helper processes, but shows a splash **when startup takes longer than one second**: mostly the first start, when it copies a reading history (database and pictures) from an earlier DunneLearn. A normal start never shows one. Time spent waiting for the person to answer the import question doesn't count toward the second. | A long copy with no window looks like a hang. The splash shows the real stages (Getting ready, Copying your reading history n / total, Loading languages, Reading settings, Opening your library, Checking annotation engines), each with a plain-text status. | Permanent |
| §9 Startup: the splash may start on top, then a 2 s settle | The splash is never always-on-top. | It can appear behind the import's folder picker. A splash on top would cover the dialog the person has to answer. | Permanent |
| §2 Colour from tokens only | The language flags in the page's origin badge (`--flag-*`) are tokens but not measured as text pairs. | They are pictures of flags, beside text that names the language; no text sits on them. | Permanent |
