# SPEC.md — single source of truth

When prose and code disagree, this file wins. `scripts/lint_choreography.mjs`,
`scripts/validate-schema.mjs`, and `scripts/qa.mjs` implement the numbers below.

## 1. Duration

| Range | Meaning |
|---|---|
| `< 5s` or `> 90s` | hard error |
| `20s–90s` | valid |
| `25s–65s` | normal client intake (whole clip) |
| `30s–42s` | default TikTok sweet spot |
| `> 45s` | warning, not an error |

The buyer's clip defines the default length. Only slice a climax when the brief asks for it.

## 2. Lyrics fidelity

- `--lyrics` is required for every real song. `--demo` is only for `fixtures/demo/`.
- Code words must cover at least **65%** of the official sung words.
- Code words must preserve sung **order**, measured by longest common subsequence.
- Invented unsung methods (`.decline()`, `.refuse()`) are errors.
- `word_timings.json` is the timing source. Do not invent timestamps.

## 3. Visual quotas

| Gate | Minimum |
|---|---|
| semantic syntax colors | 5 |
| hero tokens (`hero >= 1.15`) | 8 |
| snapIn tokens | 2 |
| ghostText | 2 |
| selectAt | 4 |
| tooltip | 2 |
| autocomplete | 1 |
| liveReplace | 1 |
| badge | 1 |

- Target **5–8 tokens per line**. Error below 4.2 average, warning below 5.
- Maximum **42 characters per line**.
- Hero intensity must vary across the edit, not repeat one value.

## 4. Camera

- Lyric close-ups: `dist 212–265`, hard error above `280`.
- Lyric shots: `panBiasY -12..+12`, hard error below `-18`.
- Terminal Dive: `panBiasY <= -180`, `dist 240–270`, inside the final 6s.
- Shot spacing: `0.30s` minimum, `2.5s` target maximum, `3.0s` hard error.
- At least 50% of lyric lines need a camera move within `±0.35s` of a line start or hero word.
- Vary `|yaw| 0.18–0.46`, `pitch -0.09..+0.05`, `panBiasX 10–26`.

## 5. Impact and novelty

- Impact strength `s` must use at least 3 distinct values across 5+ hits.
- At least 45% of impacts must align within `±0.40s` of a lyric start, hero word, or terminal event.
- A new song must not match the demo baseline on **75% or more** of camera and impact times.

## 6. Asking the user

Ask only when:

- the song title or artist is genuinely ambiguous;
- the supplied clip length conflicts with the requested length;
- Whisper words contradict the official lyrics and change the meaning;
- a visual choice is subjective and no reference or mood was supplied.

Do not ask permission to run a documented command. If a tool is missing, report the exact item
from `npm run doctor -- --json` and continue with the offline path when possible.

## 7. Definition of done

1. `npm run validate -- <song>/choreography.js --json` exits 0.
2. `npm run lint:json -- <song>/choreography.js --lyrics <song>/assets/official_lyrics.txt` exits 0.
3. `npm run qa -- --input <song>/choreography.js --json` reports `ok: true`, or names the metric it could not measure.
4. The master and TikTok renders exist and `ffprobe` matches the delivery spec.
5. `progress.json` records evidence for every completed stage.
