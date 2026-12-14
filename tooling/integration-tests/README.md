# Frontend browser journeys

Use the repository's prepared client and dependency lock, Bun 1.3.14, Node 22+ and Chromium installed with `node node_modules/playwright/cli.js install chromium` in this workspace. From the repository root run `bun repo test integration`. Use `--suite webapp`, `--suite webadmin` or `--suite cross-app` for a diagnostic run. The runner sets `EDAYA_BUILD_OUTPUT=preview` for a separate static output under each application's `.svelte-kit/preview`. It builds both applications once and serves them on separate loopback origins per test. Each test owns an in-memory scenario. Opening another browser context keeps the scenario but separates cookies and browser storage.

Declare a new journey in `coverage/journeys.json` and add a spec under the matching Playwright project. Use the ID as the first word in its title. Use `fixtures/browser` and wait for observable UI state, including completion of pending mutations before navigating. Keep secrets and request payloads out of diagnostics. Unexpected network destinations, application exceptions, schema failures and unhandled operations fail the test. Every registered journey runs automatically. The registry requires all 20 staff, 10 administration and five cross-application journeys. Run `bun test coverage` here to verify ownership. The report validator requires exactly one passing execution per scheduled ID, with no skips or retries.

The runner writes sanitized timings and the existing coverage inventory under `.ci-evidence/frontend`. A candidate links a journey to named assertion checkpoints. Call the checkpoint helper after the relevant assertions. A full run must observe every registered checkpoint in its assigned journey. The sanitized summary records only registered labels. A checkpoint demonstrates that the associated code ran. Review the full original behavior before approving equivalence. The legacy owner remains required. Actions excluded from the provisioned matrix point to the exact loader unit case or the journey checkpoint that exercises them. A missing registration, missing test or incomplete run fails validation. The summary lists unexecuted journey IDs under `pending` for focused and visual runs. A passing mock summary carries no release authority. Use `bun repo test qualification` for the mandatory real-backend browser gate. The real-backend admin diagnostic `bun repo test smoke` uses a disposable Rust Worker. Staff diagnostics use `bun repo test rust --suite <id>`.

## Frontend coverage without Rust

Run `bun run repo test integration` followed by `bun --no-env-file tooling/integration-tests/coverage/reconcile.ts --frontend-only` on the same prepared checkout. The second command checks the complete browser report, runs the webapp units and writes `.ci-evidence/frontend/frontend-coverage.json`. A focused run or an external preview build cannot supply this evidence.

Each nonvisual responsibility needs a named unit, a journey checkpoint or a group of journeys for a legacy suite. Maintain unit names in [frontend-owners.json](../../apps/webapp/tests/fixtures/frontend-owners.json) and journey assignments in [registry.ts](coverage/registry.ts). A suite group requires each listed journey to pass. Unit assertions can cover URL handling or permission decisions independently of rendered interactions. The frontend report records only those assignments. It cannot retire tests or qualify a release.

## Browser isolation and timing

Each scenario allows direct connections only to its two application origins and mock API. Chromium sends other destinations to a local listener that closes connections without forwarding them. The fixture reports unexpected origins. Keep service workers blocked. Playwright request routing disables HTTP caching, so inject faults through the mock API.

Only fingerprinted files under `/_app/immutable/` are cacheable. Each browser context starts with an empty cache. Reloads still fetch HTML and API results. Keep checks after reloads when testing persistence.

For timer-driven workflows, observe the pending state and wait until the application has scheduled its next read before advancing the Playwright clock. Verify the real request and the resulting UI. The import journey follows this sequence for its status poll.

## Reconcile nonvisual coverage

Run these commands from the repository root on the same prepared source tree. Use the full suites for this check.

```sh
bun run repo test rust
bun run repo test integration
bun --no-env-file tooling/integration-tests/coverage/reconcile.ts
```

The last command verifies the source, mock journey report, assertion labels, browser run identity and every required suite. It also runs the webapp unit suite and verifies every named unit and redirect. It writes the individual outcomes to `.ci-evidence/frontend/reconciliation.json`. Inspect `unverified` separately. The legacy screenshot IDs need their own approved comparisons. Captures and the other visual suite cannot close those entries.

Each row keeps its primary owner. An overlapping journey can demonstrate individual assertions while the original test remains mandatory. Place checkpoints after observable results and give separate actions distinct names. Skipped, duplicate, stale or missing results fail reconciliation. A new focused browser run invalidates the previous complete set. Run reconciliation before starting another browser or visual suite. The report has no release authority.

## Visual comparison

Run `bun repo test visual` from the root to compare with [reviewed SHA-256 values](visual/reviewed.json). An explicit `EDAYA_VISUAL_BASELINE` directory of reviewed PNGs is available for local diagnosis only. This optional local migration review is independent of CI validation and release qualification. Match Chromium, OS fonts, locale and viewport. The suite compares login and the signed-in workspace in each application, plus student profiles, enrollment details, guardian profiles, teacher assignments, timetables, staff permissions, class editing, subject offerings, assessment creation, daily attendance entry and correction, grade entry, the published report roster, the teaching log editor and saved entry, payment entry, reconciliation, guardian conversations, read announcements, family feedback moderation, published results, school stamps, student certificate history, student import previews, completed batches, academic periods, the grading scale list and its editor, and open and resolved incidents in the staff application. Three viewport widths, English and French, and light and dark color schemes give 420 comparisons. The attendance, grading, timetable, finance, communications, family feedback, document, import, calendar and incident tests use software rasterization in Chromium for both capture and comparison to stabilize fractional border pixels. All comparisons require identical PNG hashes. The report must include every expected image exactly once in its assigned group and viewport. Capture records cannot satisfy comparisons. It waits for loaded content and fonts. Investigate any changed hash before changing references.

For a new reference only, compile the reference revision's two applications with the same loopback `PUBLIC_API_URL`, staging configuration and test OTP access. Set `EDAYA_BROWSER_BUILD` to the parent containing the two static outputs named `webapp` and `webadmin`, `EDAYA_BROWSER_PORT` to that API port, `EDAYA_VISUAL_BASELINE` to an empty directory and `EDAYA_CAPTURE_REFERENCE=1` for that one local run. Capture refuses to overwrite a file. Reference capture is disabled in CI.
