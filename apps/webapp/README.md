# EDaya Webapp

SvelteKit staff workspace for school administration. Teachers, guardians and students are managed here; their portal accounts use their respective applications.

## Local development

Complete [repository setup](../../README.MD#prerequisites-and-first-time-setup), then copy `.env.example` to `.env` in this app if local overrides are needed. Start the local backend using its README. `API_URL` and `PUBLIC_API_URL` must identify the same API origin (default `http://localhost:9999`); browser access tokens use that origin as their resource/audience.

From the frontend root, `bun repo dev` starts both apps and enables explicit test-OTP controls unless `PUBLIC_TEST_OTP_ACCESS=false`. To start only this app with captured-code controls:

```sh
PUBLIC_TEST_OTP_ACCESS=true PUBLIC_APP_ENV=development bun run dev:webapp
```

The staff UI is available at http://localhost:5173. Normal release builds disable test-OTP access.

### Switch between staging APIs

In staging or development, open **API settings** on the sign-in page or under **Account → Profile**. Choose **Staging** (`https://staging.api.edayaplus.com`) or **Staging (Rust)** (`https://staging.api-rs.edayaplus.com`), then select **Switch API**. Development also offers localhost on port 9999. Select the option marked **default** to clear the override.

The browser saves the preset and reopens sign-in. Reload other open tabs to use the new API. Accounts and school records are separate across environments. Production ignores developer presets.

Invitation links use `b=1` for Rust or `b=0` for TypeScript. The WebApp remembers the selected issuer across sign-in and reloads. A production invitation can select only `https://api.edayaplus.com` or `https://api-rs.edayaplus.com`. A configured local fixture API stays pinned. WebAdmin has its own selection.

## Local demo access

Use a disposable local backend with the `demo-ci` fixtures and captured OTP delivery, following the backend's current preparation instructions. Do not reset an existing database just to run a demo. `/login/demo` is available only in development; it prefills the shared passwordless form and never signs in automatically. Send the OTP, reveal/copy the test code explicitly when the backend advertises capture support, then verify it normally. Portal teachers are not included in this picker.

The source of picker identities is [`tooling/web-fixtures/src/demo-login.ts`](../../tooling/web-fixtures/src/demo-login.ts):

| Email | Display role |
| --- | --- |
| `a.kone@ecole-ci.edaya.dev` | School owner |
| `j.aka@ecole-ci.edaya.dev` | Director |
| `f.assi@ecole-ci.edaya.dev` | Deputy director / staff coordinator |
| `m.zongo@ecole-ci.edaya.dev` | Educator |

Role labels do not grant permissions. After backend grant or assignment changes, check teacher names in timetables and teacher drawers; forbidden optional enrichment must degrade gracefully.

## Verification

From the frontend root, `bun run verify` runs repository checks, quality, builds, tooling tests and application unit/state tests. App-only quality is `bun run --cwd apps/webapp quality`. Browser workflows and capture prerequisites are documented in [tests/README.md](tests/README.md).

## UI development

Read the relevant [six implementation specs](../../AGENTS.md) before changing product behavior. Compose existing list, drawer, form and smart components. The development-only `/__design` gallery uses production primitives with isolated fixtures and returns 404 in production.

The staff webapp uses bundled Poppins/Inter fonts, supplied logos and generated semantic tokens. See [design-system maintenance](../../design-system/README.md) for token/asset checks and ignored visual evidence. UI-only styling preserves authentication, routes, permissions, data, fields and working layouts.

## Staff performance checks

Use sibling frontend and backend checkouts with their dependencies and generated clients prepared. Start at the frontend root. The harness uses disposable seeded data, a loopback-only test session and real authorized application handlers. It requires Chromium and ports 19871 and 19872. Never point this build at a deployed environment.

```sh
export EDAYA_PERF_OUT="$PWD/apps/webapp/.cache/performance.json"
(cd apps/webapp && PUBLIC_API_URL=http://127.0.0.1:19872 PUBLIC_APP_ENV=production PUBLIC_TEST_OTP_ACCESS=false bun run build)
(cd ../edaya_backend/tooling/integration-tests && EDAYA_PERF_RUNS=10 EDAYA_PERF_BUDGETS=1 bun test src/browser/performance.integration.test.ts)
bun apps/webapp/scripts/performance-report.ts "$EDAYA_PERF_OUT" > apps/webapp/.cache/percentiles.md
```

Each repetition opens a fresh context, then revisits the route with the browser cache and preflight cache warm. The marker follows the final first row, dashboard health section or timetable week selector. The script records the first session request, layout shifts, compressed resource sizes, application requests, preflights and search calls. The local server uses gzip. Warm resource sizes describe the encoded assets and can include cache hits.

- `EDAYA_PERF_PROFILES=delay,local,bandwidth` runs the 100 ms delay per API response including OPTIONS, a local control and a 2 Mbit/s aggregate cap on compressed static downloads for the dashboard. API responses in this profile run locally without a transfer cap. Use `EDAYA_PERF_ROUTES=/school/staff,/school/teachers` to select routes.
- `EDAYA_PERF_SIZE=large` seeds 500 teachers. `EDAYA_PERF_SIZES=small,medium,large` grows a single disposable school from demo size through 100 to 500 teachers and adds the size to each output filename. The large fixture with budgets enabled also exercises infinite scrolling, sorting, cancellation, drawer history, clearing and a complete CSV download. Use `EDAYA_PERF_PORT` to change the web port and set `PUBLIC_API_URL` to the next loopback port before building.
- CI uses one local repetition to gate deterministic request and transfer budgets. Compare timings on an idle machine using at least ten repetitions and an optional second input to the report script for the previous run.
- The same report accepts newline-delimited `performance.navigation` and `performance.api` event objects from Worker logs. Compare equivalent traffic windows by release, region, device and route. Keep samples free of URLs, identities and search text.

Release the additive API and refresh the generated client before enabling these reads. Build with `VITE_CONTEXT_QUERY=false`, `VITE_DIRECTORY_QUERIES=false` or `VITE_TIMETABLE_QUERY=false` to revert that path independently. Do not retry authorization errors against the older endpoints.

### Workspace read qualification

Deploy the API first. Set `VITE_WORKSPACE_QUERIES` to a comma-separated allowlist at build time. The default is empty. Remove an entry and rebuild to roll it back. Names are `shell`, `student`, `guardian`, `staff`, `attendance`, `roster`, `sheet`, `subjects`, `logbook`, `contacts`, `notes`, `placements`, `sanctions` and `labels`. Never automatically switch paths on an authorization error. Shell catalogs remain secondary to academic readiness. The notes, contact, health and portrait sections retain separate permissions and refresh boundaries.

For a paired comparison, use two production builds with the same API origin as above and separate output directories. Start from the frontend root. The candidate below exercises all paths checked by the comparison runner.

```sh
export PUBLIC_API_URL=http://127.0.0.1:19872 PUBLIC_APP_ENV=production PUBLIC_TEST_OTP_ACCESS=false
export EDAYA_PERF_BASELINE="$(mktemp -d)" EDAYA_PERF_BUILD="$(mktemp -d)"
(cd apps/webapp && VITE_WORKSPACE_QUERIES='' bun run build && cp -R build/. "$EDAYA_PERF_BASELINE/")
(cd apps/webapp && VITE_WORKSPACE_QUERIES=shell,student,guardian,staff,attendance,contacts,notes bun run build && cp -R build/. "$EDAYA_PERF_BUILD/")
export EDAYA_PERF_RUNNER="$PWD/apps/webapp/scripts/workspace-comparison.ts"
export EDAYA_PERF_OUT="$PWD/apps/webapp/.cache/workspace-comparison.json"
(cd ../edaya_backend/tooling/integration-tests && EDAYA_PERF_WORKSPACES=1 EDAYA_PERF_RUNS=10 bun test src/browser/performance.integration.test.ts)
```

The comparison alternates the baseline and candidate against one seeded school with a 100 ms API delay. Each sample uses a new browser context, followed by a reload. The first marker on the students route is the populated sidebar count. Other markers cover the student profile, off-page Staff and Guardian deep links and a daily attendance row. The report includes p50, p75, p95, request totals and encoded API response sizes. Use `EDAYA_PERF_TIMING_GATE=1` only in a controlled environment. Both cold and warm conditions need fewer business requests, a non-increasing median and p95 at or below 110% of baseline. Browser CI runs deterministic query and transfer budgets with `EDAYA_PERF_WORKSPACES=append`. A combined build measures a complete navigation. Isolate individual switches for attribution before rollout.
