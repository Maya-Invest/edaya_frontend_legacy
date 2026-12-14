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

Run `cargo xtask seed local` in the Rust checkout for disposable demo schools and captured OTP delivery. Do not reset an existing database just to run a demo. `/login/demo` is available only in development; it prefills the shared passwordless form and never signs in automatically. Send the OTP, reveal/copy the test code explicitly when the backend advertises capture support, then verify it normally. Portal teachers are not included in this picker.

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

From the frontend root run `bun repo test performance` with Chromium and a prepared Rust fixture toolchain. The harness starts a disposable demo school and checks the production browser budgets on loopback ports 14173 and 14174. Results go to `.ci-evidence/rust-performance.json`. Use `bun repo test rust-benchmark` for separate journey timings.

Release the additive API and refresh the generated client before enabling these reads. Build with `VITE_CONTEXT_QUERY=false`, `VITE_DIRECTORY_QUERIES=false` or `VITE_TIMETABLE_QUERY=false` to revert that path independently. Do not retry authorization errors against the older endpoints.

### Workspace read qualification

Deploy the API first. Set `VITE_WORKSPACE_QUERIES` to a comma-separated allowlist at build time. The default is empty. Remove an entry and rebuild to roll it back. Names are `shell`, `student`, `guardian`, `staff`, `attendance`, `roster`, `sheet`, `subjects`, `logbook`, `contacts`, `notes`, `placements`, `sanctions` and `labels`. Never automatically switch paths on an authorization error. Shell catalogs remain secondary to academic readiness. The notes, contact, health and portrait sections retain separate permissions and refresh boundaries.

Use `bun repo test rust` to verify browser journeys with the prepared client and a matching Rust Worker.

## Dependency composition and tests

Use `src/lib/composition` for shared application dependencies. A route-specific composition module connects the production adapter to a plain service factory and supplies the service to local state. Keep API calls out of Svelte views. Use the corrections route as a working example of pagination, teardown and optimistic mutation handling. The school invitation service is available through the root workspace context.

Run `bun repo test integration --suite webapp` at the repository root for the [local browser suite](../../tooling/integration-tests/README.md). Use `--suite cross-app` for shared administration and school scenarios.

School and class student directories share the registration service under the school students route. Each directory owns its own selection and abort controllers. The two entry points supply different identity fields. Preserve the original creation key when retrying a failed enrollment. The guardian directory supplies its own command port. Account invitations, guardian selection and relationship editing are shared across drawers through the composition modules in `src/lib/composition`.

For a store that owns its filter lifecycle, set `manualDisposal` on its list filters and call `filters.dispose()` from the store’s teardown. The route layout registers teardown with Svelte. Use the scope guard on mutations when a late response could affect a different actor, year or school.

The teacher and staff directories inject their reads and commands through each route’s `composition/directory.ts`. Pass an instance to the page constructor. Assignment and permission changes belong to that instance. A preview must leave the active grants, cache and version counters untouched. After staff creation, a failed profile assignment can be retried on the saved member. The directory tests under `tests/unit` cover stale reads, retries and overlapping submissions with fake ports.

The class configuration, teaching and assessment routes supply their dependencies through their layouts. Class updates distinguish omitted options from explicit clears. Both offering controls share the same revision check and refresh. Use the injected assessment setup service for creation. A period change invalidates the pending draft, and the grading tab shares the page’s permission and review context.

Daily attendance, lesson attendance and student absence entry use the same application service in `src/lib/application/attendance.ts`. Inject the writer through the route’s composition module. The service reads the current call before writing, merges existing draft marks and corrects only changed official marks. Each mounted day or lesson owns an independent set of pending edits. Clear it when the detail closes. A failed edit restores just its own affected rows. Student history and review reads use the same actor, school, year and grant identity to discard stale results.

Class and student reports share command creation in `src/lib/application/report-cards.ts`. Inject command, clock and identifier ports from composition. Publishing uses the reviewed draft, grading and report configuration revisions. Class generation reads the missing roster again on retry. Export batches contain at most 50 reports. Student report and document tabs share a single annual report state for the open student. Clear it on teardown and dispose the class store when its layout closes.

The timetable layout constructs one set of planning actions per mounted class view. Use `timetable/application/lesson.ts` for one-off lessons and the session logbook service for original entries, correction requests and revisions. The timetable adapter retains the optional workspace query and its individual-read fallback. Session validation, draft saves and rescheduling belong to the open session. Dispose the page and planning actions when the layout closes.
