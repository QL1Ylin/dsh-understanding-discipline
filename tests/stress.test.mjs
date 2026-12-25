import test from 'node:test'
import assert from 'node:assert/strict'
import { makeHarness, deferred, confirmAnswer, extraAnswer, confirmArgs, extraArgs } from './harness.mjs'

const CONFIRM = '确认，按这个理解做'
const REVISE = '不对，我要补充或修改'

test('fuzz: malformed confirm arguments never throw, never ask, and keep the fail-closed gate', async () => {
  const h = makeHarness()
  const wild = [undefined, null, '', '   ', 0, 1, false, true, [], {}, Symbol('s'), () => {}, Object.create(null)]
  let count = 0
  for (const value of wild) {
    const args = { ...confirmArgs }
    const key = ['doing', 'deliverable', 'stopping', 'not_doing_or_uncertain'][count % 4]
    args[key] = value
    const r = await h.tools.get('discipline_confirm').execute(args, h.exec('discipline_confirm'))
    assert.equal(r.status, 'bad_arguments', 'iteration ' + count + ' for ' + key)
    assert.equal(typeof r.message, 'string')
    count++
    const bad = await h.tools.get('discipline_confirm').execute(value, h.exec('discipline_confirm'))
    assert.equal(bad.status, 'bad_arguments')
    count++
  }
  assert.equal(h.asks.length, 0)
  assert.equal(typeof h.guard('pwsh'), 'string')
})

test('fuzz: malformed confirm answer shapes never crash and never become consent', async () => {
  const shapes = [
    undefined,
    null,
    0,
    '',
    'string',
    [],
    {},
    { answers: null },
    { answers: {} },
    { answers: [null] },
    { answers: [{}] },
    { answers: [{ id: 'understanding-confirm', selected: [] }] },
    { answers: [{ id: 'understanding-confirm', selected: 'yes' }] },
    { answers: [{ id: 'understanding-confirm', selected: [null, 42, {}] }] },
    { answers: [{ id: 'understanding-confirm', selected: ['yes', '确认'] }] },
    { answers: [{ id: 'wrong', selected: [CONFIRM] }] },
    { answers: [{ id: 'understanding-confirm', selected: [CONFIRM], custom: '有意见' }] },
    { answers: [{ id: 'understanding-confirm', selected: [REVISE] }] },
  ]
  for (const answer of shapes) {
    const h = makeHarness()
    h.nextAsk = deferred()
    const p = h.tools.get('discipline_confirm').execute(confirmArgs, h.exec('discipline_confirm'))
    h.nextAsk.resolve(answer)
    const r = await p
    assert.notEqual(r.status, 'confirmed')
    assert.equal(typeof r.message, 'string')
    assert.equal(typeof r.userReply, 'string')
    assert.equal(typeof h.guard('pwsh'), 'string')
  }
})

test('fuzz: strange or empty permission values never count as full access', () => {
  const values = [undefined, null, '', 0, false, 'custom', 'workspace-write', 'read-only', 'auto',
    'danger-full-access ', ' danger-full-access', 'DANGER-FULL-ACCESS', 'danger-full-access\n']
  for (const value of values) {
    const h = makeHarness()
    h.preset = value
    assert.match(h.text(), /status="confirmed"/, 'normal policy text must remain for ' + JSON.stringify(value))
    assert.equal(h.guard('pwsh'), undefined)
  }
})

test('stress: randomized confirm outcomes never leave the session blocked after turn-stopping', async () => {
  let seed = 0x1234abcd
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 0x100000000 }
  for (let i = 0; i < 60; i++) {
    const h = makeHarness()
    const isFull = rnd() < 0.15
    if (isFull) h.preset = 'danger-full-access'
    if (!isFull) {
      h.nextAsk = deferred()
      const p = h.tools.get('discipline_confirm').execute(confirmArgs, h.exec('discipline_confirm'))
      const roll = rnd()
      if (roll < 0.25) h.nextAsk.resolve(confirmAnswer([CONFIRM]))
      else if (roll < 0.5) h.nextAsk.resolve(confirmAnswer([REVISE], '补充 ' + i))
      else if (roll < 0.7) h.nextAsk.resolve(confirmAnswer(['先不做']))
      else if (roll < 0.85) h.nextAsk.resolve(confirmAnswer([CONFIRM], '附带说明 ' + i))
      else h.nextAsk.reject(new Error('simulated question failure ' + i))
      const r = await p
      assert.ok(r && typeof r.status === 'string')
      // One random work-tool guard call must never throw and must return string|undefined.
      const denial = h.guard('pwsh')
      assert.ok(denial === undefined || typeof denial === 'string')
      if (rnd() < 0.3) h.preset = 'danger-full-access'
      if (rnd() < 0.5) h.emit('agent/turn-stopping', { agent: h.agent })
    }
    h.emit('agent/turn-stopping', { agent: h.agent })
    assert.equal(h.guard('pwsh'), undefined, 'turn ' + i + ' should be unblocked after turn-stopping')
  }
})

test('stress: random malformed extra arguments never ask and never block ordinary tools', async () => {
  const h = makeHarness()
  const raw = [undefined, null, 0, false, [], {}, 'x', { what: 'a' }, { what: 'a', why: 'b' }, { what: 'a', why: 'b', cost: 42 }]
  for (const value of raw) {
    const r = await h.tools.get('discipline_extra_request').execute(value, h.exec('discipline_extra_request'))
    assert.equal(r.status, 'bad_arguments')
    assert.equal(h.guard('pwsh'), undefined)
  }
  assert.equal(h.asks.length, 0)
})

test('independent plugin instances do not share state', async () => {
  const a = makeHarness()
  const b = makeHarness()
  a.nextAsk = deferred()
  const p = a.tools.get('discipline_confirm').execute(confirmArgs, a.exec('discipline_confirm'))
  assert.equal(typeof a.guard('pwsh'), 'string')
  assert.equal(b.guard('pwsh'), undefined)
  a.nextAsk.resolve(confirmAnswer([CONFIRM]))
  await p
  assert.equal(b.guard('pwsh'), undefined)
})

test('all tools with an undefined agent argument do not dereference it', async () => {
  const h = makeHarness()
  for (const [name, args] of [['discipline_confirm', confirmArgs], ['discipline_extra_request', extraArgs]]) {
    const r = await h.tools.get(name).execute(args, { name, signal: undefined })
    assert.equal(r.status, 'unavailable')
  }
  assert.equal(h.asks.length, 0)
})

test('extra call after a valid confirm candidate is still gated while the confirm is pending', async () => {
  const h = makeHarness()
  h.nextAsk = deferred()
  const p = h.tools.get('discipline_confirm').execute(confirmArgs, h.exec('discipline_confirm'))
  assert.equal(typeof h.guard('discipline_extra_request'), 'string')
  h.nextAsk.resolve(confirmAnswer([CONFIRM]))
  await p
  assert.equal(h.guard('discipline_extra_request'), undefined)
})
