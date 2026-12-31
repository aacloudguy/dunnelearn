# Engine comparison

How the engines compare on DunneLearn's real work: annotating a paragraph into the
structured notes the reader shows. Filled in from live runs; update it when defaults change.

## Method

The same four inputs for every engine, at the "intermediate" level:

1. Three German paragraphs (a contract signing in Munich, a negotiation, a criticism; about
   35 words each, with relative clauses, passive voice and Konjunktiv I).
2. One Japanese sentence with kanji readings and polite verb forms.

For each: whether the answer matched the schema on the first try, time per paragraph, cost
(from DunneLearn's own spend record), and a quality look at the translation, the token
details (lemma, gender, case, form) and the notes.

## Results

| Engine | Model | Schema OK | Time / paragraph | Cost / paragraph | Notes quality |
|---|---|---|---|---|---|
| Claude (API) | claude-haiku-5-5 | yes, 4 of 4 | 24–32 s | about $0.004 | very good |
| Gemini (API) | gemini-3.5-flash-lite | yes, 4 of 4 | 6–9 s | about $0.011 | good |
| Ollama (local) | gemma4:12b, RTX 3080 Ti | yes, 4 of 4 with `num_ctx = 32768` | 20–27 s | none (local) | good, with grammar slips |

Time and cost for Claude and Gemini: runs of 2026-12-31, with version 0.10.0's prompts and the
`[prices]` in `config.toml`, one fresh database per engine. Notes quality, and Ollama: runs of
2026-11-28. The three German paragraphs of the two dates are alike in length and grammar, not
word for word the same.

At these rates an article of 25 full paragraphs costs about 10 US cents with Claude and about
28 with Gemini. Short paragraphs cost less, and a page already read costs nothing.

**Claude (claude-haiku-5-5).** Natural translations. Notes catch what matters: Konjunktiv I
in reported speech, the Konjunktiv I passive perfect (`beschlossen worden seien`), separable
`vorwerfen` with a dative person, てくださる, hearsay そうです, まで vs までに. Small slips:
an article given the noun's lemma (`der` → "die Regierung"), one lemma without its article.
Four calls cost $0.015 together (5,400 to 8,300 output tokens each).

**Gemini (gemini-3.5-flash-lite).** By far the fastest. Natural translations and the right
main points (Konjunktiv I in reported speech, `vorwerfen` with dative and accusative, てくださる,
hearsay そうです, 決まる as intransitive), with lively notes. Fewer notes on the hardest
paragraph (5, against Claude's 8), and one muddled note (`worden seien` "instead of `sind`").
Gives kana words a reading identical to the word, which is harmless. It costs about 3× Claude
Haiku per paragraph at the `[prices]` in `config.toml`, because its output tokens cost five
times as much. Four calls cost $0.045 together (3,500 to 4,900 output tokens each).

**Ollama (gemma4:12b).** Translations as good as Claude's. Notes cover the same main points
(Konjunktiv I, `worden` vs `geworden`, くださる, hearsay そうです) but with more grammar mistakes:
`werfen` tagged 3sg (it is 3pl), `kleinere` called weak declension (strong), 会議 given the
role "place of action", and a confused second half in the そうです note. Fine for reading
practice; check its grammar labels against another source.

## Known limits

- Ollama, thinking models (qwen3, gemma4 and similar): DunneLearn turns thinking off
  (`think: false`). With it on, the model spent the whole context reasoning and returned
  nothing.
- Ollama, context: gemma4 writes indented JSON, which uses many tokens. At the default
  `num_ctx = 16384`, two of the four inputs ran out of context ("Too long for this model's
  context"). At 32768 all four passed. `num_ctx = "auto"` (the default) picks 32768 by
  itself only when Ollama runs on the same computer and it has 32 GB of memory or more; for
  Ollama on another machine (like this test), set `num_ctx` by hand.

- Prompts were written for Claude. Gemini and local models may need prompt adjustments;
  any prompt change bumps the cache version.
- Ollama: quality and speed depend on the model and the machine. Image reading needs a
  model with vision.
