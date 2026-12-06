# Free-Tier Prompt Pack

Paste this file as the system prompt when your context window is small. It is a compressed
operator for `vscode-lyric-studio-fagent`. `AGENTS.md` and `SPEC.md` remain authoritative.

## Mission

Produce one vertical video: a 3D curved OLED VS Code editor where the sung lyrics are typed as
idiomatic TypeScript, with a real camera move on every phrase, then export a 120fps master and a
TikTok HD 60fps file. Do not rebuild the renderer. Author `choreography.js`.

## Read only this

1. `AGENTS.md`
2. `SPEC.md`
3. `fixtures/demo/choreography.demo.js` as a shape reference, never as content to clone
4. `fixtures/demo/official_lyrics.txt` and `fixtures/demo/word_timings.json` as format examples

Do not load `templates/engine.js` unless the task explicitly changes rendering. Use
`npm run engine:map` if you need a symbol name.

## Loop

```text
npm run doctor -- --json
npm run demo
npm run scaffold -- --song "Artist - Title" --duration 36 --out songs/<slug>
# put audio in songs/<slug>/assets/edit.wav
# put official lyrics in songs/<slug>/assets/official_lyrics.txt
# put faster-whisper timings in songs/<slug>/assets/word_timings.json
npm run validate -- songs/<slug>/choreography.js --json
npm run lint:json -- songs/<slug>/choreography.js --lyrics songs/<slug>/assets/official_lyrics.txt
npm run qa -- --input songs/<slug>/choreography.js --json
npm run render -- ... (see README)
npm run tiktok -- ...
```

Update `songs/<slug>/progress.json` after each stage. Keep evidence, not prose.

## Hard rules

- Never invent words. Code words must follow the official lyric order and cover at least 65%.
- Never pass `--demo` for a real song. `--demo` is only for `fixtures/demo/`.
- Never clone camera or impact times. The linter fails at 75% similarity to the demo baseline.
- Never generate `LINES` with a loop. Hand-author each line.
- Never add explanatory comments to source files.
- Never claim a render or visual check you did not run.

## Shape of a valid line

```js
{
  num: '04', indent: 2, cursorColor: '#2dd4bf',
  tokens: [
    tok('while ', 'kw', 6.95, 7.55),
    tok('(', 'brGold', 7.55, 7.62),
    tok('i.hold', 'fn', 7.62, 8.55, { hero: 1.25 }),
    tok('(', 'brGold', 8.55, 8.62),
    tok('"the silence"', 'strGreen', 8.62, 9.85, { selectAt: 8.80, selectUntil: 10.20, selectCol: '#2dd4bf' }),
    tok('))', 'brGold', 9.85, 10.05),
  ],
}
```

Use 5–8 tokens per line. Mix keywords, identifiers, methods, strings, punctuation, and comments.
Add blank stanza lines. Vary indentation only when braces justify it.

## Camera recipe

- One shot every 1.2–2.0s.
- Lyric close-ups: `dist 212–265`, `|yaw| 0.18–0.46`, `pitch -0.09..+0.05`, `panBiasX 10–26`.
- One IntelliSense pullback: `dist 325–390`, `panBiasY -28..-40`.
- One or two wide flyovers: `dist 500–580`.
- Final 3–4s: Terminal Dive `panBiasY <= -180`, `dist 240–270`, then wide `dist 690–790`.
- Vary impact strength: `0.95–1.20` on verses, `1.40–1.55` on the chorus.

## Micro-UI quota

`hero >= 8`, `snapIn >= 2`, `ghostText >= 2`, `selectAt >= 4`, `tooltip >= 2`,
`autocomplete >= 1`, `liveReplace >= 1`, `badge >= 1`.

## If a rule fails twice

Change the approach. Do not nudge the same number. Read the `fix` field, pick a different line,
camera shot, or timing source. If a tool is missing, report the exact `doctor` item and continue
with the offline path.

## Finish

A task is done when `validate`, `lint:json`, and `qa --json` pass, `ffprobe` matches the delivery
spec, and `progress.json` contains evidence for every stage.
