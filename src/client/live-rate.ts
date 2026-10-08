/**
 * Live throughput from official Client transient chunks. Attempt identity resets
 * estimation across retries; settled history never represents active generation.
 * Chunk timestamps drive block-aware EWMA estimates and exact usage averages.
 */

import type { ContentBlock, StreamChunk, TokenUsage, LlmAttemptId } from '@deepseek-ai/dsh-llm'
import type { SessionEventSource, SessionEventLike, SessionEventLikeEntry } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots'

/** Approximate text characters represented by one token (dsh-live-stats default). */
export const CHARS_PER_TOKEN = 4

/** Fixed framing tokens charged per content block (structure the tokenizer prices). */
export const BLOCK_OVERHEAD = 4

/**
 * Minimum inter-chunk interval for the estimated branch's instant rate.
 * Providers flush bursts (tool-call arguments, batched deltas) with dt≈0,
 * so a raw dt would report absurd rates; burst deltas are treated as spaced
 * at this floor instead. 20 ms bounds a burst to the real generation
 * envelope (measured: ≤ ~360 tok/s on real sessions) while genuine
 * high-speed streaming still reads through.
 */
export const MIN_DT_MS = 20

/** Minimum window span for the exact (provider-reported) branch's average. */
export const MIN_SPAN_MS = 250

/**
 * EWMA weight of the newest instant rate (0..1); higher = more responsive.
 * 0.6 keeps the figure snappy (≈2 chunks to a 90% step) while the instant
 * rate's dt floor still damps burst noise.
 */
export const EWMA_ALPHA = 0.6


/**
 * One priced block slot: the accumulated characters of a text-like block, the
 * separated name/argument characters of a tool call, or the final full-block
 * estimate a `block-end` chunk installs (superseding the delta accumulation).
 */
type OutputBlock =
  | { kind: 'text' | 'reasoning'; characters: number }
  | { kind: 'tool-call'; nameCharacters: number; argumentCharacters: number }
  | { kind: 'fixed'; tokens: number }

/** In-memory counters for one active attempt; never persisted. */
interface LiveRateState {
  attemptId: LlmAttemptId | null
  /** Turn/step of the stream being measured; null while idle. */
  turn: number | null
  step: number | null
  /** Event time of the first counted output chunk, ms. */
  firstOutputTime: number | null
  /** Event time of the previous counted output chunk, ms (inter-chunk dt for the instant rate). */
  prevOutputTime: number | null
  /** Last measured rate (tok/s); 0 once the stream settles (no active generation). */
  tokensPerSecond: number | null
  /** Per-block accumulation for the ACTIVE stream, indexed by chunk index. */
  blocks: Array<OutputBlock | undefined>
  /** Provider-reported usage landed; further deltas neither add tokens nor extend the span. */
  exact: boolean
}

/** The current stream is the one tracked by the fold state. */
function isTracked(state: LiveRateState, turn: number, step: number): boolean {
  return state.turn === turn && state.step === step
}

/** Provider-reported output tokens, guarded the way the stats fold guards node usage. */
function usageOutputTokens(usage: TokenUsage | undefined): number | null {
  if (usage === undefined) return null
  const value = usage.outputTokens
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

/**
 * Instant rate of one counted delta: `added` tokens over the inter-chunk
 * interval, floored at MIN_DT_MS so burst-flushed deltas (dt≈0) cannot
 * report absurd figures. The window's first chunk has no predecessor, so it
 * is treated as spaced at the floor too.
 */
function instantRateOf(addedTokens: number, prevTime: number | null, nowTime: number): number {
  const dt = prevTime === null ? MIN_DT_MS : Math.max(nowTime - prevTime, MIN_DT_MS)
  return Math.round(addedTokens * 1_000 / dt * 10) / 10
}

/** Exponential smoothing of the instant rate; a null carried rate adopts the first sample. */
function ewmaRate(carried: number | null, instant: number): number {
  if (carried === null) return instant
  return Math.round((carried * (1 - EWMA_ALPHA) + instant * EWMA_ALPHA) * 10) / 10
}

/**
 * Window average for the exact branch (provider-reported usage): faithful
 * there because both tokens and span are real, with a span floor so a
 * burst-then-settle stream still lands on a sane figure.
 */
function spanRateOf(outputTokens: number, firstTime: number, nowTime: number): number {
  const span = Math.max(nowTime - firstTime, MIN_SPAN_MS)
  return Math.round(outputTokens * 1_000 / span * 10) / 10
}

/** The idle state every settle lands on (window dropped, rate reported as 0). */
function settled(): LiveRateState {
  return {
    attemptId: null,
    turn: null,
    step: null,
    firstOutputTime: null,
    prevOutputTime: null,
    tokensPerSecond: 0,
    blocks: [],
    exact: false,
  }
}

/**
 * Price one assembled block the way the estimator prices streamed deltas:
 * text-like blocks and tool calls by accumulated characters plus framing,
 * tool-result content recursively (depth-capped), everything else from its
 * bounded JSON snapshot. This is what a `block-end` chunk installs — the
 * final figure supersedes the delta accumulation, so fragmented streams and
 * provider-merged blocks cannot drift the estimate.
 */
const MAX_UNKNOWN_BLOCK_CHARS = 4096

function estimateTextBlockTokens(characters: number): number {
  return Math.ceil(characters / CHARS_PER_TOKEN) + BLOCK_OVERHEAD
}

function estimateToolCallBlockTokens(nameCharacters: number, argumentCharacters: number): number {
  return Math.ceil(nameCharacters / CHARS_PER_TOKEN)
    + Math.ceil(argumentCharacters / CHARS_PER_TOKEN)
    + BLOCK_OVERHEAD
}

function estimateUnknownBlockTokens(block: ContentBlock): number {
  const serialized = JSON.stringify(block)
  const length = serialized.length > MAX_UNKNOWN_BLOCK_CHARS
    ? MAX_UNKNOWN_BLOCK_CHARS
    : serialized.length
  return BLOCK_OVERHEAD + Math.ceil(length / CHARS_PER_TOKEN)
}

function estimateContentTokens(blocks: readonly ContentBlock[]): number {
  let tokens = 0
  for (const block of blocks) {
    switch (block.type) {
      case 'text':
      case 'reasoning':
        tokens += estimateTextBlockTokens(block.text.length)
        break
      case 'tool-call':
        tokens += estimateToolCallBlockTokens(block.name.length, block.arguments.length)
        break
      default:
        tokens += estimateUnknownBlockTokens(block)
    }
  }
  return tokens
}

/** Per-block estimate of one priced slot (what `write` diffs against). */
function blockEstimate(block: OutputBlock): number {
  switch (block.kind) {
    case 'text':
    case 'reasoning':
      return estimateTextBlockTokens(block.characters)
    case 'tool-call':
      return estimateToolCallBlockTokens(block.nameCharacters, block.argumentCharacters)
    case 'fixed':
      return block.tokens
  }
}

/**
 * Incremental output pricing: apply one stream chunk to the block book and
 * return the MARGINAL token estimate it added. The first delta of a block
 * charges its framing overhead; later deltas charge only the character
 * growth crossing a `charsPerToken` boundary, so a fragmented delta stream
 * cannot inflate the figure. A `block-end` chunk replaces its slot with the
 * full-block estimate (the marginal can be negative when it corrects an
 * earlier over-estimate). Non-output chunks and empty deltas are no-ops and
 * return null — the fold then leaves the state untouched.
 */
function applyOutputChunk(
  book: { blocks: Array<OutputBlock | undefined> },
  chunk: StreamChunk,
): number | null {
  const write = (index: number, build: (previous: OutputBlock | undefined) => OutputBlock): number => {
    const previous = book.blocks[index] ?? undefined
    const next = build(previous)
    const before = previous === undefined ? 0 : blockEstimate(previous)
    const after = blockEstimate(next)
    book.blocks[index] = next
    return after - before
  }
  switch (chunk.type) {
    case 'text-delta':
      if (chunk.text === '') return null
      return write(chunk.index, previous => ({
        kind: 'text',
        characters: (previous?.kind === 'text' ? previous.characters : 0) + chunk.text.length,
      }))
    case 'reasoning-delta':
      if (chunk.text === '') return null
      return write(chunk.index, previous => ({
        kind: 'reasoning',
        characters: (previous?.kind === 'reasoning' ? previous.characters : 0) + chunk.text.length,
      }))
    case 'tool-call-delta':
      if (chunk.name === undefined && chunk.argumentsDelta === '') return null
      return write(chunk.index, previous => ({
        kind: 'tool-call',
        nameCharacters: chunk.name?.length ?? (previous?.kind === 'tool-call' ? previous.nameCharacters : 0),
        argumentCharacters: (previous?.kind === 'tool-call' ? previous.argumentCharacters : 0)
          + chunk.argumentsDelta.length,
      }))
    case 'block-end':
      return write(chunk.index, () => ({ kind: 'fixed', tokens: estimateContentTokens([chunk.block]) }))
    default:
      return null
  }
}

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SessionStandardProps {
    /** Current attempt throughput; zero when no attempt is streaming. */
    useStatusBarLiveRate: SnapshotSelectorHook<number>
  }
}

function applyEvent(state: LiveRateState, event: SessionEventLike): LiveRateState {
  switch (event.type) {
    case 'assistant/live-chunk': {
      const { attemptId, turn, step, chunk } = event.data
      const fresh = state.attemptId !== attemptId
      if (fresh) state = { ...settled(), attemptId, tokensPerSecond: null }
      if (chunk.type === 'usage') {
        const reported = usageOutputTokens(chunk.usage)
        if (reported === null) return state
        // Exact buckets supersede the estimate; the rate is the faithful
        // window average (provider tokens over real elapsed time), floored
        // by MIN_SPAN_MS against burst-then-settle streams.
        const first = fresh || state.firstOutputTime === null ? event.time : state.firstOutputTime
        return {
          ...state,
          turn,
          step,
          firstOutputTime: first,
          prevOutputTime: event.time,
          exact: true,
          blocks: [],
          tokensPerSecond: spanRateOf(reported, first, event.time),
        }
      }
      // Once the provider reported exact usage for the CURRENT window,
      // further deltas neither add tokens nor extend the span — the exact
      // rate must not be diluted. A retry reset zeroes the window, so
      // exactness starts over with the next attempt.
      if (!fresh && state.exact) return state
      const book = {
        blocks: [...state.blocks],
      }
      const added = applyOutputChunk(book, chunk)
      if (added === null) return state
      // The window starts at the first counted chunk of the current
      // attempt; a retry reset clears firstOutputTime, so the next chunk
      // re-anchors.
      const firstOutputTime = state.firstOutputTime === null ? event.time : state.firstOutputTime
      if (added <= 0) {
        // A block-end reprice corrected the total without adding tokens:
        // keep the rate and the measurement clock exactly where they are.
        return {
          ...state,
          turn,
          step,
          blocks: book.blocks,
          firstOutputTime,
        }
      }
      return {
        ...state,
        turn,
        step,
        blocks: book.blocks,
        firstOutputTime,
        prevOutputTime: event.time,
        tokensPerSecond: ewmaRate(
          state.tokensPerSecond,
          instantRateOf(added, fresh ? null : state.prevOutputTime, event.time),
        ),
      }
    }
    case 'assistant/message':
    case 'assistant/attempt':
      return isTracked(state, event.data.turn, event.data.step) ? settled() : state
    case 'step/end': {
      // A step closed without a message (cancelled) settles the same way.
      if (!isTracked(state, event.data.turn, event.data.step)) return state
      return settled()
    }
    case 'turn/end':
      return state.turn === null ? state : settled()
    default:
      return state
  }
}

/**
 * Project official transient chunks into a per-Session observable rate.
 * @param feed - the retained Session's authoritative event window.
 * @returns a lazy source whose subscribers are owned by the official feed.
 */
export function createLiveRateSource(feed: SessionEventSource) {
  let revision = -1
  let state = settled()
  const fold = (entries: readonly SessionEventLikeEntry[]): void => {
    for (const entry of entries) state = applyEvent(state, entry.event)
  }
  return {
    subscribe: (listener: () => void) => feed.subscribe(listener),
    getSnapshot: (): number => {
      const window = feed.getSnapshot()
      if (window.revision === revision) return state.tokensPerSecond ?? 0
      if (window.revision !== revision + 1 || window.change.kind === 'replace') {
        state = settled()
        // Settled history carries embedded streams, not active generation.
        fold(window.entries.filter(entry => entry.type === 'transient'))
      } else if (window.change.kind === 'append') {
        fold(window.change.entries)
      } else if (window.change.kind === 'settle-assistant' && window.change.attemptId === state.attemptId) {
        state = settled()
      }
      revision = window.revision
      return state.tokensPerSecond ?? 0
    },
  }
}
