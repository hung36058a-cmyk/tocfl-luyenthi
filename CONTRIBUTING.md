# Contributing

Thanks for helping. This is a small, non-commercial project, and correctness and provenance matter more than features. Read the [README](README.md) first.

## Hard rules

These rules are not negotiable. PRs that break them are closed.

1. **Never create content.** No question, option, answer, audio or transcript may be written by a person or by an AI. If there is no source, there is no item. Fixing an item means fixing the *extraction* (parser or builder) so that it reproduces what is printed on the official page, never hand-editing text into the bank.
2. **Every item must be traceable.** It needs `source_url`, `source_file`, `source_sha256`, `fetched_at` and `license_note`. Missing fields make the validator reject the item. The schema is [packages/item-bank/item.schema.json](packages/item-bank/item.schema.json).
3. **Never commit exam content.** That means no PDFs, audio, page images, or question/answer/transcript text, including in issues, PR descriptions, test fixtures and screenshots ([ADR 0002](docs/adr/0002-content-not-in-repo.md)). Commit only scripts and the text-free `data/manifest.meta.json`. Tests use synthetic numbers or the placeholder fixture [app/e2e/fixture-manifest.json](app/e2e/fixture-manifest.json).
4. **When something is ambiguous,** pick the most reasonable option, record it in [docs/DECISIONS.md](docs/DECISIONS.md) and keep going.
5. **When a source is blocked** (403, login, captcha), record it in [docs/BLOCKERS.md](docs/BLOCKERS.md) and use the `data/inbox/` fallback. Do not try to get around the block.
6. **Report real numbers.** Every finished piece of work runs tests and lint and updates [docs/PROGRESS.md](docs/PROGRESS.md) with measured numbers, not estimates.

## Dev setup

Prerequisites are listed in [the README](README.md#run-it-in-3-commands) (Node 24, Python ≥ 3.11, ffmpeg, 7-Zip).

```sh
npm run setup                 # npm install + pip install -r pipeline/requirements.txt
npx playwright install chromium   # once, for the e2e tests
npm run bank                  # only needed to run the app on the real bank
npm run dev                   # http://localhost:3000
```

You can work on the app, the engine and the schema without building the real bank. The tests use the fixture or synthetic data.

Run Python modules from the repo root as `python -E -s -m pipeline.<module>`, not with `-I`, which drops the repo from `sys.path` ([DECISIONS #14](docs/DECISIONS.md)). Downloaded and extracted files are untrusted data. They are never placed on `sys.path` and never executed.

## Tests and lint

```sh
npm test                      # cat-engine (vitest) + item-bank validator + app unit + app e2e (Playwright)
python -m pytest pipeline     # pipeline tests (harvest, parse, qa)
npm run lint                  # app ESLint
npm run typecheck -w app      # tsc --noEmit (also: -w cat-engine)
npm run sim -w cat-engine     # CAT simulation (200 simulees), see docs/methodology.md
```

- E2E only: `npm run test:e2e -w app`. Playwright starts `next dev` on port 3100 with a fresh `app/e2e.db` seeded from the fixture (`DB_PATH=e2e.db`), so it never touches your real `app/tocfl.db`. Nothing else should be running on port 3100.
- README screenshots: `cd app && SCREENSHOTS=1 npx playwright test screenshots` writes `docs/screenshots/*.png` from the fixture. Look at every image before committing it. None may show real exam text.

## Verifying items (QA layer b)

Layer a (`python -E -s -m pipeline.qa check`) is automatic: schema, required provenance fields, file hashes, duplicates. Layer b is a person comparing an item with the original page:

1. Pick an item with `verified: false` from your local `data/manifest.json`. Its `source_file`, `source_sha256` and `source_page` tell you where it came from.
2. Open the rendered page image under `data/pages/<first 12 hex of the booklet sha256>/` (or the PDF under `data/raw/`). Compare the stem and every option character by character, and compare `answer_index` with the official answer key (PDF or xlsx). For listening items, also check that the audio plays the right question.
3. If it matches, append one line to `data/verification.jsonl`:
   ```json
   {"id": "<item id>", "verified": true, "verified_by": "<your handle>@<YYYY-MM-DD>", "checked": "stem+options vs page PNG, answer vs answer key"}
   ```
   The last line for an id wins.
4. Rebuild and re-check: `python -E -s -m pipeline.qa build && python -E -s -m pipeline.qa check && npm run seed`.
5. If it does **not** match, do not mark it verified and do not edit the text. Fix the parser (`pipeline/parse/`) or the builder (`pipeline/qa/build.py`), add a pytest case that uses synthetic text, rebuild, and check the item again.

`data/verification.jsonl` holds only ids, flags and who checked (no exam text) and is committed, so verification carries over to every clone.

## Reporting a wrong item

Open an issue and include:

- the **item id** (for example `paper-a-ls-mock1-q46` or `bank-q01116200-q1`). The UI does not print the id yet. Find it in the `data-item-id` attribute of the question card (right-click the card, then Inspect).
- its `source_file` and `source_page` if you have them,
- what is wrong (stem, an option, the answer, the audio, or the transcript), **described, not quoted**. For example: "option C is cut off after the 4th character" or "answer key says B, app says C".

Do not paste the question text, options, screenshots of real items or audio into the issue. That would redistribute the content (ADR 0002). Anyone with a local bank can look the item up by its id.

## Pull requests

- Keep each PR to one concern, with tests for any new logic.
- Update `docs/DECISIONS.md` for any judgement call and `docs/PROGRESS.md` with real numbers.
- Code is contributed under the [MIT license](LICENSE).
