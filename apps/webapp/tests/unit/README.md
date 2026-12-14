# Store and controller tests

Use explicit dependencies, one state instance per test and a teardown for subscriptions and pending work. See [shared testing utilities](../../../../packages/web-testing/README.md) for fake ports, deferred responses and rune compilation. Check mutation identity, rejection of stale reads, dirty-state guards and authoritative server outcomes through public methods and state.

`bun scripts/unit-tests.ts` from the app directory discovers test and spec files recursively under `tests`, excluding `tests/integration`. One Bun process shares a single rune compiler and the SvelteKit virtual modules provided by the framework preload. Inject application dependencies into the subject under test. Keep mutable fakes local to each test and restore framework spies on teardown. Shared helper tests live under `tests/lib` and route-specific tests can live under `tests/routes`.

Create a fresh `ShellContext`, `ToastStore`, `PageQueryStatus`, query cache and preference store for each test that needs them. Inject storage and scheduling effects. Exercise dismissal and late callbacks after disposal. `AcademicContext.dispose()` detaches the language subscription and drops the active scope while preserving saved selections. Call `connect()` to test a remount. The root layout owns teardown of shared browser instances.

Use [browser journeys](../../../../tooling/integration-tests/README.md) for focus, keyboard, hydration, layout and event bindings. `bun repo test unit` at the repository root runs all workspace tests without reusing Turbo test results.

[Frontend ownership](../fixtures/frontend-owners.json) associates a legacy scenario ID with a file and exact Bun test title. Update the assignment when renaming a test. The runner checks a fresh JUnit report and rejects a missing, duplicate, skipped or assertion-free owner. A test can cover multiple IDs when it asserts each behavior separately.
