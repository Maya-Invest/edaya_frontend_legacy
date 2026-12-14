# Local API for browser journeys

The [Playwright workspace](../integration-tests/README.md) starts this Bun server on IPv4 loopback. `startMockApi()` returns an origin, a registration function and a close function. Register the two origins belonging to a test against one fresh `createScenario(seed)`. Release both registrations on teardown. Unknown origins receive 403. The app receives only `PUBLIC_API_URL`.

Add synthetic fixtures and the smallest observable response for the workflow. Preserve fields across the reads following a write. Keep outcomes such as a refused permission or a revision conflict explicit. The server validates declared JSON exchanges using the prepared OpenAPI document, with the existing local OTP capture operations excluded. Unhandled operations and schema mismatches fail the owning journey at teardown. A fault keyed by HTTP method and pathname applies once, before invoking the handler. Keep control operations on the runner's private listener.

Use `bun test tests` here for scenario and schema tests. Run the corresponding browser project to check generated requests, routing and state transitions together. Never forward requests, read real credentials or import a backend implementation.
