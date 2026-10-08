# Configurable Web status bar intent

Status: reconstructed draft selected for alpha.2 migration with no accepted realization. Its detailed behavior projection remains subject to user correction after real-machine observation.

## Intent

Keep a near-native, configurable status bar in the selected DeepSeek Harness Web profile so session activity, model and token telemetry remain visible at the conversation composer without using a separate monitor.

## Desired effects

- Show the status bar by default without requiring setup for its core telemetry.
- Offer 17 information segments that the user can independently enable, disable and reorder.
- Keep the status bar usable on narrow screens by wrapping its segments within the composer width.
- Update live generation throughput during streaming and present derived model, usage, context and cost information when the required session data is available.
- Provide a dedicated settings page and quick in-composer settings for display choices, ordering, reset and the user-maintained model price book.
- Release the status-bar contribution on unload or uninstall so the official stats line returns without permanent mutation.

## Observable acceptance

- `STATUS-BAR-001`: In the selected Web profile, loading the contribution with fresh browser settings shows a usable status bar with its default telemetry and requires no price configuration unless cost is requested.
- `STATUS-BAR-002`: All 17 segments can be switched independently and reordered; the settings page and quick controls reflect the same saved display configuration.
- `STATUS-BAR-003`: A narrow composer keeps enabled segments inside its width by wrapping, and a streaming model response visibly updates current throughput while model, usage and context information follows the active session.
- `STATUS-BAR-004`: Cost appears only from token usage and a user-maintained price book, is clearly an estimate, and is not presented as provider billing or an invoice.
- `STATUS-BAR-005`: Runtime inspection observes no external outbound request and no credential access. The only durable telemetry history is token-usage metadata; persisted data contains no prompt, response, other conversation content or file content.
- `STATUS-BAR-006`: Unloading or uninstalling the contribution removes its controls and status bar, restores the official stats line, and does not require reverting a Harness source edit.

## Resources

The third-party repository at commit `128a7f3d1256a003989d5bafc8422829424be662` is the investigated alpha.2 realization source. Its projection keys, local route, consumed event fields, storage representation, slot identifiers and cache versions are implementation evidence, not stable intent.

The selected Web profile, Harness runtime, session telemetry, browser preference storage and user-maintained model price book are target resources. Their lifecycle remains owned by their respective runtime or user; this package does not make third-party source authoritative over local preferences.

## Constraints and permissions

- Do not make external outbound requests or read, store or transmit credentials.
- Do not persist prompts, responses, other conversation content or file content. A local token-usage ledger may retain timestamps, model identifiers and token-count buckets needed for usage history.
- Treat browser display settings and price-book entries as local user preferences. Never infer prices from a provider account or represent estimated cost as billing truth.
- Keep takeover and cleanup lifecycle-owned so unrelated stats, settings and profile contributions survive disable and uninstall.
- Installation, restart, profile mutation, publication and changes to the third-party remote require separate user authority. This migration authorizes only the local intent-package commit.

## Non-goals

This package does not request an external telemetry service, credential manager, provider billing client, conversation archive, replacement for Harness session persistence, or a permanent fork of the official stats implementation.

## Implementation hints

A realization may derive the displayed values from Harness session projections and own a same-surface status contribution for its exact plugin lifecycle. These techniques are optional; any implementation that satisfies observable acceptance may use different internal names and structures.

## Current reality and open tensions

The installed-profile retention decision selects this contribution for alpha.2 recomposition, but its detailed initial state was reconstructed from the current realization rather than confirmed item by item. The investigated source commit has not received a live-machine acceptance pass in this migration. State remains draft, and there is no active or candidate lock. Structural validation does not resolve runtime compatibility, lifecycle restoration or user-visible acceptance; user feedback after deployment may refine this state.

## Current migration route

The authorized 2026-10-08 upgrade candidate targets Harness `0.2.1-alpha.1`. Build, install, inspection and removal commands are maintained in [README.md](../../README.md); the installer requires explicit absolute `DSH_CHECKOUT` and `DSH_HOME` and an explicit profile. This candidate uses official transient Session events for live throughput, native input state for queues, native job rosters, and lifecycle registrations for both official composer statistic entries. It owns no Host patch.

Browser preferences remain at `dsh.statusBar.v1`; token history remains at `<DSH_HOME>/dsh-status-bar/usage.jsonl`, with the same token-only record fields as the retained 0.1.6 implementation. No physical data migration is needed when Home stays unchanged. A changed Home requires an explicit copy of this one ledger after the old writer stops. Build and installation evidence do not constitute browser acceptance or an accepted realization lock.
