# Golden and anti examples

## Golden examples

Each folder is a complete, lint-clean authoring answer for a different mood:

- `ballad-24s` — slow warm ballad, long held phrases.
- `dark-30s` — high-contrast night palette, fast cuts, terminal error recovery.
- `warm-34s` — golden-hour palette, IntelliSense pullback, chorus climax.

Every example ships `choreography.js`, `official_lyrics.txt`, and `word_timings.json`, passes
schema, lint, and QA, keeps lyric order coverage above the gate, and stays below the 0.75
novelty limit against `fixtures/demo`.

## Anti examples

These files must fail lint, and the regression suite asserts the intended rule:

- `clone-demo.js` → `TEMPLATE_CLONE`
- `paraphrase.js` → `LYRICS_PARAPHRASED`
- `flat-camera.js` → `ROBOTIC_CAMERA_LOOP`

## Verify

```bash
node --test test/examples.test.mjs
```
