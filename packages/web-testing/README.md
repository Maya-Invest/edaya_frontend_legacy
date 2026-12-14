# Frontend test utilities

Only test modules may depend on this workspace. Construct a new fake and a fresh state instance per case. Use `fakePort<T>({ ... })` to supply the operations a scenario needs. Accessing an omitted member fails the test. Place a deferred promise in a fake to control the order of competing responses. Check public values, emitted effects and recorded requests, then dispose the state.

`fixture` clones each result. `testClock` owns its own timestamp and identifier sequence. `browserEffects` records navigation and feedback. `recordingTransport` consumes a finite sequence of results or errors and preserves request method, path, body and signal.

For rune-based state, call `installRunes()` from `@edaya/web-testing/runes` in the Bun test preload before importing state modules. The TypeScript pass preserves standalone rune reads so Svelte can track them as dependencies. Plain service tests import their implementation directly. Run `bun test src` here to check the helpers.
