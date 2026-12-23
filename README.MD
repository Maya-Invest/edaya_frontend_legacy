# EDaya Web

Bun and Turborepo monorepo for the EDaya Prof webapp and platform webadmin.

## Repository layout

| Location | Responsibility |
| --- | --- |
| [apps/webapp](apps/webapp/README.md) | School staff UI |
| [apps/webadmin](apps/webadmin/README.md) | Platform operator UI; tenant, user and billing workflows remain placeholders |
| [tooling/repo](tooling/repo/README.md) | Repository commands, verification, backend-client preparation and releases |
| `tooling/web-fixtures` | Shared test constants and development demo accounts |
| [design-system](design-system/README.md) | Canonical tokens and bundled asset inventories |
| [docs/specs](docs/specs/documentation-spec.md) | Six normative implementation contracts, indexed by [AGENTS.md](AGENTS.md) |
| `.generated/api-client` | Ignored API client built from one resolved backend commit |

Engineering guides live in the README nearest their code. Plans, audit reports, historical QA packs, client onboarding material and design captures are archived outside this repository. Generated evidence belongs in ignored output directories; it is not a requirement source.

## Prerequisites and first-time setup

Use Bun **1.3.14** (the root `packageManager` pin), Git, and Node.js 22+ for the third-party Wrangler CLI. Backend access is required to prepare the generated API client. Unit tests, adapter contracts and the local [frontend browser suite](tooling/integration-tests/README.md) run with that prepared input. Real compatibility and performance checks also need the backend service prerequisites.

From this repository root:

```sh
bun run repo generate client staging
bun run repo generate dependencies
bun run repo generate setup
bun run repo check
```

Client preparation resolves backend `staging` by default and builds `.generated/api-client`; the dependency step installs both applications against that same package. Production preparation selects backend `main`. Use `--backend-root <clean-checkout>` for an existing backend checkout or `--ref <branch-or-commit>` for a local override; these options are mutually exclusive. See [backend inputs and setup](tooling/repo/README.md#backend-inputs-and-setup).

There is no published or committed vendored client. Prepare the client before dependency installation on a fresh checkout.

## Local development

Start a local API using the [backend development instructions](https://github.com/Maya-Invest/edaya_backend/blob/main/README.md). Run `cargo xtask seed local` in `../edaya_backend_rust` for disposable demo schools. Configure each app from its `.env.example`; `API_URL` and `PUBLIC_API_URL` must refer to the same API origin (default `http://localhost:9999`).

```sh
bun repo dev
```

This checks the prepared client and starts both frontends. The repository development command enables explicit test-OTP controls by default; set `PUBLIC_TEST_OTP_ACCESS=false` to disable them. The backend must also advertise capture support. Direct workspace development commands use their own environment configuration.

| Application | Local URL | Single-app command |
| --- | --- | --- |
| Staff webapp | http://localhost:5173 | `bun run dev:webapp` |
| Webadmin | http://localhost:5174 | `bun run dev:webadmin` |

See the [webapp README](apps/webapp/README.md#local-demo-access) for passwordless demo access.

## Verification and commands

| Command | Purpose |
| --- | --- |
| `bun repo --help` | Repository command groups; every command supports `--help` |
| `bun run verify` | Repository/workflow checks, tooling tests, lint, type checks, builds and unit tests |
| `bun repo check` | Repository, documentation, client, brand and architecture checks |
| `bun run quality` | Workspace lint and type checks |
| `bun run test` | Workspace unit and state tests |
| `bun run build` | Workspace builds |
| `bun repo test contract` | Exercise production transports and the prepared OpenAPI schema |
| `bun repo test integration` | Run registered frontend journeys against an isolated loopback API |
| `bun repo test visual` | Compare both applications against the [reviewed checksums](tooling/integration-tests/README.md#visual-comparison) |
| `bun repo test smoke` | Check admin and invitation workflows on a disposable Rust Worker |
| `bun repo test performance` | Check production Staff performance budgets with a disposable Rust Worker |
| `bun repo test qualification` | Run all browser compatibility and performance checks on a clean Rust revision |
| `bun run screenshots --list` | List available screenshot checkpoints |
| `bun repo ops smoke staging` | Read-only HTTP smoke against staging |

The [tooling README](tooling/repo/README.md) owns the complete generated command reference and CI/release procedure. The [webapp tests README](apps/webapp/tests/README.md) explains test authoring, local prerequisites and screenshot evidence.

## Test lanes

`bun repo test unit` runs workspace unit tests, including tooling once, with Turbo test caching bypassed. Webapp tests include `tests/lib`, `tests/unit` and `tests/routes`. Up to four Bun workers run the files with isolated module mocks and rune compiler plugins. Ordinary `bun run test` retains Turbo caching for local iteration.

Choose `--suite webapp`, `--suite webadmin` or `--suite cross-app` for one frontend project. Real-backend selections such as `--suite onboarding` use the Rust Worker. Use `--suite legacy-webadmin` or `bun repo test smoke` for its administration and owner checks. Focused and mock runs invalidate earlier qualification. Only the full real-browser stage can supply release integration evidence.

### Local Rust Worker

After preparing the generated client, install the Worker tools in the sibling `edaya_backend_rust` checkout. Set `EDAYA_RUST_ROOT` to use a different checkout. The schema fingerprint must match the prepared client.

- `bun run repo test rust` runs the browser suites. Add `--suite webadmin` or another suite ID for a focused run.
- `bun run repo test rust-benchmark` measures five Staff journeys in Chromium. Set `WEB_SAMPLES` to change the default of 10 rounds. Results go to `apps/webapp/.ci-evidence/rust-browser.json`.

Use `bun repo test performance` to check the existing production Staff budgets on the Rust demo data. It uses Chromium on ports 14173 and 14174, authenticates before starting the measurements and writes cold and warm samples to `.ci-evidence/rust-performance.json`.

These commands build and launch a disposable Worker. Set `EDAYA_RUST_REUSE_BUILD=1` to reuse a matching `cargo xtask build fixtures` output. Use these commands for real-backend testing. Rust diagnostics cannot qualify a build. The release gate always builds the pinned Worker from source.

## Deployment

Both apps deploy static assets on Cloudflare Workers. Set `PUBLIC_API_URL` at build time.

| App | Production | Staging |
| --- | --- | --- |
| Webapp | `app.edayaplus.com` | `staging.app.edayaplus.com` |
| Webadmin | `admin.edayaplus.com` | `staging.admin.edayaplus.com` |

`branch_check.yml`, `pr_validation.yml` and `deploy.yml` expose reusable-stage graphs. PRs and manual `pr_validation` runs use the prepared client and mock journeys. Screenshot comparisons are optional local migration checks. They leave the build unqualified. Releases add the pinned Rust Worker suites and performance budgets. Manual deployment selects staging or production from the workflow branch (`staging` or `main`). Only manual validation allows source overrides. Other branch pushes run parallel quality and unit/tooling checks without builds or browser integration. Full qualification shares immutable frontend/backend/client inputs across quality, unit, build and integration jobs, then validates their evidence before publishing the existing release build. Pushes to `main` and `staging` qualify their exact revision without publication. Only a fresh manual dispatch with `publish` enabled and protected approval for both commits can publish. Release restoration validates the qualified source, dependencies and artifacts without rebuilding. See [CI and release procedure](tooling/repo/README.md#ci-and-release-procedure).
