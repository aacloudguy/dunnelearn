# Bundled fonts

All are under the SIL Open Font License 1.1; each licence sits next to the files (`OFL-*.txt`). They are bundled, never loaded from a CDN (DunneCorp UI standard §3).

| File | Family | Source | Version | SHA-256 |
|---|---|---|---|---|
| Manrope-Regular.woff2 | Manrope 400 | emir's Latin subset, via DunneLens `frontend/src/assets/fonts/` | as in DunneLens (2026-11-27) | 2e9484b7b1ae631fb4e2734dc25d7a9fce0e7db79a787d15c938fbe161e485ad |
| Manrope-SemiBold.woff2 | Manrope 600 | as above | as above | 2f384c4fe2681b43d8f02e6030d821d29c94dd70ec3914eaf6515cd0e460c785 |
| Manrope-Bold.woff2 | Manrope 700 | as above | as above | 0d9b81397bfc1eae19c7b3cc70e8e018ee768efe36e5dc19929763899124b6c8 |
| Manrope-ExtraBold.woff2 | Manrope 800 | as above | as above | 58792774b5adbd434708d10c76c6c13b6d680a2027f1a28d8e2cb4a8012c3824 |
| Inter-Regular.woff2 | Inter 400 | as above | as above | b60c866650bb3051537aaced3abf24e6e83bc677f68e37035a34e7dede2b5a18 |
| Inter-SemiBold.woff2 | Inter 600 | as above | as above | d064c415cfe36406b0f41b655f3de0d0b4840fa66de76e33d528778369bdeaf9 |
| Inter-Bold.woff2 | Inter 700 | as above | as above | 4cdb1b68d94119db03072ef671eea9e283415f6cd753a3e8a80ff351ce433f95 |
| Montserrat-Bold.woff2 | Montserrat 700 | as above | as above | c3ff3085afc9889a1700b06ba8229669b674e0e1f9961cf17ea957d3bf27e2cf |
| Montserrat-ExtraBold.woff2 | Montserrat 800 | as above | as above | 339755c8d9fdaa8c8cc8f648cca39e544128bb73c2784370b032c6a0a8df7395 |
| Literata-Variable.woff2 | Literata, variable weight 200–900 | npm `@fontsource-variable/literata`, `files/literata-latin-wght-normal.woff2` | 5.3.0 | 9adbeac5b167fe5ad6c49d9e29aa0c76e2f1bb3b46bf4ebf12a9eca7d3525384 |
| Literata-Variable-Italic.woff2 | Literata italic, variable weight | as above, `files/literata-latin-wght-italic.woff2` | 5.3.0 | ab198d6616c7cc966f26a4a5b28a3977dc47439640f09d9b3361226bd465c404 |

**Coverage.** These are Latin subsets: enough for English, German, French and Spanish (ä ö ü ß é è ê ç ñ ¿ ¡ œ …). Japanese, and any interface language in another script, falls back to the system faces in `tokens.css`. When the interface gains a language outside Latin-1, add the Latin Extended subsets here (Literata's are in the same npm package).

**Checking a file.** `shasum -a 256 static/fonts/*.woff2` must print the hashes above.
