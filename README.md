# Configurable Web status bar

[中文](README.zh.md)

This Bundle enhances the native DeepSeek Harness composer with 17 independently selectable and reorderable telemetry segments. It supports exactly Harness `0.2.1-alpha.1` and Cordis `4.0.5-alpha.1`. The plugin owns no Harness source patch or reversal receipt.

The default bar shows available status, model, counts, durations, speeds, cache hit, tokens, context, live throughput, session time, jobs, queue and errors. Title, workspace, agent preset and estimated cost are optional. Missing telemetry stays hidden. Wrapping is enabled by default and bounds each segment to the composer width.

## Installation and removal

Build in an isolated checkout, then use the built Harness CLI against an explicit Home and profile. The setup command checks exact native peer versions before installation. All mutation uses the official `dsh plugin` transaction; inspection checks the manifest, lock importer, installed package and Bundle membership. Removal rejects residual resolvable or dangling package links.

```sh
pnpm install --frozen-lockfile
DSH_CHECKOUT=/absolute/harness pnpm run build
export DSH_CHECKOUT=/absolute/harness
export DSH_HOME=/absolute/private-home
export DSH_PROFILE=web
pnpm run setup -- --install
pnpm run inspect
pnpm run remove -- --remove
```

`setup` and `remove` without their explicit mutation flags only inspect. Prepare the selected profile with the target Harness before setup. Restart an authorized instance after Bundle membership changes. No command in this package restarts the managed service.

At runtime the bar shadows the native `activity` dock entry and suppresses the native `usage` entry through lifecycle registrations. Unloading releases both registrations and restores the official statistics. The master switch hides the custom bar; the Host usage ledger still runs while its Bundle is loaded.

## Preferences and telemetry

The dedicated Status Bar settings page and composer gear share `localStorage["dsh.statusBar.v1"]`. Preferences include the master switch, wrapping, ordered segment list, currency and per-model price book. An empty segment list stays empty after reload. Reset restores the 13 default segments and an empty price book. Prices are local user preferences, never provider billing. Cost appears only when provider-reported usage and configured prices permit an estimate; `≈` marks the amount.

| Segment | Native source |
|---|---|
| Status | Session lifecycle, partial response and running calls |
| Model | Latest model-authored Assistant source projection |
| Title | Session display title |
| Workspace | Session working directory basename |
| Agent preset | Session preset projection |
| Turns and steps | Whole-session statistics projection |
| Model and tool time | Whole-session statistics projection |
| TTFT and decode | Whole-session statistics projection |
| Cache hit | Token accounting projection |
| Tokens | Disjoint billed input buckets and output |
| Context | Context-pressure projection and window limit |
| Throughput | Official transient Assistant chunks, reset by attempt identity and zero after settlement |
| Session time | Recorded turn timings; clock ticks while running |
| Cost estimate | Per-model usage projection and local prices |
| Jobs | Native Session jobs mirror |
| Queue | Native Composer input queue |
| Errors | Visible retry, failure and token-limit nodes |

The usage dialog includes token totals, recent step history and a local usage chart. All chart requests stay on the Harness origin at `/status-bar/api/usage`. The native Connection service applies its Host/Origin fence and browser authentication before any chart data is returned, including the Host/Origin fence when authentication is disabled. The plugin makes no external outbound request and reads no credentials.

Host history stays at `<DSH_HOME>/dsh-status-bar/usage.jsonl` (default `~/.dsh/dsh-status-bar/usage.jsonl`). Its only fields are timestamp, model identifier and input/cache-read/cache-write/output token counts. It stores no prompt, response or file content. The path and record format match the retained 0.1.6 deployment; keeping the same Home preserves history without a physical migration. If deployment changes Home, explicitly copy this one ledger to the corresponding path after stopping the old writer. Do not copy Session conversation data for telemetry. Uninstall leaves the ledger and browser preferences intact.

## Development

`DSH_CHECKOUT` must select an absolute native source checkout. `pnpm run build` checks Host and Client imports against its source aliases, emits package declarations and Host modules, and builds the actual ModuleLoader browser artifact `lib/client.js`. Vendored packages retain their own compiler settings. The build only writes this plugin checkout and its local dependency links; it does not add junctions inside Harness.

```sh
DSH_CHECKOUT=/absolute/harness pnpm run typecheck
DSH_CHECKOUT=/absolute/harness pnpm run verify
```

Committed `lib/` artifacts make local and Git installs executable without an install-time build. `verify` rebuilds and rejects committed artifact drift. Runtime acceptance still requires a private Web instance and browser interaction; artifact equality alone does not establish it.
