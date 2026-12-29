# Accessibility

DunneLearn's interface follows the DunneCorp UI standard (DunneCorp's internal `ui.md` §11; not published). This page records the contrast rules and how they are checked, the keyboard and screen-reader model, every exception, and the known limits. The same guarantees and limits are shown to readers in the app, on its Accessibility page (⚙ → Accessibility, or the `?` key).

How DunneLearn adopts the rest of the standard is in [`DESIGN_HOUSE_STYLE.md`](DESIGN_HOUSE_STYLE.md).

## Looks

| Look | Source | Text contrast | With contrast on |
|---|---|---|---|
| Paper | DunneLearn's own warm reading look (the default light look) | 4.5:1 | 7:1 |
| Day | emir `day` / `dayContrast`, by way of DunneLens | 4.5:1 | 7:1 |
| Night | emir `night` / `nightContrast`, by way of DunneLens | 4.5:1 | 7:1 |
| Sepia | DunneLens's reading look | 4.5:1 | 7:1 |

Outlines, marks (gender underlines, note dots and bars) and the focus ring need 3:1 in every look.

"System" follows the device's light or dark setting: Paper by day, Night by night. Contrast is "As the system asks" by default, which turns on when the device asks for more contrast (`prefers-contrast: more`). These choices are stored on this device only (`localStorage` `dl.appearance`).

## Where the values live

- `tools/tokens/looks.ts` defines every look, and is the only source of colour values. `node tools/tokens/build-tokens.ts` writes `static/tokens.css` from it. Never edit `tokens.css` by hand: a test fails when it differs from what the generator makes.
- **Content colours** (word gender, Japanese politeness, the ~30 note kinds) are given as one hue each in `HUES`. For every look, the generator picks the shade of that hue that reaches **5.5:1** as text on every ground (7.5:1 with contrast on). That leaves room above the 4.5:1 and 7:1 bars, so a later edit doesn't fail a bar met exactly.
- `tools/check-contrast.ts` parses `tokens.css`, resolves every look with and without contrast on (following `var()` chains through the primitives), and checks each pair:
  - every text colour, status colour and content colour on `bg`, `surface`, `panel` and `subtle`;
  - reading text on its washes (the highlight, selection, the original-text column, read-aloud, wells, tiles);
  - text on fills (`on-accent`, `on-status`, `on-kind` on each note colour, the main button);
  - the navy band: its text, muted text, accent, error, field, main button and focus ring;
  - outlines, the focus ring on every ground and wash, and the selection bar.

  That is 1,936 pairs today. It runs inside `npm test` (`tools/test/ui-gates.test.ts`), or on its own with `node tools/check-contrast.ts` (`--verbose` lists every pair).
- `tools/contrast-allowlist.json` lists pairs allowed to miss their bar, each with a reason that must also be given here. An entry that no longer fails makes the check fail, so the list can't go stale.
- `tools/check-ui-literals.ts` fails the build on a colour literal outside `tokens.css`, on CSS upper-casing (`text-transform: uppercase`), and on any font, stylesheet or icon loaded from another site.

## Exceptions

None at present: every checked pair meets its bar in every look, with and without contrast on, and the allowlist is empty. If a future change needs an exception, add it to the allowlist and list it here with its reason.

## Colours outside the checked pairs

- **The flags** in a page's origin badge (`--flag-*`) are pictures of flags. They are tokens, but not checked as text pairs: no text sits on them, and the badge names the language in words beside them.

## Other rules

- **Focus:** a 3px achromatic outline (`--focus`), offset 2px, on `:focus-visible`. Focus never looks like selection, which uses an accent wash and a bar at the inline start. On the navy band the ring uses `--chrome-focus`; inside dense lists (Vocabulary, notes, recent pages) it is drawn inset. Headings that receive focus only from code (a drawer opening, a section link, the Accessibility page) draw no ring: focus goes there so a screen reader starts reading at the right place.
- **Forced colours** (`@media (forced-colors: active)`): controls, chips, notes, the card and the drawers get real `CanvasText` borders; the focus ring is `CanvasText`; gender underlines become `CanvasText`, and note numbers keep their colours.
- **Text size:** Standard, Large and Larger set `--scale` (×1, ×1.15, ×1.3). The root font size is `16px × --scale`, and every size is in rem, so buttons, margins and the reading columns scale with the text. Layouts must still fit at ×1.3.
- **Motion:** `prefers-reduced-motion` and ⚙ → Appearance → Reduce motion (`data-reduce-motion`) both set every transition and animation to zero, and smooth scrolling becomes a jump. The change of state still happens. The only looping motion is the "still working" dots beside text that says what is happening, and they stop too.
- **Colour is never the only sign:** gender and politeness are also written on the word card (the article with the noun, the politeness level), every note shows its number and names its kind, an engine that isn't ready says so in words (⚠ and a reason), and selection carries a bar as well as a fill. In study mode, a review's verdict is a word and an icon as well as a colour, and every dashboard chart has a legend with numbers.
- **Targets:** controls are 2.25rem (36 px at Standard) with a pointer. With touch (`data-input="touch"`, from the last input used) they are at least 44 px; small ones (🔊, a note's ★) reach it with an invisible `::after`. On phones the band's buttons are 44 px in px, so Larger text still fits one row on a 375 px screen.
- **Fonts:** Manrope (Paper, Day, Sepia), Inter and Montserrat (Night) and Literata for reading are bundled locally. Scripts these subsets don't cover fall back to system fonts; Japanese always does (see Known limits).

## Keyboard

Every action can be done from the keyboard, and anything that appears when pointing also appears when the keyboard reaches it.

- **The key map** is one table, `KEYMAP` in `static/reader.js`. A single key handler dispatches from it, and the Accessibility page draws its key map from it, so the two can't drift apart. A new shortcut goes into that table with a `keys.*` string in `en.json`, never into its own listener.

| Key | What it does |
|---|---|
| `/` | Jump to the address field |
| `?` | Open the Accessibility page |
| Esc | Close the word card, a popover or a drawer, the last one opened first, and return focus to where it was |
| Tab, Shift+Tab | The next or previous button, field, note or paragraph |
| ← → | In a paragraph: the previous or next word; its card opens |
| Home, End | In a paragraph: the first or last word |
| Enter, Space | On a word: pin its card (again to unpin) |
| ← → | On a column handle: move the boundary between two columns |
| Enter, Space | On a note, a folded English line, the page picture or a button: open, close or activate it. Beside the text, a note's title takes you to its word |

- **Words:** each annotated paragraph is one Tab stop (a roving `tabindex`), so a long article doesn't take hundreds of Tab presses. Focusing a word does what pointing at it does: the card opens, its sentence and the notes it points at light up, and it counts toward the Vocabulary list after the same short pause.
- **Notes:** note titles are always in the Tab order. Focusing a note lights up the words it is about, as pointing does.
- **Drawers** remember what opened them. Closing one (Esc or ×) returns focus there; Edit wording returns to Settings, at its button.
- **Column handles** are `separator`s in the Tab order, named after the two columns they sit between, with the left column's share as their value. Dragging is never the only way: ← → move them, and ⚙ → Reading → Reset column widths puts them back.
- **⚙'s section links** move within the drawer and focus the section's heading; they never change the page's address.
- **Study mode** (off by default):
  - The word card's ★ Learn and Say it are buttons for the pointer. Because the card is a tooltip, the keyboard uses **L** and **⇧ L** on the focused word instead; the card says so, and `#live` confirms "Added … to your deck". A margin note's ★ is an ordinary button; once its card exists it stays focusable, labelled "in your deck".
  - The review screen puts focus in the answer field, then on the preselected rating, so **Enter** checks and then goes on. **1–4** rate, but only once the answer is shown and never while focus is in a text field, so typed digits stay digits. **Esc** leaves. The Enter that ends an IME composition doesn't submit.
  - Managing a card in the Deck tab keeps focus on that card, or returns it to the filter when the card has left the list.

## Touch

- **A tap does what pointing and focus do:** on a word it pins the card, which lights the sentence and the notes; a tap elsewhere closes it. On phones the card is a sheet at the bottom of the screen, and a pinned word it would cover scrolls up above it.
- **Nothing lives only in a tooltip:** anything explained by `title` carries `data-tip`, and a tap shows it in a bubble.
- **Wording follows the input:** instructions say "tap" on touch and "click" or "point" otherwise (`byInput()`), and keyboard hints are hidden on touch.
- **The screen's edges:** the band, drawers, card, bubbles and popovers stay inside the safe area (notch, rounded corners, home indicator) and above the on-screen keyboard; a field being typed in scrolls up when the keyboard comes.
- **Text size** follows ⚙ → Appearance, as everywhere; pinch-zoom isn't blocked.

## Screen readers

- **A skip link** ("Skip to the page") is the first thing on the page.
- **Landmarks:** the band is the `banner`, its page buttons a named `navigation`, the address field a `search`, the page `main`. The three drawers are named `complementary` regions, and ⚙'s six sections are named regions with headings.
- **The word card** is a `tooltip` that the focused word points at with `aria-describedby`, so it is read with the word.
- **A polite live region** (`#live`, `role="status"`) reads out translation progress ("Translated 3 of 12 paragraphs", at most every few seconds, then "All 12 paragraphs are translated") and every notice in the banner, without interrupting.
- **Study mode:** each review's verdict, the answer and the reason for "almost" are read out through `#live`. Each dashboard chart is an `img` with a title, followed by a visually hidden table of its numbers; the activity heatmap's table lists the days with reviews.
- **Progress** is always labelled: a paragraph still being translated says "Translating…", a failed one says why, with a Retry button.
- **Languages are marked:** `<html lang>` follows the interface language, and every piece of content (the text being learned, the translation in the reader's own language, a language's name in its own language) carries its own `lang`, so a screen reader switches voices.
- Icon-only buttons have labels in the interface language; decorative icons are hidden from screen readers.

## Known limits

These are shown on the Accessibility page too. Limits are documented, not apologised for.

- **Japanese uses the system's fonts** (Hiragino on macOS), not bundled ones, so its shape and weight can differ a little from the rest of the page.
- **Translations, notes and word cards are written by an AI model and can be wrong.** Notes from the cheapest cloud models and from local models carry a "double-check" tag.
- **Read-aloud uses the voices installed on the computer.** Without a voice for the language it is silent or sounds wrong; the app says which voice to install.
- **Tooltips** (`title`) on the band's buttons and on some labels appear only when pointing. Each repeats a visible label or an accessible name, so nothing is lost without them.
- **On a touch screen, the text being learned can't be selected or copied**, so a tap always opens its word card. The English can still be selected.
- **Not yet checked with a screen reader in the desktop app or on the iPad and iPhone** (WKWebView with VoiceOver). The structure above has been checked in Chrome. On iOS, VoiceOver's double-tap reaches a word as a tap does, but that hasn't been tried on a device.
