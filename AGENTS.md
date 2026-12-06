# AGENTS.md — free-tier parity contract

This file is the short operating contract for any AI coding agent. Read this first.
`SKILL.md` is the long manual; `references/` is deep background. Do not load them all at once.

## What this repo builds

A 1080x1920 @ 120fps 3D Curved OLED VS Code kinetic lyric video, plus a TikTok HD 60fps master.
The creative payload is `choreography.js`. The renderer is `templates/engine.js` and usually
does not need to be read or edited.

## Read order

1. `AGENTS.md` (this file)
2. `SPEC.md` when you need a threshold
3. `prompts/free-tier.md` when your context window is small
4. `SKILL.md` sections 1-3 only
5. `references/production-lessons.md` when the task involves a real client revision
6. `references/camera-choreography.md` only when changing camera grammar
7. `templates/engine.js` only when the task explicitly changes the renderer

If your context window is small, stop after step 2. Use `grep` for anything else.

## Commands

```bash
npm ci
npm run doctor
npm run demo
npm run lint -- <project>/choreography.js --lyrics <project>/assets/official_lyrics.txt
npm run lint:json -- <project>/choreography.js --lyrics <project>/assets/official_lyrics.txt
npm run validate -- <project>/choreography.js --json
npm run qa -- --input <project>/choreography.js --json
npm run scaffold -- --song "Artist - Title" --duration 36 --out songs/<slug>
npm test
```

`npm run lint:json` is the primary feedback loop. It emits machine-readable findings with
`rule`, `severity`, `message`, and `fix`. Fix errors one rule at a time and re-run.

## Definition of done

A task is done only when all of these are true:

- `lint:json` exits 0 with zero errors.
- `--lyrics` was passed for every real song.
- `qa --json` reports `ok: true`, or the report clearly states which metric could not be measured.
- The render exists and `ffprobe` reports the expected resolution and frame rate.
- `progress.json` records the evidence for each stage.

If a tool is missing, report the exact missing dependency from `npm run doctor`. Never claim a
render or visual check that you did not perform.

## Free-tier operating loop

```text
doctor -> scaffold -> demo -> author choreography -> lint:json -> qa:json -> render -> tiktok
```

Rules for small models:

- Do not regenerate the engine, the server, or the renderer. Copy them.
- Do not invent timings. Read `word_timings.json` and `official_lyrics.txt`.
- Do not copy another song's `CAMERA_SHOTS` or `IMPACT_TIMES`. Re-time them to this song.
- Do not satisfy the gate by copying `templates/choreography.template.js` verbatim. The gate
  now checks lyric order, novelty against a baseline, and token timing order.
- Keep a single `progress.json`; update it after each stage instead of holding state in context.
- When a rule fails twice, change the approach. Do not keep nudging the same number.

## When to ask the user

Ask only at these decision points:

- The song title or artist is genuinely ambiguous.
- The supplied clip duration conflicts with the requested duration.
- Whisper produced words that are not in the official lyrics and the meaning changes.
- A visual choice is subjective and the user has not supplied a reference or mood.

Do not ask for permission to run a documented command. Do not stop because a tool is missing;
run `doctor --json`, report the exact missing item, and continue with the offline path if possible.

## Identity and branding

- `META.author` is the song title, never a seller watermark.
- `META.title` is the active file name, for example `about-you.ts`.
- `META.brandTab` is the artist tab, for example `the-1975.ts`.
- Keep the OLED void `#000000` and keep syntax fully saturated.

## Ownership

This is a rebrand of the MIT-licensed VS Code Lyric Studio by Aditya Putra Bramasta.
Keep the original `LICENSE` notice and the credit in `README.md`.
