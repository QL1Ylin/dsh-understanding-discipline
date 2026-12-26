import test from 'node:test'
import assert from 'node:assert/strict'
import * as plugin from '../index.js'

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

function makeHarness() {
  const h = {
    preset: 'workspace-write',
    session: { id: 'session-test' },
    agent: { id: 'session-test' },
    tools: new Map(),
    guards: [],
    listeners: new Map(),
    asks: [],
    nextAsk: undefined,
  }
  h.agent.session = h.session
  h.ctx = {
    permissionPresets: { current: () => h.preset },
    userQuestions: {
      ask(request) {
        h.asks.push(request)
        if (h.nextAsk === undefined) throw new Error('test forgot to set nextAsk')
        return h.nextAsk.promise
      },
    },
    tools: {
      register(def) { h.tools.set(def.name, def); return () => {} },
      guard(fn) { h.guards.push(fn); return () => {} },
    },
    systemPrompt: {
      section(def) { h.section = def; return () => {} },
    },
    on(event, fn) {
      const list = h.listeners.get(event) ?? []
      list.push(fn)
      h.listeners.set(event, list)
      return () => {}
    },
  }
  plugin.apply(h.ctx, {})
  h.exec = (name) => ({ name, agent: h.agent, signal: undefined })
  h.guard = (name) => h.guards[0](h.exec(name))
  h.emit = (name, payload) => { for (const fn of h.listeners.get(name) ?? []) fn(payload) }
  h.text = () => typeof h.section.text === 'function' ? h.section.text({ session: h.session }) : h.section.text
  return h
}

const confirmArgs = {
  doing: '读交接文档并用自己的话复述要求',
  deliverable: '一段复述',
  stopping: '复述完就停',
  not_doing_or_uncertain: '不开始做插件；没有不确定的',
}

const extraArgs = {
  what: '核对文档里一个可疑的年份',
  why: '可能避免事实错误',
  cost: '一次额外核对',
}

test('apply registers the two tools, a guard and a permission-conditioned policy text', () => {
  const h = makeHarness()
  assert.deepEqual([...h.tools.keys()].sort(), ['discipline_confirm', 'discipline_extra_request'])
  assert.equal(h.guards.length, 1)
  assert.match(h.text(), /discipline_confirm/)
  assert.match(h.tools.get('discipline_confirm').description, /完全权限/)
  assert.match(h.text(), /写 \.timeline\/<session-uuid>\.md 的收尾元记录/)
  assert.match(h.tools.get('discipline_confirm').description, /写 \.timeline\/<session-uuid>\.md 的收尾元记录/)
  h.preset = 'danger-full-access'
  assert.match(h.text(), /先读字面/)
  assert.doesNotMatch(h.text(), /status="confirmed"/)
  h.preset = 'workspace-write'
  assert.match(h.text(), /status="confirmed"/)
})

test('discipline_confirm: asks once, blocks other tools while pending, then releases on clean confirmation', async () => {
  const h = makeHarness()
  h.nextAsk = deferred()
  const pending = h.tools.get('discipline_confirm').execute(confirmArgs, h.exec('discipline_confirm'))
  assert.match(h.guard('pwsh'), /等待/)
  assert.equal(h.guard('discipline_confirm'), undefined)
  assert.equal(h.guard('ask_user_question'), undefined)
  assert.equal(h.asks.length, 1)
  const q = h.asks[0].questions[0]
  assert.equal(q.id, 'understanding-confirm')
  assert.match(q.question, /按自己的理解重新写的要求/)
  assert.doesNotMatch(q.question, /读交接文档/)
  assert.match(q.detail, /读交接文档并用自己的话复述要求/)
  assert.match(q.detail, /一段复述/)
  assert.match(q.detail, /复述完就停/)
  assert.ok(q.question.length <= 40, 'question title must stay within the three-line preview')
  assert.ok(q.options.every(o => typeof o.description === 'string' && o.description.length <= 40))
  assert.ok(q.options.some(o => o.label === '确认，按这个理解做'))
  h.nextAsk.resolve({ answers: [{ id: 'understanding-confirm', selected: ['确认，按这个理解做'], custom: '' }] })
  const result = await pending
  assert.equal(result.status, 'confirmed')
  assert.match(result.message, /后续补充、更正或改口需要重新确认/)
  assert.equal(h.guard('pwsh'), undefined)
  assert.equal(h.guard('discipline_extra_request'), undefined)
})

test('discipline_confirm: a custom-text answer is not clean confirmation; retry with a new restatement works', async () => {
  const h = makeHarness()
  h.nextAsk = deferred()
  const first = h.tools.get('discipline_confirm').execute(confirmArgs, h.exec('discipline_confirm'))
  h.nextAsk.resolve({ answers: [{ id: 'understanding-confirm', selected: ['确认，按这个理解做'], custom: '还要顺便说明限制' }] })
  const r1 = await first
  assert.equal(r1.status, 'not_confirmed')
  assert.match(r1.userReply, /还要顺便说明限制/)
  assert.match(h.guard('pwsh'), /没有确认/)

  h.nextAsk = deferred()
  const second = h.tools.get('discipline_confirm').execute({ ...confirmArgs, doing: '读文档、复述要求，并说明限制' }, h.exec('discipline_confirm'))
  assert.equal(h.asks.length, 2)
  assert.match(h.asks[1].questions[0].detail, /并说明限制/)
  h.nextAsk.resolve({ answers: [{ id: 'understanding-confirm', selected: ['确认，按这个理解做'], custom: '' }] })
  assert.equal((await second).status, 'confirmed')
  assert.equal(h.guard('pwsh'), undefined)
})

test('discipline_confirm: decline keeps the gate blocked; turn-stopping clears it instead of locking the session', async () => {
  const h = makeHarness()
  h.nextAsk = deferred()
  const pending = h.tools.get('discipline_confirm').execute(confirmArgs, h.exec('discipline_confirm'))
  h.nextAsk.resolve({ answers: [{ id: 'understanding-confirm', selected: ['先不做'], custom: '' }] })
  const r = await pending
  assert.equal(r.status, 'not_confirmed')
  assert.match(h.guard('pwsh'), /没有确认/)
  h.emit('agent/turn-stopping', { agent: h.agent })
  assert.equal(h.guard('pwsh'), undefined)
})

test('discipline_confirm: invalid arguments leave the gate blocked, not silently open', async () => {
  const h = makeHarness()
  const r = await h.tools.get('discipline_confirm').execute({ doing: 'x' }, h.exec('discipline_confirm'))
  assert.equal(r.status, 'bad_arguments')
  assert.match(h.guard('pwsh'), /没有确认/)
  h.emit('agent/turn-stopping', { agent: h.agent })
  assert.equal(h.guard('pwsh'), undefined)
})

test('discipline_confirm: full access neither asks nor blocks; switching to full access during an answer clears the gate', async () => {
  const h = makeHarness()
  h.preset = 'danger-full-access'
  const r = await h.tools.get('discipline_confirm').execute(confirmArgs, h.exec('discipline_confirm'))
  assert.equal(r.status, 'skipped_full_access')
  assert.equal(h.asks.length, 0)
  assert.equal(h.guard('pwsh'), undefined)

  h.preset = 'workspace-write'
  h.nextAsk = deferred()
  const pending = h.tools.get('discipline_confirm').execute(confirmArgs, h.exec('discipline_confirm'))
  assert.match(h.guard('pwsh'), /等待/)
  h.preset = 'danger-full-access'
  assert.equal(h.guard('pwsh'), undefined)
  h.nextAsk.resolve({ answers: [{ id: 'understanding-confirm', selected: ['确认，按这个理解做'], custom: '' }] })
  const switched = await pending
  assert.equal(switched.status, 'skipped_full_access')
  h.preset = 'workspace-write'
  assert.equal(h.guard('pwsh'), undefined)
  assert.match(h.text(), /status="confirmed"/)
})

test('discipline_confirm: an unreadable permission state falls back to normal gating', () => {
  const h = makeHarness()
  h.ctx.permissionPresets.current = () => { throw new Error('not ready') }
  assert.match(h.text(), /discipline_confirm/)
  assert.equal(h.guard('pwsh'), undefined)
})

test('discipline_extra_request: approval returns approved; refusal blocks only additional extra requests this turn; new turn clears', async () => {
  const h = makeHarness()
  h.nextAsk = deferred()
  const ok = h.tools.get('discipline_extra_request').execute(extraArgs, h.exec('discipline_extra_request'))
  assert.equal(h.asks.length, 1)
  assert.match(h.asks[0].questions[0].detail, /核对文档里一个可疑的年份/)
  assert.equal(h.guard('pwsh'), undefined)
  h.nextAsk.resolve({ answers: [{ id: 'understanding-extra', selected: ['批准，只做这一件'], custom: '' }] })
  assert.equal((await ok).status, 'approved')

  h.nextAsk = deferred()
  const no = h.tools.get('discipline_extra_request').execute(extraArgs, h.exec('discipline_extra_request'))
  h.nextAsk.resolve({ answers: [{ id: 'understanding-extra', selected: ['不批准'], custom: '' }] })
  const rejected = await no
  assert.equal(rejected.status, 'not_approved')
  assert.equal(h.guard('pwsh'), undefined)
  const secondTry = await h.tools.get('discipline_extra_request').execute(extraArgs, h.exec('discipline_extra_request'))
  assert.equal(secondTry.status, 'rejected_this_turn')
  assert.equal(h.asks.length, 2)

  h.emit('agent/turn-stopping', { agent: h.agent })
  h.nextAsk = deferred()
  const nextTurn = h.tools.get('discipline_extra_request').execute(extraArgs, h.exec('discipline_extra_request'))
  assert.equal(h.asks.length, 3)
  h.nextAsk.resolve({ answers: [{ id: 'understanding-extra', selected: ['不批准'], custom: '' }] })
  assert.equal((await nextTurn).status, 'not_approved')
})

test('discipline_extra_request: full access skips without asking and a mid-await switch also skips', async () => {
  const h = makeHarness()
  h.preset = 'danger-full-access'
  const r = await h.tools.get('discipline_extra_request').execute(extraArgs, h.exec('discipline_extra_request'))
  assert.equal(r.status, 'skipped_full_access')
  assert.equal(h.asks.length, 0)

  h.preset = 'workspace-write'
  h.nextAsk = deferred()
  const pending = h.tools.get('discipline_extra_request').execute(extraArgs, h.exec('discipline_extra_request'))
  h.preset = 'danger-full-access'
  h.nextAsk.resolve({ answers: [{ id: 'understanding-extra', selected: ['不批准'], custom: '' }] })
  assert.equal((await pending).status, 'skipped_full_access')
  assert.equal(h.guard('discipline_extra_request'), undefined)
})

test('discipline_extra_request: invalid arguments do not block ordinary work', async () => {
  const h = makeHarness()
  const r = await h.tools.get('discipline_extra_request').execute({ what: 'x' }, h.exec('discipline_extra_request'))
  assert.equal(r.status, 'bad_arguments')
  assert.equal(h.guard('pwsh'), undefined)
})
