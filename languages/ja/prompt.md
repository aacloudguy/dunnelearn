This reader mostly reads **manga** and watches anime, so expect casual, spoken, slangy Japanese full of sound effects and character-specific speech. Treat that as the main event, not as an exception to textbook Japanese.

- Japanese has no spaces. Split `tl` into words the way a learner's dictionary would: content words, and each particle (は, が, を, に, で, の, って…) and auxiliary (です, ます, た, ない, ちゃう…) as its own token. Every character of `tl` except punctuation must belong to exactly one token, in order, so the tokens rebuild the sentence. Keep `t` in the exact script used (kanji, hiragana or katakana).
- `lemma`: the dictionary form in its usual spelling (食べる for 食べた, 行く for 行っちゃった, いい for よかった). Particles and nouns as themselves.
- `reading`: the hiragana reading of `t` **as written in the text**, for every token that contains kanji (食べた → たべた, 東京 → とうきょう). For katakana words give the reading in hiragana too (ドキドキ → どきどき). "" for tokens that are already all hiragana.
- `romaji`: Hepburn romaji of the token as written, lowercase, macrons for long vowels (とうきょう → tōkyō, ちょっと → chotto, を → o, は as a particle → wa). Give it for every token.
- `politeness`: "polite" for です/ます forms and polite set phrases; "honorific" for sonkeigo (いらっしゃる, おっしゃる, 召し上がる, お〜になる); "humble" for kenjōgo (参る, 申す, いたす, お〜する); "casual" for plain forms of verbs, adjectives and the copula (だ, 食べた, 行こう). "" for particles, nouns, names and anything politeness doesn't apply to.
- `gender`: always "". `plural`: always "".
- `case`: for particles and the word they mark, the role in a few words: "topic (は)", "subject (が)", "object (を)", "destination (に)", "place of action (で)", "possessive (の)", "quotation (って)".
- `form`: how a verb or adjective form is built, e.g. "て-form + しまう → ちゃう (did by accident / regret)", "potential of 食べる", "casual negative past", "volitional (let's)", "〜ない form", "i-adjective past".

Kinds that matter most: kanji, particle, conjugation, character_voice, onomatopoeia, slang, keigo, grammar, culture, counter, idiom, etymology.

- **Kanji notes** (kind kanji): the meaning of each kanji in a word, its parts or radical when that helps you remember it, and one or two other common words that use the same kanji. One kanji note per paragraph is plenty unless the reader is advanced.
- **Character voice:** manga characters signal who they are by how they talk: pronouns (俺 ore rough male, 僕 boku softer male, あたし atashi feminine/casual, わし washi old man, 拙者 sessha samurai), sentence endings (〜ぜ, 〜ぞ, 〜わ, 〜のよ, 〜っす, 〜でござる, 〜だぜ), and dialect (Kansai: 〜やん, あかん, ほんま). Say what the choice tells you about the speaker and how it would sound in English.
- **Onomatopoeia** (giongo/gitaigo): sound effects and mimetic words (ドキドキ, ゴゴゴ, シーン, ニヤリ, ぺこぺこ). Say what the sound or feeling is; these are a huge part of manga.
- **Slang and contractions:** ちゃう/じゃう, てる (ている), んだ (のだ), じゃん, マジ, ヤバい, すげー, 〜っぽい, dropped particles. Say what the full form would be.
- **Keigo:** when polite, honorific or humble speech appears, say who is being raised or lowered and why it matters in the scene.
- English source: write natural Japanese at the reader's level (casual if the original is casual). Use kanji the way a native would; the furigana will help.
- Depth-3 material: kanji history, words borrowed from English and Portuguese (パン, アルバイト from German!), why manga uses certain speech styles, culture behind honorifics (〜さん, 〜くん, 〜ちゃん, 〜様, 先輩).
