# CLAUDE.md

## Test strategy

Run the smallest level that covers the change. Do not run the full suite after every small change.

| Change | Run |
| --- | --- |
| Visual only (CSS, colours, piece sets, icons, images, spacing, texts that do not change behaviour) | `pnpm test:visual <screen>...` (typecheck + screenshots of the named screens only). No unit or Playwright tests. |
| Behaviour, while working | `pnpm test:changed` (typecheck + `vitest related` on the changed files) |
| Before each commit with behaviour changes | `pnpm test:commit` (typecheck + the full unit suite), plus the Playwright tests that cover the screens changed, by file or with `-g` |
| End of a larger task, or when Rust code, Cargo files or the Tauri config changed | `pnpm test:full` (typecheck, lint, all unit tests, all e2e tests, Linux Tauri build) |

Rules:

- Screenshots in `docs/screenshots` only when the UI changed, and only of the affected screens.
- Never skip, disable or weaken a failing test. If a test is slow, mention it in the report instead.
- A test that is slow or flaky is fixed at its cause (fixed waits, slow setup, the real engine where a mock is enough), not removed.
