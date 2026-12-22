# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

EDAYA platform operators use Webadmin to oversee platform operations and support schools. Platform access depends on the operator's account and grants. School staff manage their own school in the separate staff app.

## Product Purpose

Give operators enough information to investigate an issue, identify the affected school or account and carry out an authorized platform change. Operators need to know which records or schools a change affects and whether it succeeded.

## Operating Context

Operators review accounts, inspect notification history and manage platform settings and school defaults. A delivery investigation can start with a school filter and end with masked recipient details. Changes to school defaults can affect multiple schools, while individual school preferences belong in the staff app.

## Capabilities and Constraints

Follow the platform provisions of the [six frontend specifications](../../docs/specs/documentation-spec.md). Platform and school permissions are independent. Respect account verification, required MFA, read and edit grants, audit reasons and server revisions. Preserve unrelated settings when editing a section. Keep credentials and one-time secrets out of examples, logs and screenshots.

## Brand Commitments

Preserve EDAYA's supplied identity and the operator's theme and language preferences. Use direct, specific French and English wording for actions, accessible names, validation and results. Follow the [platform design and language rules](../../docs/specs/design-language-spec.md).

## Evidence on Hand

See the [operator app guide](README.md), [operator routes](src/routes/), [platform administration boundary](../../docs/specs/feature-architecture-spec.md) and [brand inventory](../../design-system/assets.json). Verify available actions against the applicable permissions and API capabilities.

## Product Principles

- Identify the affected account, school or platform scope before accepting a change.
- Show only the information an operator needs and has permission to inspect.
- Keep restricted access, unavailable features, empty results and failures distinct.
- Explain the consequences of changes and confirm the server's response.

## Accessibility & Inclusion

Provide keyboard access, visible focus and predictable focus restoration. Keep actions reachable at 200% text and on narrow screens in either language. Preserve contrast across supported themes and communicate status independently of color or motion.
