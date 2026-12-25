import * as plugin from '../index.js'

export function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

export function makeHarness(options = {}) {
  const h = {
    preset: options.preset ?? 'workspace-write',
    sessionPresets: new Map(),
    session: { id: options.sessionId ?? 'session-test' },
    agent: undefined,
    tools: new Map(),
    guards: [],
    listeners: new Map(),
    asks: [],
    nextAsk: undefined,
  }
  h.agent = { id: h.session.id, session: h.session }
  h.ctx = {
    permissionPresets: {
      current: (session) => h.sessionPresets.has(session.id) ? h.sessionPresets.get(session.id) : h.preset,
    },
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
  plugin.apply(h.ctx, options.config ?? {})
  h.exec = (name, agent = h.agent) => ({ name, agent, signal: undefined })
  h.guard = (name) => h.guardAs(h.agent, name)
  h.guardAs = (agent, name) => h.guards[0](h.exec(name, agent))
  h.emit = (name, payload) => { for (const fn of h.listeners.get(name) ?? []) fn(payload) }
  h.text = (session = h.session) => typeof h.section.text === 'function' ? h.section.text({ session }) : h.section.text
  return h
}

export function confirmAnswer(selected, custom = '') {
  return { answers: [{ id: 'understanding-confirm', selected, custom }] }
}

export function extraAnswer(selected, custom = '') {
  return { answers: [{ id: 'understanding-extra', selected, custom }] }
}

export const confirmArgs = {
  doing: '读交接文档并用自己的话复述要求',
  deliverable: '一段复述',
  stopping: '复述完就停',
  not_doing_or_uncertain: '不开始做插件；没有不确定的',
}

export const extraArgs = {
  what: '核对文档里一个可疑的年份',
  why: '可能避免事实错误',
  cost: '一次额外核对',
}
