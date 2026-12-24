/** Checks external event, preference and persistence interfaces without reimplementing their folds. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { UsageLedger } from '../lib/usage-ledger.js'
import { sessionModelProjectionDefinition } from '../lib/model-projection.js'
import { apply as applyStatusBar } from '../lib/index.js'

const finished = {
  type: 'assistant/message', seq: 4, time: Date.now(),
  data: { turn: 1, step: 1, message: { role: 'assistant', source: { kind: 'model', provider: 'fixture', model: 'fixture-model' }, content: [{ type: 'text', text: 'DO NOT PERSIST' }] }, usage: { inputTokens: 20, cacheReadTokens: 10, cacheWriteTokens: 2, outputTokens: 8 } },
}

test('status-bar API enforces native connection request admission', async () => {
  let routeHandler = null
  const dir = mkdtempSync(join(tmpdir(), 'status-bar-auth-'))
  const prevHome = process.env.DSH_HOME
  process.env.DSH_HOME = dir
  try {
    applyStatusBar({
      sessionProjections: { register: () => ({}) },
      on: () => {},
      effect: (fn) => fn(),
      webServer: {
        register: (route) => { routeHandler = route.handler; return () => {} },
      },
      connection: {
        requestRejection: (req) => (req.headers?.authorization ? undefined : 401),
      },
    })
    assert.equal(typeof routeHandler, 'function')
    let statusCode = 0
    let body = ''
    await routeHandler(
      { url: '/status-bar/api/usage?period=day', headers: {} },
      { writeHead: (s) => { statusCode = s }, end: (t) => { body = String(t) } },
    )
    assert.equal(statusCode, 401)
    assert.match(body, /unauthorized/)

    statusCode = 0
    body = ''
    await routeHandler(
      { url: '/status-bar/api/usage?period=day', headers: { authorization: 'Bearer ok' } },
      { writeHead: (s) => { statusCode = s }, end: (t) => { body = String(t) } },
    )
    assert.equal(statusCode, 200)
  } finally {
    if (prevHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevHome
    rmSync(dir, { recursive: true, force: true })
  }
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

test('selected segments and wrapping persist across preference reload', async () => {
  const stored = JSON.stringify({ enabled: true, wrap: true, segments: ['status', 'model'], cost: { currency: 'CNY', models: {} } })
  globalThis.window = { localStorage: { getItem: () => stored } }
  const { getConfig } = await import('../src/client/config.ts')
  assert.deepEqual(getConfig().segments, ['status', 'model'])
  assert.equal(getConfig().wrap, true)
  assert.deepEqual(getConfig().cost.models, {})
})

test('rolling cleanup evicts only fully expired buckets while retaining pre-existing in-window and boundary-hour buckets', t => {
  const directory = mkdtempSync(join(tmpdir(), 'status-bar-cleanup-'))
  const hourMs = 3_600_000
  const fixedNow = new Date(2026, 11, 24, 12, 30, 0, 0).getTime()
  const cutoff = fixedNow - 120 * 24 * hourMs // 12:30 exactly 120 days ago
  t.mock.method(Date, 'now', () => fixedNow)
  try {
    const ledger = new UsageLedger(directory)
    const emit = (time, output, seq) => ledger.record({
      type: 'assistant/message',
      seq,
      time,
      data: {
        turn: 1,
        step: 1,
        message: { role: 'assistant', source: { kind: 'model', provider: 'fixture', model: 'cleanup-model' }, content: [] },
        usage: { inputTokens: 1, outputTokens: output },
      },
    })

    // Seed exactly 24 * 130 distinct hours BEFORE cleanup triggers.
    // The boundary hour (cutoff's hour, 12:00..12:59) gets a record at 12:45 (still within retention).
    const boundaryRecordTime = cutoff + 15 * 60_000
    for (let i = 0; i < 24 * 130; i += 1) {
      const time = i === 120 * 24 ? boundaryRecordTime : fixedNow - i * hourMs
      const output = i === 120 * 24 ? 7 : 1
      emit(time, output, i)
    }
    // Now add one older bucket to cross 24 * 130 and trigger rolling cleanup as the LAST write.
    emit(fixedNow - 135 * 24 * hourMs, 1, 999_999)

    // Pre-existing recent buckets written BEFORE cleanup must survive.
    const dayAgoTotal = ledger.query('day', 0, fixedNow - 24 * hourMs).buckets
      .flatMap(bucket => Object.values(bucket.usage))
      .reduce((sum, usage) => sum + usage.output, 0)
    assert.equal(dayAgoTotal, 24)

    // The boundary hour containing cutoff (12:00, with record at 12:45) must survive.
    const boundaryDay = ledger.query('day', 0, cutoff).buckets
    assert.equal(boundaryDay[12]?.usage['cleanup-model']?.output ?? 0, 7)
    // The immediately preceding hour (11:00, ends at 12:00 <= 12:30 cutoff) must be evicted.
    assert.equal(boundaryDay[11]?.usage['cleanup-model']?.output ?? 0, 0)

    // Older bucket that triggered cleanup must also be evicted.
    const expiredTotal = ledger.query('day', 0, fixedNow - 135 * 24 * hourMs).buckets
      .flatMap(bucket => Object.values(bucket.usage))
      .reduce((sum, usage) => sum + usage.output, 0)
    assert.equal(expiredTotal, 0)

    // rewriteFile() must apply the same bucket-end boundary during load compaction.
    const compactDir = mkdtempSync(join(tmpdir(), 'status-bar-compact-'))
    try {
      const lines = [
        JSON.stringify({ t: cutoff - 60 * 60_000, model: 'stale', input: 1, cacheRead: 0, cacheWrite: 0, output: 1 }),
        JSON.stringify({ t: cutoff - 2 * 60 * 60_000, model: 'stale', input: 1, cacheRead: 0, cacheWrite: 0, output: 1 }),
        JSON.stringify({ t: boundaryRecordTime, model: 'boundary', input: 1, cacheRead: 0, cacheWrite: 0, output: 5 }),
      ]
      writeFileSync(join(compactDir, 'usage.jsonl'), lines.join('\n') + '\n', 'utf8')
      const reloaded = new UsageLedger(compactDir)
      const reloadedDay = reloaded.query('day', 0, cutoff).buckets
      assert.equal(reloadedDay[12]?.usage['boundary']?.output ?? 0, 5)
      const compactedText = readFileSync(join(compactDir, 'usage.jsonl'), 'utf8')
      assert.match(compactedText, /"model":"boundary"/)
      assert.doesNotMatch(compactedText, /"model":"stale"/)
    } finally { rmSync(compactDir, { recursive: true, force: true }) }
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

test('ledger reports malformed lines and filesystem failures via console.warn without throwing', () => {
  const directory = mkdtempSync(join(tmpdir(), 'status-bar-warn-'))
  const originalWarn = console.warn
  const warnings = []
  console.warn = (...args) => warnings.push(args.map(String).join(' '))
  try {
    writeFileSync(join(directory, 'usage.jsonl'), '{not json\n' + JSON.stringify({
      t: Date.now(), model: 'ok-model', input: 1, cacheRead: 0, cacheWrite: 0, output: 2,
    }) + '\n', 'utf8')
    const ledger = new UsageLedger(directory)
    assert.equal(ledger.query('day', 0).buckets.flatMap(bucket => Object.values(bucket.usage)).reduce((sum, u) => sum + u.output, 0), 2)
    assert.ok(warnings.some(msg => msg.includes('malformed')), `expected malformed warning, got: ${JSON.stringify(warnings)}`)

    // Replacing usage.jsonl with a directory triggers EISDIR on both load and append.
    warnings.length = 0
    rmSync(join(directory, 'usage.jsonl'))
    mkdirSync(join(directory, 'usage.jsonl'))
    const failingLedger = new UsageLedger(directory)
    assert.ok(warnings.some(msg => msg.includes('load failed')), `expected load failed warning, got: ${JSON.stringify(warnings)}`)
    warnings.length = 0
    failingLedger.record(finished)
    assert.ok(warnings.some(msg => msg.includes('append failed')), `expected append failed warning, got: ${JSON.stringify(warnings)}`)
  } finally {
    console.warn = originalWarn
    rmSync(directory, { recursive: true, force: true })
  }
})
