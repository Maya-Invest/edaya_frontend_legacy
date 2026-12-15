# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

School staff use EDAYA to manage their school, its people and academic work. Staff manage teacher, guardian and student records here. Those users sign in through their own portals. Platform operators work in Webadmin.

## Product Purpose

Help staff find the right person or class, understand the current record and complete an authorized task in the correct school and academic year. After a change, staff need to see the result and continue where they left off.

## Operating Context

Staff move between directories, class assignments, invitations, timetables, evaluations and finance. For example, a staff member can find a student, check guardian relationships and return to the same filtered list. Preserve the active school, academic period and relevant return path throughout the task.

## Capabilities and Constraints

The [six frontend specifications](../../docs/specs/documentation-spec.md) govern this app. Follow the staff contracts for permissions, terminology, record detail, editing and URL state. Respect the distinction between school-wide and class-specific work. Use the school time zone for academic dates and preserve the recorded precision of grades and financial amounts.

## Brand Commitments

Preserve the EDAYA identity and use the supplied assets. Provide French and English copy, including validation and accessible names. Use one language per screen, keep user-entered names intact and follow the [domain glossary](../../docs/specs/design-language-spec.md).

## Evidence on Hand

See the [staff app guide](README.md), [staff routes](src/routes/), [test guide](tests/README.md) and [brand inventory](../../design-system/assets.json). Check workflow requirements against the [feature contract](../../docs/specs/feature-architecture-spec.md).

## Product Principles

- Make the active school, period and record clear before a consequential action.
- Preserve the staff member's place across inspection, edits and return navigation.
- Distinguish an empty result from a failed request or restricted access.
- Describe the consequence of a change and report the actual outcome.

## Accessibility & Inclusion

Support keyboard navigation, visible focus and focus restoration. Keep actions reachable with long French or English labels, narrow windows and 200% text. Convey status in words, preserve meaning with reduced motion and follow the contrast requirements in the design language spec.
