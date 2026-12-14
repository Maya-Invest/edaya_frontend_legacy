# EDaya Webadmin

SvelteKit platform operator application. Account OTP, required MFA, and recovery use shared `@edaya/web-auth` primitives. Admission uses `/core/platform/me`, independently of school profile resolution. Tokens and one-time integration secrets stay in memory.

The application provides Overview, Schools & Organizations, Operators, Integrations, Settings, Support, School Activities, Admin Activity and My account. Permission-aware forms use explicit request identifiers and server revisions. School creation is an email-only invitation into the existing school app onboarding. Ownership transfer and school preferences live in the school app; `/support` provides minimal current-owner support during suspension. `/billing` redirects to Overview.

**Spark enforcement is blocked:** the Spark checkout is unavailable. Spark controls are unavailable, and the API rejects changes until its request, cached-data, background-job and availability enforcement is implemented and qualified.

Settings uses `/settings` for platform administration and `/settings?tab=schools` for school defaults and limits. Each section has its own editor; the API still saves one revisioned snapshot, so `routes/settings/sections.ts` merges only that section's fields and preserves all others, including blocked Spark values. School-specific preferences remain in the school application. Admins control external notification channels system-wide. Owners choose enabled channels and one preferred channel for default messages. Queued deliveries recheck current policy. Authentication and invitation channels are independent.

## Local development

Prepare the shared client with `bun repo generate client staging --backend-root ../edaya_backend_rust`, then `bun repo generate dependencies`. `PUBLIC_API_URL` identifies the unified API origin; `API_URL` is the development proxy target. The API must trust the admin origin. Run `bun run dev:webadmin` from the frontend root (port 5174).

Run `PUBLIC_TEST_OTP_ACCESS=true bun run dev:webadmin` to enable **Enter test code** for local testing. The backend must advertise OTP capture support. The button fills the pending code without submitting; replacement, expiry, reset and backgrounding clear captured values. Normal releases use `PUBLIC_TEST_OTP_ACCESS=false` and exclude the panel and capture requests. `bun repo dev` enables the flag by default and respects an explicit `false`.

A verified identity in `PLATFORM_BOOTSTRAP_EMAILS` receives every current platform permission, including when an active operator record already exists. The backend reconciles missing permissions on platform requests; inactive operators remain blocked. Other verified accounts receive explicit grants through the app or the backend reviewed-grant CLI. Removing an email from the allowlist does not revoke its persisted grants.

### Switch APIs

In staging or development, open **API settings** on the sign-in page or under **My account**. The picker is also available if platform access is denied or cannot be verified. Choose **Staging**, **Staging (Rust)** or the configured server and select **Switch API**. Development also offers `http://localhost:9999`.

Switching reopens sign-in and clears any pending verification code. The browser remembers the preset for this admin site. Select the option marked **default** to clear the override. Reload other open tabs to use the new API. Production hides the picker and always uses `PUBLIC_API_URL`.

## UI maintenance

Make global admin styling changes in [src/lib/design.ts](src/lib/design.ts). `adminThemes` maps the shared EDaya manifest to daisyUI tokens for both palettes, type sizes and shapes. Nested themes inherit the active palette and set the tokens for a particular use, such as square navigation rows, pill-shaped filters, ordinary fields, dialogs or status feedback. `design` contains the shared daisyUI classes and layout defaults. Change these once to update every screen that uses them.

`daisy-theme.mjs` registers these themes with daisyUI at build time. `src/app.css` loads Tailwind, daisyUI, the generated font and spacing tokens and the bundled fonts. Do not add selectors, inline styles, color literals or component overrides. Use utilities only for layout, responsiveness, accessibility and `font-heading`. Use Bits UI for overlays and school selection. Chart strokes use semantic theme colors and distinct line patterns. The styling test checks the theme options, shared class names and component markup.

Theme selects EDaya or the built-in daisyUI light and dark themes (Default). Color mode independently selects System, Light or Dark. The document reads both preferences before paint. Keep the storage keys in sync with the theme controller. Existing operators retain EDaya and their saved mode.

## Verification

Root `bun run verify` checks both applications, shared packages, builds and tests. `bun run test:integration:webadmin` starts disposable Account/School databases and loopback admin/school Vite servers. It exercises real authentication, admin mutations, permission loss, invitations, onboarding, ownership and MFA recovery. Captured codes, tokens and keys stay in memory and are excluded from screenshots/logs. Artifacts are in `apps/webapp/.webadmin-run`.

The fixture requires the sibling backend checkout and Playwright. No production deployment or external email delivery is part of local qualification.

## Optional workspace reads

Build with `VITE_PLATFORM_OVERVIEW_QUERY=true` to combine analytics and attention for operators who can see both. Delivery trends use their own date range. Build with `VITE_TENANT_LABELS_QUERY=true` to include organization labels for authorized visible school rows. Organization search, selected records outside the page and invitation lists keep separate refreshes. Both switches default to off. Remove either switch and rebuild to restore the previous request sequence.

## Dependency composition and tests

The root layout calls `installAdministration()`. The provider constructs the account and platform adapters once and disposes the session and in-memory locale on teardown. Use `createLocale` with storage and document effects and `createThemeStore` inside a Svelte effect root. Destroy that root after testing to stop theme updates. Pass the relevant capability from `administration()` into each route's state factory. Define narrow ports in `src/lib/application` and wire their implementations in `src/lib/composition`. Keep platform calls free of school scope. Run `bun repo test integration --suite webadmin` from the root to exercise the application with the [local API](../../tooling/mock-api/README.md).

Run `bun run test` from this workspace for the admin units. The browser export condition selects the client version of Svelte. The preload installs the rune compiler and cleans up mounted stores. Each test operator owns its URL and navigation guard. Set the operator's navigation URL before mounting to exercise a deep link or a reload. Use `mountStore` from `tests/support/store.ts` with a fresh operator session and fake ports. The helper creates the component context required by Svelte lifecycle hooks. It tears down every store after its test. Call `dispose()` inside a test to exercise a pending operation during teardown.
