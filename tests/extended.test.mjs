import test from 'node:test'
import assert from 'node:assert/strict'
import { makeHarness, deferred, confirmAnswer, extraAnswer, confirmArgs, extraArgs } from './harness.mjs'

const CONFIRM = '确认，按这个理解做'
const REVISE = '不对，我要补充或修改'
const STOP = '先不做'
const APPROVE = '批准，只做这一件'
const REJECT = '不批准'

function coded(message, code) {
  const e = new Error(message)
  e.code = code
  return e
}

async function startConfirm(h, overrides = {}) {
  h.nextAsk = deferred()
  const p = h.tools.get('discipline_confirm').execute({ ...confirmArgs, ...overrides }, h.exec('discipline_confirm'))
  return { p, ask: h.nextAsk }
}

async function startExtra(h, overrides = {}) {
  h.nextAsk = deferred()
  const p = h.tools.get('discipline_extra_request').execute({ ...extraArgs, ...overrides }, h.exec('discipline_extra_request'))
  return { p, ask: h.nextAsk }
}

test('schema: confirm requires all four restatement fields and forbids extras', () => {
  const h = makeHarness()
  const s = h.tools.get('discipline_confirm').parameters
  assert.equal(s.type, 'object')
  assert.equal(s.additionalProperties, false)
  assert.deepEqual([...s.required].sort(), ['deliverable', 'doing', 'not_doing_or_uncertain', 'stopping'])
  for (const key of s.required) assert.equal(s.properties[key].type, 'string')
})

test('schema: extra requires what, why and cost and forbids extras', () => {
  const h = makeHarness()
  const s = h.tools.get('discipline_extra_request').parameters
  assert.equal(s.type, 'object')
  assert.equal(s.additionalProperties, false)
  assert.deepEqual([...s.required].sort(), ['cost', 'what', 'why'])
  for (const key of s.required) assert.equal(s.properties[key].type, 'string')
})

test('metadata: descriptions set the contract and mention 完全权限 without quota wording', () => {
  const h = makeHarness()
  const cd = h.tools.get('discipline_confirm').description
  const ed = h.tools.get('discipline_extra_request').description
  assert.match(cd, /status="confirmed"/)
  assert.match(cd, /完全权限/)
  assert.match(ed, /完全权限/)
  assert.doesNotMatch(ed, /额度|quota/)
  assert.equal(h.tools.get('discipline_confirm').host, 'independent')
  assert.equal(h.tools.get('discipline_extra_request').host, 'independent')
})

test('prompt: guide names both tools, includes the confirmed status and rejection instructions', () => {
  const h = makeHarness()
  const t = h.text()
  assert.match(t, /discipline_confirm/)
  assert.match(t, /discipline_extra_request/)
  assert.match(t, /status="confirmed"/)
  assert.match(t, /not_confirmed/)
  assert.match(t, /用户批准后才能做/)
  assert.doesNotMatch(t, /额度/)
  assert.match(t, /先读字面/)
  assert.match(t, /新要求先复述，再用一次询问确认/)
  assert.match(t, /主任务先做完，额外事项另行请示/)
  assert.match(t, /停止与重新确认/)
  assert.match(t, /反例/)
  assert.match(t, /完全权限 \/ 自动审查/)
})

test('prompt: follow-up additions, corrections or changes of direction to delivered work require reconfirmation', () => {
  const t = makeHarness().text()
  assert.match(t, /后续轮次同样适用/)
  assert.match(t, /对上一轮已交付内容的任何补充、更正或改口/)
  assert.match(t, /只要需要动手，就重新复述并调用 discipline_confirm/)
  assert.match(t, /不得拿上一轮（或更早）的「确认」顶替这一轮的确认/)
})

test('prompt: full-access text keeps 先读字面/主任务 but drops every confirmation instruction', () => {
  const h = makeHarness({ preset: 'danger-full-access' })
  const t = h.text()
  assert.match(t, /先读字面/)
  assert.match(t, /先按用户要求的范围完成并交付主任务/)
  assert.doesNotMatch(t, /status="confirmed"/)
  assert.doesNotMatch(t, /用一次询问确认/)
  assert.doesNotMatch(t, /复述/)
})

test('prompt: missing or null context and missing session produce no text', () => {
  const h = makeHarness()
  assert.equal(h.section.text(), '')
  assert.equal(h.section.text({}), '')
  assert.equal(h.section.text({ session: null }), '')
  assert.equal(h.section.text({ session: h.session }), h.text())
})

test('guard: no agent or no state is allowed (startup does not lock anything)', () => {
  const h = makeHarness()
  assert.equal(h.guards[0]({ name: 'pwsh' }), undefined)
  assert.equal(h.guard('pwsh'), undefined)
  assert.equal(h.guard('read'), undefined)
  assert.equal(h.guard('discipline_extra_request'), undefined)
})

test('confirm: all four fields are trimmed and placed in the fully visible detail, not the collapsed question title', async () => {
  const h = makeHarness()
  const s = await startConfirm(h, {
    doing: '  做 A  ',
    deliverable: ' 交付 B ',
    stopping: ' 做到 C 就停 ',
    not_doing_or_uncertain: ' 不做 D ',
  })
  const q = h.asks[0].questions[0]
  assert.match(q.question, /按自己的理解重新写的要求/)
  assert.doesNotMatch(q.question, /做 A/)
  assert.match(q.detail, /\*\*要做什么\*\*：做 A\n/)
  assert.match(q.detail, /\*\*交付什么\*\*：交付 B\n/)
  assert.match(q.detail, /\*\*做到哪里停\*\*：做到 C 就停\n/)
  assert.match(q.detail, /\*\*不做什么 \/ 仍不确定\*\*：不做 D$/)
  s.ask.resolve(confirmAnswer([CONFIRM]))
  assert.equal((await s.p).status, 'confirmed')
})

test('confirm: blank or non-string fields return bad_arguments, do not ask, and leave the gate blocked', async () => {
  const h = makeHarness()
  for (const args of [
    { ...confirmArgs, doing: '' },
    { ...confirmArgs, deliverable: '   ' },
    { ...confirmArgs, stopping: null },
    { ...confirmArgs, not_doing_or_uncertain: 42 },
    undefined,
  ]) {
    const r = await h.tools.get('discipline_confirm').execute(args, h.exec('discipline_confirm'))
    assert.equal(r.status, 'bad_arguments')
    assert.equal(h.asks.length, 0)
    assert.match(h.guard('pwsh'), /没有确认/)
  }
})

test('confirm: while awaiting, every non-whitelisted tool is denied but confirm and ask_user_question pass', async () => {
  const h = makeHarness()
  const s = await startConfirm(h)
  for (const name of ['pwsh', 'read', 'write', 'apply_patch', 'todo_write', 'skill', 'web_search', 'discipline_extra_request']) {
    assert.equal(typeof h.guard(name), 'string', name + ' should be blocked while awaiting')
    assert.match(h.guard(name), /等待/)
  }
  assert.equal(h.guard('discipline_confirm'), undefined)
  assert.equal(h.guard('ask_user_question'), undefined)
  s.ask.resolve(confirmAnswer([CONFIRM]))
  await s.p
})

test('confirm: a clean confirmation sends exactly one question with 3 options and then releases the guard', async () => {
  const h = makeHarness()
  const s = await startConfirm(h)
  assert.equal(h.asks.length, 1)
  const q = h.asks[0].questions[0]
  assert.equal(q.id, 'understanding-confirm')
  assert.equal(q.options.length, 3)
  assert.deepEqual(q.options.map(o => o.label), [CONFIRM, REVISE, STOP])
  assert.equal(h.asks[0].questions.length, 1)
  assert.equal(h.asks[0].agent, h.agent)
  s.ask.resolve(confirmAnswer([CONFIRM]))
  assert.equal((await s.p).status, 'confirmed')
  assert.equal(h.guard('pwsh'), undefined)
})

test('confirm: a custom text alongside confirmation is treated as change, not clean consent', async () => {
  const h = makeHarness()
  const s = await startConfirm(h)
  s.ask.resolve(confirmAnswer([CONFIRM], '还要补充一条限制'))
  const r = await s.p
  assert.equal(r.status, 'not_confirmed')
  assert.match(r.userReply, /还要补充一条限制/)
  assert.equal(typeof h.guard('pwsh'), 'string')
})

test('confirm: whitespace-only custom text still counts as clean confirmation', async () => {
  const h = makeHarness()
  const s = await startConfirm(h)
  s.ask.resolve(confirmAnswer([CONFIRM], '   '))
  assert.equal((await s.p).status, 'confirmed')
  assert.equal(h.guard('pwsh'), undefined)
})

test('confirm: duplicated confirm label is not a clean confirmation', async () => {
  const h = makeHarness()
  const s = await startConfirm(h)
  s.ask.resolve(confirmAnswer([CONFIRM, CONFIRM]))
  assert.equal((await s.p).status, 'not_confirmed')
  assert.equal(typeof h.guard('pwsh'), 'string')
})

test('confirm: confirm + revise or confirm + stop are not clean confirmation', async () => {
  for (const pair of [[CONFIRM, REVISE], [CONFIRM, STOP]]) {
    const h = makeHarness()
    const s = await startConfirm(h)
    s.ask.resolve(confirmAnswer(pair))
    assert.equal((await s.p).status, 'not_confirmed')
    assert.equal(typeof h.guard('pwsh'), 'string')
  }
})

test('confirm: answer with wrong question id is not accepted as confirmation', async () => {
  const h = makeHarness()
  const s = await startConfirm(h)
  s.ask.resolve({ answers: [{ id: 'some-other-id', selected: [CONFIRM] }] })
  assert.equal((await s.p).status, 'not_confirmed')
  assert.equal(typeof h.guard('pwsh'), 'string')
})

test('confirm: empty answer, missing fields and failed answer shapes all stay not_confirmed', async () => {
  for (const answer of [
    { answers: [] },
    {},
    undefined,
    { answers: [{ id: 'understanding-confirm' }] },
    { answers: [{ id: 'understanding-confirm', selected: 'yes' }] },
  ]) {
    const h = makeHarness()
    const s = await startConfirm(h)
    s.ask.resolve(answer)
    assert.equal((await s.p).status, 'not_confirmed')
    assert.equal(typeof h.guard('pwsh'), 'string')
  }
})

test('confirm: revise label produces the revise path message and blocked state', async () => {
  const h = makeHarness()
  const s = await startConfirm(h)
  s.ask.resolve(confirmAnswer([REVISE], '范围写错了'))
  const r = await s.p
  assert.equal(r.status, 'not_confirmed')
  assert.match(r.message, /新版复述/)
  assert.match(h.guard('pwsh'), /没有确认/)
})

test('confirm: stop label is reported distinctly and blocks work for the rest of the turn', async () => {
  const h = makeHarness()
  const s = await startConfirm(h)
  s.ask.resolve(confirmAnswer([STOP]))
  const r = await s.p
  assert.equal(r.status, 'not_confirmed')
  assert.match(r.message, /先不做/)
  assert.equal(typeof h.guard('pwsh'), 'string')
  h.emit('agent/turn-stopping', { agent: h.agent })
  assert.equal(h.guard('pwsh'), undefined)
})

test('confirm: after success the next new confirm asks again normally (no sticky confirmed state)', async () => {
  const h = makeHarness()
  const s1 = await startConfirm(h)
  s1.ask.resolve(confirmAnswer([CONFIRM]))
  await s1.p
  const s2 = await startConfirm(h)
  assert.equal(h.asks.length, 2)
  s2.ask.resolve(confirmAnswer([REVISE]))
  assert.equal((await s2.p).status, 'not_confirmed')
})

test('confirm: ask rejection returns ask_failed and keeps the gate blocked (fail closed)', async () => {
  const h = makeHarness()
  const s = await startConfirm(h)
  s.ask.reject(new Error('no question answerer'))
  const r = await s.p
  assert.equal(r.status, 'ask_failed')
  assert.match(r.message, /no question answerer/)
  assert.equal(typeof h.guard('pwsh'), 'string')
  h.nextAsk = deferred()
  const retry = h.tools.get('discipline_confirm').execute(confirmArgs, h.exec('discipline_confirm'))
  assert.equal(h.asks.length, 2)
  h.nextAsk.resolve(confirmAnswer([CONFIRM]))
  assert.equal((await retry).status, 'confirmed')
})

test('confirm: aborted ask does not leave a stale gate behind', async () => {
  const h = makeHarness()
  h.nextAsk = deferred()
  const exec = { name: 'discipline_confirm', agent: h.agent, signal: { aborted: true } }
  const p = h.tools.get('discipline_confirm').execute(confirmArgs, exec)
  h.nextAsk.reject(new Error('aborted'))
  const r = await p
  assert.equal(r.status, 'ask_failed')
  assert.equal(h.guard('pwsh'), undefined)
})

test('confirm: a delegated-subagent question failure is reported as unavailable and does not freeze the subagent', async () => {
  const h = makeHarness()
  const s = await startConfirm(h)
  s.ask.reject(coded('delegated caller', 'DELEGATED_CALLER'))
  const r = await s.p
  assert.equal(r.status, 'unavailable_subagent')
  assert.match(r.message, /子会话/)
  assert.equal(h.guard('pwsh'), undefined)
})

test('confirm: full access observed inside the prompt callback clears a blocked gate', async () => {
  const h = makeHarness()
  const s = await startConfirm(h)
  s.ask.resolve(confirmAnswer([REVISE]))
  await s.p
  assert.equal(typeof h.guard('pwsh'), 'string')
  h.preset = 'danger-full-access'
  assert.doesNotMatch(h.text(), /status="confirmed"/)
  h.preset = 'workspace-write'
  assert.equal(h.guard('pwsh'), undefined)
  assert.match(h.text(), /discipline_confirm/)
})

test('confirm: an unreadable permission state on a blocked session stays blocked (fail safe)', async () => {
  const h = makeHarness()
  const s = await startConfirm(h)
  s.ask.resolve(confirmAnswer([REVISE]))
  await s.p
  h.ctx.permissionPresets.current = () => { throw new Error('permission store not ready') }
  assert.equal(typeof h.guard('pwsh'), 'string')
  assert.match(h.text(), /discipline_confirm/)
})

test('confirm: switching to full access while awaiting frees the gate immediately, even before the answer arrives', async () => {
  const h = makeHarness()
  const s = await startConfirm(h)
  assert.equal(typeof h.guard('pwsh'), 'string')
  h.preset = 'danger-full-access'
  assert.equal(h.guard('pwsh'), undefined)
  h.preset = 'workspace-write'
  // The full-access guard visit cleared the pending block; it must not come back.
  assert.equal(h.guard('pwsh'), undefined)
  s.ask.resolve(confirmAnswer([CONFIRM]))
  assert.equal((await s.p).status, 'confirmed')
  assert.equal(h.guard('pwsh'), undefined)
})

test('turn lifecycle: turn-stopping clears blocked state, disposed clears it, another session is untouched', async () => {
  const h = makeHarness()
  const other = { id: 'other-session', session: { id: 'other-session' } }
  const s = await startConfirm(h)
  s.ask.resolve(confirmAnswer([REVISE]))
  await s.p
  assert.equal(typeof h.guard('pwsh'), 'string')
  assert.equal(h.guardAs(other, 'pwsh'), undefined)
  h.emit('agent/turn-stopping', { agent: { id: 'unrelated', session: { id: 'unrelated' } } })
  assert.equal(typeof h.guard('pwsh'), 'string')
  h.emit('agent/disposed', { agent: { id: 'unrelated', session: { id: 'unrelated' } } })
  assert.equal(typeof h.guard('pwsh'), 'string')
  h.emit('agent/turn-stopping', { agent: h.agent })
  assert.equal(h.guard('pwsh'), undefined)
})

test('permissions: custom preset is not full access; configured additional full access preset is honoured', () => {
  const custom = makeHarness()
  custom.preset = 'custom'
  assert.match(custom.text(), /status="confirmed"/)
  assert.equal(custom.guard('pwsh'), undefined)

  const h = makeHarness({ config: { fullAccessPresets: ['danger-full-access', 'my-unrestricted'] } })
  h.preset = 'my-unrestricted'
  assert.doesNotMatch(h.text(), /status="confirmed"/)
  h.preset = 'danger-full-access'
  assert.doesNotMatch(h.text(), /status="confirmed"/)
  h.preset = 'workspace-write'
  assert.match(h.text(), /status="confirmed"/)
})

test('permissions: empty or invalid fullAccessPresets falls back to danger-full-access', () => {
  for (const config of [{ fullAccessPresets: [] }, { fullAccessPresets: 'danger-full-access' }, { fullAccessPresets: [42] }]) {
    const h = makeHarness({ config })
    h.preset = 'danger-full-access'
    assert.doesNotMatch(h.text(), /status="confirmed"/)
    h.preset = 'workspace-write'
    assert.match(h.text(), /status="confirmed"/)
  }
})

test('permissions: auto (自动审查) is exempt only when configured in fullAccessPresets', () => {
  const withoutAuto = makeHarness()
  withoutAuto.preset = 'auto'
  assert.match(withoutAuto.text(), /status="confirmed"/)
  assert.equal(withoutAuto.guard('pwsh'), undefined)

  const withAuto = makeHarness({ config: { fullAccessPresets: ['danger-full-access', 'auto'] } })
  withAuto.preset = 'auto'
  assert.doesNotMatch(withAuto.text(), /status="confirmed"/)
  withAuto.preset = 'workspace-write'
  assert.match(withAuto.text(), /status="confirmed"/)
  withAuto.preset = 'auto'
  assert.doesNotMatch(withAuto.text(), /status="confirmed"/)
})

test('extra: question includes trimmed what/why/cost, exactly two options and the question id', async () => {
  const h = makeHarness()
  const s = await startExtra(h, { what: '  核对 X ', why: ' 避免错 ', cost: ' 一次调用 ' })
  const q = h.asks[0].questions[0]
  assert.equal(q.id, 'understanding-extra')
  assert.match(q.question, /额外想做的一件具体事项/)
  assert.doesNotMatch(q.question, /核对 X/)
  assert.match(q.detail, /\*\*想做什么\*\*：核对 X\n/)
  assert.match(q.detail, /\*\*为什么值得\*\*：避免错\n/)
  assert.match(q.detail, /\*\*大概要花\*\*：一次调用$/)
  assert.ok(q.question.length <= 40, 'question title must stay within the three-line preview')
  assert.ok(q.options.every(o => typeof o.description === 'string' && o.description.length <= 40))
  assert.deepEqual(q.options.map(o => o.label), [APPROVE, REJECT])
  s.ask.resolve(extraAnswer([APPROVE]))
  assert.equal((await s.p).status, 'approved')
})

test('extra: approval with custom text is not clean approval and is treated as a rejection', async () => {
  const h = makeHarness()
  const s = await startExtra(h)
  s.ask.resolve(extraAnswer([APPROVE], '只能看，不能改'))
  const r = await s.p
  assert.equal(r.status, 'not_approved')
  assert.match(r.userReply, /只能看，不能改/)
})

test('extra: wrong id, empty selection and both options are not approvals', async () => {
  for (const answer of [
    { answers: [{ id: 'x', selected: [APPROVE] }] },
    { answers: [] },
    extraAnswer([APPROVE, REJECT]),
  ]) {
    const h = makeHarness()
    const s = await startExtra(h)
    s.ask.resolve(answer)
    assert.equal((await s.p).status, 'not_approved')
  }
})

test('extra: after approval another request is allowed', async () => {
  const h = makeHarness()
  const s1 = await startExtra(h)
  s1.ask.resolve(extraAnswer([APPROVE]))
  assert.equal((await s1.p).status, 'approved')
  assert.equal(h.guard('pwsh'), undefined)
  const s2 = await startExtra(h)
  assert.equal(h.asks.length, 2)
  s2.ask.resolve(extraAnswer([REJECT]))
  assert.equal((await s2.p).status, 'not_approved')
})

test('extra: after a rejection the next request in the same turn returns rejected_this_turn without asking again', async () => {
  const h = makeHarness()
  const s = await startExtra(h)
  s.ask.resolve(extraAnswer([REJECT]))
  assert.equal((await s.p).status, 'not_approved')
  const asksBefore = h.asks.length
  const again = await h.tools.get('discipline_extra_request').execute(extraArgs, h.exec('discipline_extra_request'))
  assert.equal(again.status, 'rejected_this_turn')
  assert.equal(h.asks.length, asksBefore)
  assert.equal(h.guard('pwsh'), undefined)
})

test('extra: a rejected extra is not cleared by a successful confirm in the same turn (regression)', async () => {
  const h = makeHarness()
  const e = await startExtra(h)
  e.ask.resolve(extraAnswer([REJECT]))
  await e.p
  const c = await startConfirm(h)
  c.ask.resolve(confirmAnswer([CONFIRM]))
  assert.equal((await c.p).status, 'confirmed')
  const again = await h.tools.get('discipline_extra_request').execute(extraArgs, h.exec('discipline_extra_request'))
  assert.equal(again.status, 'rejected_this_turn')
})

test('extra: full access clears an earlier rejection, so a later normal request is possible again', async () => {
  const h = makeHarness()
  const s = await startExtra(h)
  s.ask.resolve(extraAnswer([REJECT]))
  await s.p
  h.preset = 'danger-full-access'
  const skipped = await h.tools.get('discipline_extra_request').execute(extraArgs, h.exec('discipline_extra_request'))
  assert.equal(skipped.status, 'skipped_full_access')
  h.preset = 'workspace-write'
  const s2 = await startExtra(h)
  assert.equal(h.asks.length, 2)
  s2.ask.resolve(extraAnswer([REJECT]))
  assert.equal((await s2.p).status, 'not_approved')
})

test('extra: an ask failure is reported and blocks another extra attempt this turn', async () => {
  const h = makeHarness()
  const s = await startExtra(h)
  s.ask.reject(new Error('question service unavailable'))
  const r = await s.p
  assert.equal(r.status, 'ask_failed')
  assert.match(r.message, /question service unavailable/)
  const again = await h.tools.get('discipline_extra_request').execute(extraArgs, h.exec('discipline_extra_request'))
  assert.equal(again.status, 'rejected_this_turn')
  assert.equal(h.asks.length, 1)
})

test('extra: a delegated-subagent question failure is reported and does not mark an approval or rejection of an item', async () => {
  const h = makeHarness()
  const s = await startExtra(h)
  s.ask.reject(coded('delegated caller', 'DELEGATED_CALLER'))
  const r = await s.p
  assert.equal(r.status, 'unavailable_subagent')
  assert.match(r.message, /子会话/)
})

test('extra: turn-stopping clears the rejection so the next turn may ask again', async () => {
  const h = makeHarness()
  const s = await startExtra(h)
  s.ask.resolve(extraAnswer([REJECT]))
  await s.p
  h.emit('agent/turn-stopping', { agent: h.agent })
  const s2 = await startExtra(h)
  assert.equal(h.asks.length, 2)
  s2.ask.resolve(extraAnswer([APPROVE]))
  assert.equal((await s2.p).status, 'approved')
})

test('extra: invalid arguments do not change state and do not block ordinary work', async () => {
  const h = makeHarness()
  for (const args of [{ what: 'x' }, { what: ' ', why: 'y', cost: 'z' }, null]) {
    const r = await h.tools.get('discipline_extra_request').execute(args, h.exec('discipline_extra_request'))
    assert.equal(r.status, 'bad_arguments')
  }
  assert.equal(h.asks.length, 0)
  assert.equal(h.guard('pwsh'), undefined)
})

test('extra: after rejection, ordinary work tools remain allowed (only further extras are gated)', async () => {
  const h = makeHarness()
  const s = await startExtra(h)
  s.ask.resolve(extraAnswer([REJECT]))
  await s.p
  assert.equal(h.guard('pwsh'), undefined)
  assert.equal(h.guard('read'), undefined)
  assert.equal(h.guard('discipline_extra_request'), undefined) // callback returns denial only in execute
  const again = await h.tools.get('discipline_extra_request').execute(extraArgs, h.exec('discipline_extra_request'))
  assert.equal(again.status, 'rejected_this_turn')
})

test('extra: no answer provider is not confused with approval', async () => {
  const h = makeHarness()
  const s = await startExtra(h)
  s.ask.reject(new Error('NO_PROVIDER'))
  const r = await s.p
  assert.notEqual(r.status, 'approved')
  assert.equal(r.status, 'ask_failed')
})

test('session isolation: an awaiting confirm in one session does not block another session', async () => {
  const h = makeHarness()
  const other = { id: 'other-session', session: { id: 'other-session' } }
  const s = await startConfirm(h)
  assert.equal(typeof h.guard('pwsh'), 'string')
  assert.equal(h.guardAs(other, 'pwsh'), undefined)
  s.ask.resolve(confirmAnswer([REVISE]))
  await s.p
  assert.equal(h.guardAs(other, 'pwsh'), undefined)
  h.emit('agent/turn-stopping', { agent: h.agent })
})

test('session isolation: full access in another session does not disable this normal session', async () => {
  const h = makeHarness()
  const other = { id: 'other-session', session: { id: 'other-session' } }
  h.sessionPresets.set('other-session', 'danger-full-access')
  assert.match(h.text(), /status="confirmed"/)
  assert.doesNotMatch(h.text(other.session), /status="confirmed"/)
  assert.equal(h.guards[0](h.exec('pwsh', other)), undefined)
  assert.match(h.text(), /status="confirmed"/)
})

test('no input-side effects: executing failed validation with a full-access session does not ask or block', async () => {
  const h = makeHarness({ preset: 'danger-full-access' })
  const a = await h.tools.get('discipline_confirm').execute({ doing: 'x' }, h.exec('discipline_confirm'))
  const b = await h.tools.get('discipline_extra_request').execute({}, h.exec('discipline_extra_request'))
  assert.equal(a.status, 'skipped_full_access')
  assert.equal(b.status, 'skipped_full_access')
  assert.equal(h.asks.length, 0)
  assert.equal(h.guard('pwsh'), undefined)
})

test('baseline: once a confirm is pending, guard denial is a string (model-facing reason), not an exception', async () => {
  const h = makeHarness()
  const s = await startConfirm(h)
  let denial
  assert.doesNotThrow(() => { denial = h.guard('pwsh') })
  assert.equal(typeof denial, 'string')
  assert.ok(denial.length > 0)
  s.ask.resolve(confirmAnswer([CONFIRM]))
  await s.p
})
