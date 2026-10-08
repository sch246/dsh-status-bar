/** Checks external event, preference and persistence interfaces without reimplementing their folds. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createLiveRateSource } from '../src/client/live-rate.ts'
import { UsageLedger } from '../lib/usage-ledger.js'
import { sessionModelProjectionDefinition } from '../lib/model-projection.js'

const finished = {
  type: 'assistant/message', seq: 4, time: Date.now(),
  data: { turn: 1, step: 1, message: { role: 'assistant', source: { kind: 'model', provider: 'fixture', model: 'fixture-model' }, content: [{ type: 'text', text: 'DO NOT PERSIST' }] }, usage: { inputTokens: 20, cacheReadTokens: 10, cacheWriteTokens: 2, outputTokens: 8 } },
}

test('native transient stream provides live rate and settlement clears it', () => {
  let snapshot = { revision: 0, entries: [], change: { kind: 'replace' } }
  const source = createLiveRateSource({ subscribe: () => () => {}, getSnapshot: () => snapshot })
  assert.equal(source.getSnapshot(), 0)
  const entry = { type: 'transient', event: { type: 'assistant/live-chunk', time: 100, data: { attemptId: 'native-attempt', turn: 1, step: 1, chunk: { type: 'text-delta', index: 0, text: 'stream' } } } }
  snapshot = { revision: 1, entries: [entry], change: { kind: 'append', entries: [entry] } }
  assert(source.getSnapshot() > 0)
  snapshot = { revision: 2, entries: [], change: { kind: 'settle-assistant', attemptId: 'native-attempt' } }
  assert.equal(source.getSnapshot(), 0)
  snapshot = { revision: 4, entries: [{ type: 'durable', event: finished }], change: { kind: 'replace' } }
  assert.equal(source.getSnapshot(), 0)
})

test('final usage persists only token metadata and reloads from the same path', () => {
  const directory = mkdtempSync(join(tmpdir(), 'status-bar-ledger-'))
  try {
    const ledger = new UsageLedger(directory)
    ledger.record({ type: 'assistant/live-chunk', data: { chunk: { type: 'text-delta', text: 'private' } } })
    ledger.record(finished)
    const record = JSON.parse(readFileSync(join(directory, 'usage.jsonl'), 'utf8'))
    assert.deepEqual(Object.keys(record).sort(), ['cacheRead', 'cacheWrite', 'input', 'model', 'output', 't'])
    assert.equal(record.model, 'fixture-model')
    assert.equal(new UsageLedger(directory).query('day', 0).buckets.flatMap(bucket => Object.values(bucket.usage)).reduce((sum, usage) => sum + usage.output, 0), 8)
    const projected = sessionModelProjectionDefinition.apply(sessionModelProjectionDefinition.init(), finished)
    assert.equal(projected.model, record.model)
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

test('empty segment selection and wrapping persist across preference reload', async () => {
  const stored = JSON.stringify({ enabled: true, wrap: true, segments: [], cost: { currency: 'CNY', models: {} } })
  globalThis.window = { localStorage: { getItem: () => stored } }
  const { getConfig } = await import('../src/client/config.ts')
  assert.deepEqual(getConfig().segments, [])
  assert.equal(getConfig().wrap, true)
  assert.deepEqual(getConfig().cost.models, {})
})
