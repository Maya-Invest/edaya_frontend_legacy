# Frontend repository tooling

`@edaya/web-repo` owns the typed Bun command tree, repository checks, backend-client preparation, supervised integrations and release artifacts. Invoke it from the frontend root with `bun repo`; use `--help` at any command depth. Workspace scripts such as `bun run check` perform different work from repository commands such as `bun repo check`.

## Backend inputs and setup

```sh
bun run repo generate client staging
bun run repo generate dependencies
bun run repo generate setup
bun run repo check
bun run verify
```

Local preparation defaults to backend `main` for production and `staging` for staging. CI selection follows the event rules below. Preparation resolves once and builds the TypeScript client from that immutable SHA into ignored `.generated/api-client`. Both apps consume that package. A moving backend branch cannot alter an already prepared client. The selected branch identifies tested source, not necessarily the deployed backend.

For local preparation, `--ref <branch-or-commit>` overrides the backend input, or `--backend-root <clean-checkout>` uses an existing resolved checkout. They are mutually exclusive. The client and release Worker share one Rust revision. The isolated generator in `tooling/codegen/typescript` installs its locked dependencies before the frontend workspace and reads only `contracts/openapi.json` from Rust for code generation. Real browser checks compare the Worker contract with the prepared OpenAPI fingerprint before startup. Development CI matches source branches with a `dev` fallback. Release CI uses the [reviewed Rust commit and schema fingerprint](ops/release-backend.json). Manual validation exposes an explicit backend override.

`generate dependencies` installs and verifies dependencies against the prepared client. `generate setup` prepares SvelteKit inputs. Checks do not create local environment files or rewrite generated sources. Repeat preparation explicitly when changing backend input. Client cache identities include backend SHA, generator/runtime inputs and lockfiles; invalid checksum entries are rebuilt. Turbo task caches include the prepared client record so a regenerated contract invalidates previous verification and build results. Package-registry credentials are unnecessary.

## Checks and tests

`bun repo check` validates command documentation, the prepared client, brand assets/tokens, repository environment files, the six-spec documentation layout and frontend architecture. The doctor includes tracked and unignored new documentation, so new sprint/reference folders fail before commit. `bun repo check doctor` runs just environment and layout checks.

`bun run verify` runs repository and workflow checks, quality, a local verification build with a production asset check, and workspace tests including contracts. `bun repo test tooling` runs this package's Bun suite. `bun repo test contract` runs a focused selection of production transport and schema checks. `bun repo test integration` runs [frontend journeys](../integration-tests/README.md) against a local HTTP mock and records diagnostic coverage and timings. `bun repo test qualification` builds the Rust Worker from pinned sources, runs all 24 compatibility suites and enforces the production performance budgets.

`bun repo check architecture` checks both apps. Services and reactive stores receive time, browser effects and identifiers through ports. Assemble runtime clients in adapters or composition modules, including route-local `composition.ts` or `*-composition.ts` files. Resolve the current client when invoking an operation so school switches use the current session. See [frontend coverage](../integration-tests/README.md) for local evidence without a Rust server.

Use the pinned Bun version and Node.js 22 for Playwright and Wrangler. Both browser jobs use [the Chromium setup action](../../.github/actions/setup-chromium/action.yml) after synchronizing SvelteKit. Each runner installs Linux dependencies and restores `~/.cache/ms-playwright` using the runner OS, architecture and installed Playwright version. Playwright downloads missing browser builds. Compare the cache lookup and restore time plus browser installation time across hits and misses in the job summaries. These timings exclude system packages and the post-job cache upload.

Frontend journeys use in-memory fixtures. Run `bun repo test visual` locally for migration reviews. PR validation and release qualification do not require screenshot comparisons. Real compatibility checks start disposable Workers with local storage.

`bun repo test unit` forces fresh workspace test execution, including the tooling package once. Webapp unit discovery includes every test directory under `tests` apart from the supervised integration tree. One Bun process runs all school suites with a shared framework preload and no per-file isolation. See [state tests](../../apps/webapp/tests/unit/README.md).

Use `bun repo test integration --suite onboarding` for onboarding and `bun repo test smoke` or `--suite legacy-webadmin` for administration. These and the other focused real-backend suites use the disposable Rust Worker. Set `EDAYA_RUST_ROOT` to select a checkout with a matching OpenAPI fingerprint. A failed Worker check never falls back to another backend. The `webapp`, `webadmin` and `cross-app` selections use isolated local scenarios. Focused and mock runs invalidate prior integration evidence and cannot finalize or deploy a release. Use `bun repo test rust-benchmark` for local browser timing. Use `bun repo test performance` to check the Staff production budgets on the Rust Worker demo school. It uses a private mailbox to authenticate before measurement, then checks fresh browser contexts and warm reloads. The local profile uses loopback ports 14173 and 14174 and writes `.ci-evidence/rust-performance.json`. Release qualification always builds the pinned Rust Worker. The reuse option applies only to diagnostics.

## CI and release procedure

| Event | Behavior |
| --- | --- |
| PR into `main` or `staging` | Quality, unit and contract tests, destination builds and mock journeys |
| Push to another branch | Preparation, then parallel quality and unit/tooling tests; no build, browser qualification or deployment |
| Push to `staging` / `main` | Qualify the pushed revision without publishing |
| Manual deployment | Qualify the exact workflow commit on `staging` or `main`. Only a fresh dispatch with `publish` selected and protected approval for both commits can publish |
| Manual validation | Run `pr_validation.yml`; select target (default `staging`), source revision and optional backend override; never deploy |

Entry points expose the graph directly, with every job calling a reusable workflow and no inline execution jobs:

| File / workflow name | Reusable jobs |
| --- | --- |
| `branch_check.yml` / `branche_check` | `_prepare` → `_quality_check` + `_unit_test` |
| `pr_validation.yml` / `pr_validation` | `_prepare` → quality + unit + build + integration → `_finalize` |
| `deploy.yml` / `deploy` | Full qualification → `_deploy` for both applications on an approved first manual attempt with `publish` selected |

`pr_validation.yml` combines PR and manual validation; there is no dedicated manual-validation workflow or frontend maintenance workflow. PRs use their merge SHA and base-branch target (`main` → production, `staging` → staging). Manual validation accepts `target`, `source_ref` and `backend_ref`. Branch and PR runs cancel superseded runs; manual validation uses its own `validation-<workflow-ref>-<target>` cancellation group.

Deployment has no environment selector. The selected workflow branch fixes the destination: `staging` → staging and `main` → production. Only manual validation accepts a `source_ref` override. Release preparation always uses the exact workflow commit. In release mode, `_prepare.yml` rejects tags, other branches and mismatched targets before source checkout or backend acquisition. Deployment retains the `deploy-staging` and `deploy-production` concurrency groups with cancellation disabled.

`_prepare.yml` resolves the frontend and generated-client backend commits once, prepares the checked API client and uploads `prepared-<run>-<attempt>` with `.generated/` and the frozen lockfile. Shared setup verifies the snapshot, installs frozen dependencies, checks both installed clients and synchronizes SvelteKit. The release Worker uses the same Rust commit as the client. Only preparation and the release compatibility job receive the backend checkout token.

After preparation, quality and unit checks (including contracts) run in parallel. PRs, manual validation and releases also start the destination builds and mock browser journeys independently. The journeys use separate test builds. Only releases add the compatibility job. It checks out the pinned Rust revision, installs its Cloudflare tools with Bun 1.4.4 for the version 2 lockfile, then restores Bun 1.3.14 for the frontend. It runs the full browser catalog and production performance budgets against one Worker build.

Caller `qualification` invokes `_finalize.yml` even after failures. **Full validation** first requires every prerequisite to succeed. It then checks the build hashes, journey checkpoints and coverage inventory. `ci validate <environment>` leaves the manifest in the built state. `ci finalize <environment>` additionally requires all successful Rust suites and the cold and warm performance samples. Only a release can upload a qualified build.

Each stage identifies the frontend commit, client backend commit, client and lockfile checksums, environment, run ID and attempt. Release evidence also records the Rust commit, schema fingerprint, Worker checksum and performance report checksum. Restoration checks revisions against preparation outputs. Finalization and deployment use the existing build. Run `bun repo ci qualify staging` from clean frontend and Rust checkouts for a complete local candidate. It clears stale success and creates a new attempt. For independent diagnosis use `bun repo test integration`, `bun repo test visual`, `bun repo test rust` and `bun repo test performance`.

Bun downloads, immutable generated clients and quality/tool caches are acceleration only. Prepared inputs, stage evidence and builds cross jobs as run-attempt-specific artifacts. Release builds and browser results are not shared caches. Preparation and stage durations appear in job summaries; quality details and sanitized browser diagnostics upload on failure. Re-running only failed jobs in a new attempt cannot borrow older artifacts: rerun all jobs to produce a complete matching candidate.

Pushes to `dev`, `staging` and `main` cannot publish. Inspect the deployed workflow version and stop older publishers before promotion. Obtain approval **before** a push or merge if it would still publish. For a release, start a fresh `deploy` dispatch with `publish` selected on the destination branch. Reruns can validate only. Require independent review on the corresponding GitHub environment. Confirm both existing Svelte Workers and their domains, then authorize the exact pair of commits before accepting the job. Deployment is serialized per environment without cancelling active deployments. Failure, cancellation or skipped qualification cannot deploy. Restoration selects the unique qualified artifact from the same run and attempt, checks out its recorded source commit, restores frozen dependencies and verifies checksums. Deployment uses the existing build; it never resolves another backend branch or generates another client.

Configuration required in GitHub:

- Grant `BACKEND_CHECKOUT_TOKEN` read access to repository contents in `Maya-Invest/edaya_backend` for client preparation and release checks.
- Set the protected environment secret `EDAYA_WEB_APPROVAL` to `<environment>:qualified:<frontend SHA>:<backend SHA>` for both sites. Use full SHAs and remove it after the approved attempt.
- `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`: environment deployment credentials/configuration.
- Branch protection: caller ID `qualification` and inner name **Full validation** are retained. Extraction can change the displayed required-check context (for example `qualification / Full validation`). Confirm it on a non-deploying PR/manual rehearsal before any separately authorized required-check update. This consolidation does not change branch protection.

Development pushes use the matching backend branch; PRs use their source branch while testing the frontend merge commit. If that backend branch is absent, CI selects backend `dev`. Authentication and network errors never trigger fallback. Missing `dev` fails. Manual validation overrides never fall back. Both release branches use the reviewed [Rust commit and SHA-256 of contracts/openapi.json](ops/release-backend.json). To advance the pin, update both frontend pins together, regenerate both clients, requalify the exact three commits and renew approvals. CI checks the canonical repository, commit and schema before generation and fixture installation. The job summary records the requested ref, selected ref, fallback reason and immutable commit. Preparation requires a valid Rust OpenAPI contract and Cargo lockfile before cache restoration.

The pinned Rust commit must provide the fixture commands and an OpenAPI contract matching the prepared client. An unavailable commit, a mismatched schema or a failed budget check blocks release qualification.

```sh
bun repo ci qualify staging
bun repo ci deploy staging --dry-run
```

Qualification requires committed source (allowing the resolved `bun.lock`) and runs quality, unit/tooling tests, browser integration, and one destination release build before finalizing matching evidence. A deployment dry run still requires valid qualified artifacts. Emergency deployment uses `bun repo ops emergency-deploy staging --dry-run` followed, only when deliberately authorized, by the same command with `--yes`; this bypasses ordinary qualification and records evidence. It requires a separate `EDAYA_WEB_APPROVAL` using `emergency` in place of `qualified` and the same reviewed Rust input. Keep emergency authorization outside CI. It does not migrate or seed databases.

## Evidence and documentation maintenance

The Ubuntu integration job removes unused preinstalled Android and .NET SDKs before installing dependencies and requires 12 GiB of free workspace storage. Cleanup is restricted to GitHub-hosted Linux runners. Each browser suite checks for at least 2 GiB remaining in the workspace and temporary filesystem while the fixture is alive. Capacity logs and final directory totals are retained in `.ci-evidence/disk-usage.txt`; low disk capacity fails explicitly before browser navigation.

- `.ci-evidence/stages/` records mandatory stage outcomes and complete input/run identity.
- `.ci-evidence/validation.json` records a successful PR check with `releaseQualified: false`. Release runs join matching stages in `.ci-evidence/qualification.json` and preserve the Rust results and budgets in `results.json` and `rust-performance.json`.
- `.release/manifest.json` records commit, environment, tool/API identity, artifact hashes and status. Consumer evidence includes backend SHA and generated-client checksums.
- `.ci-evidence/reports/` contains sanitized JSON/CSV, masked browser captures and an HTML index. Integration clears its own previous report directories; private provisioning/session fixtures are excluded.
- Focused browser suites receive `INTEGRATION_ARTIFACT_DIR` from their runner. Create that directory before capturing screenshots and resolve every success/failure image beneath it. Standalone runs should use a repository-relative ignored output directory; hardcoded host paths such as `/private/tmp` fail on Linux and bypass diagnostic collection. Unit checks reject absolute screenshot path literals in registered focused suites.
- Screenshot runs use ignored `apps/webapp/.screenshots/<run-id>/`. Curated gallery instructions live in the [design-system README](../../design-system/README.md#visual-review).

Evidence describes a run; it does not pin future releases or prove an unrelated revision. Never copy old successful results into a new qualification. Plans, audits and historical evidence are preserved externally, with source identity and outstanding items.

`bun repo generate commands` updates the marked command block below and `ops/commands.txt`; `bun repo check commands` detects drift while preserving surrounding prose. Edit command behavior in `ops/commands.ts`, then regenerate. Engineering documentation belongs in READMEs; `docs/` contains only the six normative specs.

## Complete command reference

<!-- repo-commands:start -->

```text
Usage: bun repo <command>

Frontend repository commands. Use <command> --help for details.

Commands:
  dev                      Start webapp and webadmin using the prepared API client. Enable local OTP capture controls by default; set PUBLIC_TEST_OTP_ACCESS=false to opt out.
  check                    Run all repository checks.
  test                     Run test suites.
  build                    Build webapp and webadmin release artifacts without deployment.
  generate                 Prepare clients, dependencies and generated assets.
  ops                      Run operational checks and emergency deployment.
  ci                       Run CI verification and release operations.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo <command> --help

Usage: bun repo dev

Start webapp and webadmin using the prepared API client. Enable local OTP capture controls by default; set PUBLIC_TEST_OTP_ACCESS=false to opt out.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo dev

Usage: bun repo check [command]

Run all repository checks.

Commands:
  doctor                   Check configuration and repository layout.
  commands                 Check generated command documentation.
  client                   Check the prepared and installed API client.
  brand                    Check brand assets, tokens and visual literals.
  architecture             Check frontend architecture.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo check

Usage: bun repo check doctor

Check configuration and repository layout.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo check doctor

Usage: bun repo check commands

Check generated command documentation.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo check commands

Usage: bun repo check client

Check the prepared and installed API client.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo check client

Usage: bun repo check brand

Check brand assets, tokens and visual literals.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo check brand

Usage: bun repo check architecture

Check frontend architecture.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo check architecture

Usage: bun repo test <command>

Run test suites.

Commands:
  unit                     Run workspace unit tests.
  tooling                  Run the complete tooling package test suite.
  integration              Run local Playwright journeys or focused Rust checks without release evidence.
  contract                 Check production adapters against recording transports and the prepared schema.
  smoke                    Check administration and school ownership against a disposable Rust Worker.
  visual                   Compare compiled screens with reviewed checksums or a local EDAYA_VISUAL_BASELINE directory.
  performance              Check Staff performance budgets against a disposable Rust Worker.
  qualification            Run complete browser and performance qualification against a freshly built Rust Worker.
  rust                     Run browser suites against a local Rust Worker.
  rust-benchmark           Measure Staff browser journeys against the local Rust Worker.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo test <command> --help

Usage: bun repo test unit

Run workspace unit tests.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo test unit

Usage: bun repo test tooling

Run the complete tooling package test suite.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo test tooling

Usage: bun repo test integration [options]

Run local Playwright journeys or focused Rust checks without release evidence.

Options:
  -h, --help               Show help for this command.
  --suite <id>
      Select a mock application project or a diagnostic Rust Worker suite. Values: webapp, webadmin, cross-app, legacy-webadmin, availability, onboarding, provisioned, demo, student-profile, grading-entry, owner-school-switching, school-year-switcher, shared-design, guardian-profile, subject-enrollment, imports-ui, account-settings-ui, notification-log-ui, inbox-pages-ui, messaging-ui, family-feedback-ui, permission-profiles, teacher-tabs, attendance-ui, assessment-permissions, grading-configuration, timetable-selection.

Examples:
  bun repo test integration

Usage: bun repo test contract

Check production adapters against recording transports and the prepared schema.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo test contract

Usage: bun repo test smoke

Check administration and school ownership against a disposable Rust Worker.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo test smoke

Usage: bun repo test visual

Compare compiled screens with reviewed checksums or a local EDAYA_VISUAL_BASELINE directory.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo test visual

Usage: bun repo test performance

Check Staff performance budgets against a disposable Rust Worker.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo test performance

Usage: bun repo test qualification

Run complete browser and performance qualification against a freshly built Rust Worker.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo test qualification

Usage: bun repo test rust [options]

Run browser suites against a local Rust Worker.

Options:
  -h, --help               Show help for this command.
  --suite <id>
      Select one browser suite. Values: availability, onboarding, provisioned, webadmin, demo, student-profile, grading-entry, owner-school-switching, school-year-switcher, shared-design, guardian-profile, subject-enrollment, imports-ui, account-settings-ui, notification-log-ui, inbox-pages-ui, messaging-ui, family-feedback-ui, permission-profiles, teacher-tabs, attendance-ui, assessment-permissions, grading-configuration, timetable-selection.

Examples:
  bun repo test rust

Usage: bun repo test rust-benchmark

Measure Staff browser journeys against the local Rust Worker.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo test rust-benchmark

Usage: bun repo build <staging|production>

Build webapp and webadmin release artifacts without deployment.

Arguments:
  environment              Values: staging, production.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo build staging

Usage: bun repo generate <command>

Prepare clients, dependencies and generated assets.

Commands:
  client                   Prepare an API client from a backend revision or checkout.
  dependencies             Install and verify dependencies against the prepared client.
  setup                    Generate SvelteKit setup files for both applications.
  brand                    Generate brand CSS tokens.
  gallery                  Build the review gallery and manifest from existing screenshots.
  reviewed-brand-baseline  Record current assets and visual literals as the reviewed brand baseline.
  commands                 Regenerate the full command reference and saved help.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo generate <command> --help

Usage: bun repo generate client [staging|production] [options]

Prepare an API client from a backend revision or checkout.

Arguments:
  environment              Values: staging, production. Default: staging.

Options:
  -h, --help               Show help for this command.
  --ref <ref>
      Backend revision; mutually exclusive with --backend-root. Not allowed in CI.
  --backend-root <path>
      Existing backend checkout; mutually exclusive with --ref.

Examples:
  bun repo generate client staging
  bun repo generate client staging --backend-root ../edaya_backend_rust

Usage: bun repo generate dependencies

Install and verify dependencies against the prepared client.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo generate dependencies

Usage: bun repo generate setup

Generate SvelteKit setup files for both applications.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo generate setup

Usage: bun repo generate brand

Generate brand CSS tokens.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo generate brand

Usage: bun repo generate gallery

Build the review gallery and manifest from existing screenshots.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo generate gallery

Usage: bun repo generate reviewed-brand-baseline

Record current assets and visual literals as the reviewed brand baseline.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo generate reviewed-brand-baseline

Usage: bun repo generate commands

Regenerate the full command reference and saved help.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo generate commands

Usage: bun repo ops <command>

Run operational checks and emergency deployment.

Commands:
  smoke                    Run HTTP smoke checks against staging frontend shells.
  emergency-deploy         Build and deploy through the emergency qualification bypass; does not migrate or seed.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo ops <command> --help

Usage: bun repo ops smoke <staging>

Run HTTP smoke checks against staging frontend shells.

Arguments:
  environment              Values: staging.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo ops smoke staging

Usage: bun repo ops emergency-deploy <staging|production> [options]

Build and deploy through the emergency qualification bypass; does not migrate or seed.

Arguments:
  environment              Values: staging, production.

Options:
  -h, --help               Show help for this command.
  --yes
      Explicitly confirm the operation.
  --dry-run
      Preview without applying remote changes.

Examples:
  bun repo ops emergency-deploy staging --dry-run
  bun repo ops emergency-deploy staging --yes

Usage: bun repo ci <command>

Run CI verification and release operations.

Commands:
  verify                   Run repository checks, workflow lint, tooling tests, quality, builds and unit tests.
  quality                  Run repository checks, workflow lint, lint and type checks.
  build                    Build release artifacts once and record stage evidence.
  validate                 Validate PR stages and browser results without qualifying a release.
  finalize                 Qualify existing artifacts from matching stage evidence without rebuilding.
  prepare-inputs           Archive immutable client and dependency input identity.
  restore-inputs           Restore and validate frozen inputs for this run attempt.
  qualify                  Verify, integrate, build and qualify a release.
  deploy                   Deploy existing qualified release artifacts.
  workflows                Validate workflow definitions.
  setup                    Prepare CI tools and framework files where applicable.
  archive-inputs           Copy lockfile inputs into release evidence.
  browser-suites           Run browser suites against a local Rust Worker.
  client-key               Emit the backend/client cache key.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo ci <command> --help

Usage: bun repo ci verify

Run repository checks, workflow lint, tooling tests, quality, builds and unit tests.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo ci verify

Usage: bun repo ci quality [command]

Run repository checks, workflow lint, lint and type checks.

Commands:
  checks                   Run repository and workflow checks.
  lint                     Run workspace lint.
  types                    Run workspace type checks.
  finalize                 Validate complete matching quality evidence.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo ci quality

Usage: bun repo ci quality checks

Run repository and workflow checks.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo ci quality checks

Usage: bun repo ci quality lint

Run workspace lint.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo ci quality lint

Usage: bun repo ci quality types

Run workspace type checks.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo ci quality types

Usage: bun repo ci quality finalize

Validate complete matching quality evidence.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo ci quality finalize

Usage: bun repo ci build <staging|production>

Build release artifacts once and record stage evidence.

Arguments:
  environment              Values: staging, production.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo ci build staging

Usage: bun repo ci validate <staging|production>

Validate PR stages and browser results without qualifying a release.

Arguments:
  environment              Values: staging, production.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo ci validate staging

Usage: bun repo ci finalize <staging|production>

Qualify existing artifacts from matching stage evidence without rebuilding.

Arguments:
  environment              Values: staging, production.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo ci finalize staging

Usage: bun repo ci prepare-inputs <staging|production>

Archive immutable client and dependency input identity.

Arguments:
  environment              Values: staging, production.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo ci prepare-inputs staging

Usage: bun repo ci restore-inputs <staging|production>

Restore and validate frozen inputs for this run attempt.

Arguments:
  environment              Values: staging, production.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo ci restore-inputs staging

Usage: bun repo ci qualify <staging|production>

Verify, integrate, build and qualify a release.

Arguments:
  environment              Values: staging, production.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo ci qualify staging

Usage: bun repo ci deploy <staging|production> [options]

Deploy existing qualified release artifacts.

Arguments:
  environment              Values: staging, production.

Options:
  -h, --help               Show help for this command.
  --dry-run
      Preview without applying remote changes.

Examples:
  bun repo ci deploy staging

Usage: bun repo ci workflows

Validate workflow definitions.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo ci workflows

Usage: bun repo ci setup

Prepare CI tools and framework files where applicable.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo ci setup

Usage: bun repo ci archive-inputs

Copy lockfile inputs into release evidence.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo ci archive-inputs

Usage: bun repo ci browser-suites [options]

Run browser suites against a local Rust Worker.

Options:
  -h, --help               Show help for this command.
  --suite <id>
      Run one suite without full coverage validation. Values: availability, onboarding, provisioned, webadmin, demo, student-profile, grading-entry, owner-school-switching, school-year-switcher, shared-design, guardian-profile, subject-enrollment, imports-ui, account-settings-ui, notification-log-ui, inbox-pages-ui, messaging-ui, family-feedback-ui, permission-profiles, teacher-tabs, attendance-ui, assessment-permissions, grading-configuration, timetable-selection.

Examples:
  bun repo ci browser-suites

Usage: bun repo ci client-key <backend-path>

Emit the backend/client cache key.

Arguments:
  backend-path             Required value.

Options:
  -h, --help               Show help for this command.

Examples:
  bun repo ci client-key <backend-path>
```

<!-- repo-commands:end -->
