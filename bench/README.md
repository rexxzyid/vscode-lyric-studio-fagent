# Benchmark harness

The harness plans and scores the same five authoring tasks across free and paid model tiers.
It exists to prove that a free-tier agent can reach the same quality gate as a paid model
without cloning the demo fixture.

## Tasks and models

`bench/tasks.json` defines five tasks and three model slots:

- `free-a` and `free-b` are interchangeable free-tier agents.
- `paid-control` is the quality reference.

Every task points at a real fixture folder with `official_lyrics.txt` and `word_timings.json`.

## Plan a run

```bash
npm run bench:plan
npm run bench:plan -- --dir /tmp/fagent-bench --force
```

Planning scaffolds one run folder per task and model under `bench/runs/<task>/<model>/`
(or the `--dir` root). Each folder contains the engine, server, copied assets, `bench.json`,
and `PROMPT.md` with the exact instructions for the agent. Planning never calls a model.

## Score a run

```bash
npm run bench:score
npm run bench:score -- --json
npm run bench:score -- --strict
```

Scoring runs schema, lint, and QA against every authored `choreography.js`. A run earns:

- 10 points for a valid schema.
- 45 points for lint with zero errors, minus 5 per error.
- 15 points for QA.
- 20 points scaled by lyric order coverage.
- 10 points scaled by novelty below the 0.75 similarity limit.

The report groups averages by model and by tier. `--strict` exits non-zero when any run fails
schema, lint, or QA. Results are written to `bench/results.json`.

## Fixtures

- `fixtures/examples/` holds three passing golden examples with different moods.
- `fixtures/anti/` holds three intentionally failing examples used by the regression tests.
