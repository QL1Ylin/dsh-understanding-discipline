/**
 * Understanding-discipline plugin (Host only).
 *
 * Ships the "理解纪律" policy text and adds two interactive checkpoints:
 *   - discipline_confirm: restatement + one choice-style user confirmation
 *   - discipline_extra_request: one specific extra-item request after the main task
 *
 * The policy text is owned by this plugin and injected through the system prompt.
 * In a configured full-access preset (完全权限 by default; the bundled patch also
 * includes Auto review) every confirmation gate is a no-op, while the non-decision
 * core of the policy text is still injected.
 */

export const name = 'understanding-discipline'
export const inject = ['tools', 'systemPrompt', 'userQuestions', 'permissionPresets']

const CONFIRM_TOOL = 'discipline_confirm'
const EXTRA_TOOL = 'discipline_extra_request'
const CONFIRM_QUESTION_ID = 'understanding-confirm'
const EXTRA_QUESTION_ID = 'understanding-extra'

const CONFIRM_LABEL = '确认，按这个理解做'
const REVISE_LABEL = '不对，我要补充或修改'
const STOP_LABEL = '先不做'
const EXTRA_APPROVE_LABEL = '批准，只做这一件'
const EXTRA_REJECT_LABEL = '不批准'

/** The built-in machine name of the 完全权限 permission preset. */
const DEFAULT_FULL_ACCESS_PRESET = 'danger-full-access'

const DISCIPLINE_TEXT = `【理解纪律 · 前置提示词（先于一切查证与计算）】

**收到任何一条消息，先按字面读明白，再决定要不要思考、计算或调用工具。**

### 先读字面

- 读清主语是谁（用户、我、文件、程序、物品、数据），宾语和指代是谁（「它 / 这个 / 那个」指什么），以及「尽量 / 全部 / 直接 / 能不动就不动」这些词在修饰谁。
- 读清用户要做的动词和交付物：解释、提问、转交、调用工具、输出结果，还是优化？
- 读清范围和边界：哪些要做，哪些不要做，有没有否定或例外。
- 不要直接把上一轮的任务框架套到当前这句话上；等想明白了，再看可不可以套用。

### 新要求先复述，再用一次询问确认

- 用户提出新的、要动手的要求后，先用自己的话复述：**做什么、交付什么、做到什么程度就停、不做什么 / 仍不确定什么**。
- 接着调用 discipline_confirm 提交这份复述：doing = 做什么，deliverable = 交付什么，stopping = 做到哪里停，not_doing_or_uncertain = 不做什么或仍不确定什么。工具会向用户弹一次选择式询问。只有它返回 status="confirmed" 后才开始调用其他工作工具。写 .timeline/<session-uuid>.md 的收尾元记录属于元记录，不算理解纪律要拦的工作工具，可在发确认卡前先写；等待确认期间及被拒之后仍会拦住它和其他工具，确认通过后放行。已确认的范围不重复确认，已确认范围内的步骤也不反复问。
- 如果用户回复不是明确肯定，而是补充、新信息、改口或提出新方向：把用户的新回答加进去，给出一版**包含新信息的新复述**，再次调用 discipline_confirm。
- 如果 discipline_confirm 返回 not_confirmed：不要调用其他工作工具；按 message 修改复述并再次调用 discipline_confirm。
- 主语、指代、范围、约束对象或交付物有任何不确定：先问，不猜，不边猜边做。例如：「你说的『不动』是指少移动图里的物品，还是让我少插手、直接转交第三方程序？」
- **后续轮次同样适用**：对上一轮已交付内容的任何补充、更正或改口，只要需要动手，就重新复述并调用 discipline_confirm；不得拿上一轮（或更早）的「确认」顶替这一轮的确认。
- 普通问答、讨论不调用 discipline_confirm。

### 主任务先做完，额外事项另行请示

- 先按已确认的范围完成并交付主任务。
- 主任务交付后，如还想额外做事，先用 discipline_extra_request 提交一件具体的事：what = 想做什么，why = 为什么值得，cost = 大概要花多少。用户批准后才能做。
- 用户批准哪一件，就只做哪一件；做完就停，想再做别的要重新请示。
- 额外工作不是必须的任务；没有真正有价值的额外想法就不申请。一次申请被拒后，同一轮不要换个说法再次申请。
- 想继续时，用一句具体的话说明下一步想做什么，由用户决定。

### 停止与重新确认

- 做到一半出现新信息，或用户说「不是这个意思」，使原来的确认失效：立刻停下，把新信息纳入新的复述并重新确认；不能拿早先的「对」继续做。
- 发现方向错了：不辩解、不继续堆积工作；先承认，再按上面的复述—确认流程重来。

### 完全权限 / 自动审查

当前会话的权限预设为「完全权限」或「自动审查」时，本段不会注入：所有需要用户选择、确认、批准或回答澄清的流程都跳过，也不调用 discipline_confirm / discipline_extra_request。「先读字面」和「先按用户要求的范围完成并交付主任务」等不依赖用户抉择的规则照常适用。

反例：用户有一张摆着物品的图，想请另一个专门程序重新摆一下，于是对 AI 说：「这个也直接交给它跑吧，你尽量能不动就不动。」这里「你」指我（AI）、「它」指那个专门程序；「不动」是让我少插手，不是让图里的物品少移动。`

const FULL_ACCESS_TEXT = `【理解纪律 · 先读字面（完全权限 / 自动审查）】

**收到任何一条消息，先按字面读明白，再决定要不要思考、计算或调用工具。**

- 读清主语是谁（用户、我、文件、程序、物品、数据），宾语和指代是谁（「它 / 这个 / 那个」指什么），以及「尽量 / 全部 / 直接 / 能不动就不动」这些词在修饰谁。
- 读清用户要做的动词和交付物：解释、提问、转交、调用工具、输出结果，还是优化？
- 读清范围和边界：哪些要做，哪些不要做，有没有否定或例外。
- 不要直接把上一轮的任务框架套到当前这句话上；等想明白了，再看可不可以套用。

**先按用户要求的范围完成并交付主任务**；额外工作不是必须的，没有真正价值的额外想法就不做。

当前会话的「完全权限」或「自动审查」已经跳过了需要用户做选择、确认、批准或回答澄清的流程：不要调用 discipline_confirm 或 discipline_extra_request，不因不确定停下来问。`

function toolReply(status, message, userReply = '') {
  return { status, message, userReply }
}

function stringField(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function readUserAnswer(answer, id) {
  const list = answer && Array.isArray(answer.answers) ? answer.answers : []
  const item = list.find(entry => entry && entry.id === id)
  if (!item) return { selected: [], custom: '' }
  return {
    selected: Array.isArray(item.selected) ? item.selected.filter(x => typeof x === 'string') : [],
    custom: typeof item.custom === 'string' ? item.custom.trim() : '',
  }
}

function isCleanSelection(answer, label) {
  return answer.selected.length === 1 && answer.selected[0] === label && answer.custom === ''
}

function replyJson(answer) {
  return JSON.stringify({ selected: answer.selected, custom: answer.custom })
}

const confirmParameters = {
  type: 'object',
  additionalProperties: false,
  required: ['doing', 'deliverable', 'stopping', 'not_doing_or_uncertain'],
  properties: {
    doing: {
      type: 'string',
      description: '要做什么：用你自己的话复述用户要的唯一动作，说清主语、范围和限制。',
    },
    deliverable: {
      type: 'string',
      description: '交付什么：最终要给用户的内容、文件或结果。',
    },
    stopping: {
      type: 'string',
      description: '做到什么程度就停：交付物满足什么条件即算完成。',
    },
    not_doing_or_uncertain: {
      type: 'string',
      description: '不做什么，以及哪里仍不确定。没有就写“无”。',
    },
  },
}

const extraParameters = {
  type: 'object',
  additionalProperties: false,
  required: ['what', 'why', 'cost'],
  properties: {
    what: { type: 'string', description: '想额外做的这一件具体的事。' },
    why: { type: 'string', description: '为什么值得做，能带来什么具体好处。' },
    cost: { type: 'string', description: '大概要花多少：需要哪些额外步骤或工具调用。' },
  },
}

const replySchema = {
  type: 'object',
  additionalProperties: false,
  required: ['status', 'message', 'userReply'],
  properties: {
    status: { type: 'string' },
    message: { type: 'string' },
    userReply: { type: 'string' },
  },
}

export function apply(ctx, config = {}) {
  const configuredFullAccess = Array.isArray(config?.fullAccessPresets)
    ? config.fullAccessPresets.filter(x => typeof x === 'string' && x.length > 0)
    : []
  const fullAccessPresets = new Set(configuredFullAccess.length > 0 ? configuredFullAccess : [DEFAULT_FULL_ACCESS_PRESET])

  /** sessionId -> { kind: 'awaiting' | 'blocked' } */
  const blocked = new Map()
  /** sessionIds whose extra request was refused in the current turn. */
  const extraRejected = new Set()

  const isFullAccess = (session) => {
    if (session === undefined || session === null) return false
    try {
      return fullAccessPresets.has(ctx.permissionPresets.current(session))
    } catch {
      // Unknown/unavailable permission state: fail safe — keep the normal gates.
      return false
    }
  }

  const clearSession = (id) => {
    blocked.delete(id)
    extraRejected.delete(id)
  }

  // Clear per-turn gates when the turn closes so a refusal can never lock the
  // session across turns.
  ctx.on('agent/turn-stopping', (payload) => {
    const id = payload?.agent?.id
    if (typeof id === 'string') clearSession(id)
  })
  ctx.on('agent/disposed', (payload) => {
    const id = payload?.agent?.id
    if (typeof id === 'string') clearSession(id)
  })

  // Inject the policy text, conditional on the session's live permission preset:
  // the full discipline under normal permissions, or the non-decision core text
  // under a full-access preset (完全权限 / 自动审查).
  ctx.systemPrompt.section({
    name: 'understanding-discipline:guide',
    order: 1000,
    interpolate: false,
    text: (context) => {
      const session = context?.session
      if (session === undefined || session === null) return ''
      if (isFullAccess(session)) {
        clearSession(session.id)
        return FULL_ACCESS_TEXT
      }
      return DISCIPLINE_TEXT
    },
  })

  ctx.tools.guard((exec) => {
    const agent = exec.agent
    if (agent === undefined || agent === null) return undefined
    if (isFullAccess(agent.session)) {
      // A permission switch to 完全权限 must release any gate immediately.
      clearSession(agent.id)
      return undefined
    }
    const state = blocked.get(agent.id)
    if (state === undefined) return undefined
    if (exec.name === CONFIRM_TOOL || exec.name === 'ask_user_question') return undefined
    if (state.kind === 'awaiting') {
      return '还在等待用户对理解确认的答复。现在不能调用其他工具；只有 discipline_confirm 可以在等待期间继续使用。'
    }
    return '用户没有确认这份理解（或要求修改）。在调用其他工作工具前，先用 discipline_confirm 提交新版复述并取得确认；ask_user_question 仍可用。'
  })

  const confirmTool = {
    name: CONFIRM_TOOL,
    description: [
      '理解纪律的确认工具。用户提出新的、要动手的要求（或范围变了）后，在调用其他工作工具前，',
      '用它提交你的复述并让用户做一次选择式确认。只传四部分：要做什么、交付什么、做到哪里停、',
      '不做什么或仍不确定什么。只有返回 status="confirmed" 后才能调用其他工作工具；',
      '写 .timeline/<session-uuid>.md 的收尾元记录属于元记录，不算理解纪律要拦的工作工具，可在发确认卡前先写；等待确认期间及被拒之后仍会拦住它和其他工具，确认通过后放行。',
      '返回 not_confirmed 时先不要调用其他工作工具，按 message 调整后重新调用本工具。',
      '普通问答、讨论，或当前会话为完全权限 / 自动审查（以及其它免确认预设）时，不要调用。',
    ].join(''),
    parameters: confirmParameters,
    output: {
      schema: replySchema,
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    host: 'independent',
    async execute(args, exec) {
      const agent = exec.agent
      const session = agent?.session
      if (agent === undefined || session === undefined) {
        return toolReply('unavailable', '没有可用的会话，不能发起理解确认。不要调用其他工作工具。')
      }
      if (isFullAccess(session)) {
        clearSession(agent.id)
        return toolReply('skipped_full_access', '当前会话的权限预设跳过了理解确认：不触发，直接继续。')
      }

      const doing = stringField(args?.doing)
      const deliverable = stringField(args?.deliverable)
      const stopping = stringField(args?.stopping)
      const uncertain = stringField(args?.not_doing_or_uncertain)
      if (!doing || !deliverable || !stopping || !uncertain) {
        blocked.set(agent.id, { kind: 'blocked' })
        return toolReply('bad_arguments', '四个复述字段都必须是非空文字：doing、deliverable、stopping、not_doing_or_uncertain。修正后再调用。')
      }

      blocked.set(agent.id, { kind: 'awaiting' })
      try {
        const detail = [
          `**要做什么**：${doing}`,
          `**交付什么**：${deliverable}`,
          `**做到哪里停**：${stopping}`,
          `**不做什么 / 仍不确定**：${uncertain}`,
        ].join('\n\n')
        const result = await ctx.userQuestions.ask({
          questions: [{
            id: CONFIRM_QUESTION_ID,
            header: '理解确认',
            question: '以下是我按自己的理解重新写的要求，请确认：',
            detail,
            options: [
              { label: CONFIRM_LABEL, description: '确认无误，按这份理解开始。' },
              { label: REVISE_LABEL, description: '有补充或要改：请在下方输入框里写清楚。' },
              { label: STOP_LABEL, description: '不要按这份理解做，停下。' },
            ],
          }],
          agent,
          signal: exec.signal,
        })
        if (isFullAccess(session)) {
          clearSession(agent.id)
          return toolReply('skipped_full_access', '等待确认期间会话切到了免确认的权限预设：不再需要确认，直接继续。')
        }
        const answer = readUserAnswer(result, CONFIRM_QUESTION_ID)
        if (isCleanSelection(answer, CONFIRM_LABEL)) {
          blocked.delete(agent.id)
          return toolReply('confirmed', '用户已明确确认这份理解。可以开始主任务；这份确认只对本次理解有效，后续补充、更正或改口需要重新确认。', replyJson(answer))
        }
        blocked.set(agent.id, { kind: 'blocked' })
        const stopped = answer.selected.includes(STOP_LABEL)
        return toolReply(
          'not_confirmed',
          stopped
            ? '用户选择先不做。不要调用其他工作工具；停下并回应用户。'
            : '用户没有确认这份理解（可能要求修改或补充）。先不要调用其他工作工具；把用户回复并进新版复述后，再次调用 discipline_confirm。',
          replyJson(answer),
        )
      } catch (error) {
        blocked.delete(agent.id)
        const code = error && typeof error === 'object' ? error.code : undefined
        if (code === 'DELEGATED_CALLER') {
          return toolReply('unavailable_subagent', '当前是子会话，不能向用户弹确认。不要反复调用本工具；按主任务继续。')
        }
        const detail = error instanceof Error ? error.message : String(error)
        if (exec.signal?.aborted !== true) blocked.set(agent.id, { kind: 'blocked' })
        return toolReply('ask_failed', `没能完成用户确认（${detail}）。现在不要调用其他工作工具；可以说明情况并等待用户。`)
      }
    },
  }

  const extraTool = {
    name: EXTRA_TOOL,
    description: [
      '理解纪律的额外事项请示工具：主任务已经完成并交付后，如果还有一个真正值得做的额外事项，',
      '用它向用户提交一件具体的事（想做什么、为什么值得、大概要花多少），让用户批准或拒绝。',
      '只有返回 status="approved" 才做这一件，做完即停；其他额外事项要重新申请。',
      '同一轮被拒后不要换说法再申请。主任务没做完时不要调用；当前会话为完全权限 / 自动审查（以及其它免确认预设）时不要调用。',
    ].join(''),
    parameters: extraParameters,
    output: {
      schema: replySchema,
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    host: 'independent',
    async execute(args, exec) {
      const agent = exec.agent
      const session = agent?.session
      if (agent === undefined || session === undefined) {
        return toolReply('unavailable', '没有可用的会话，不能发起额外事项请示。')
      }
      if (isFullAccess(session)) {
        clearSession(agent.id)
        return toolReply('skipped_full_access', '当前会话的权限预设跳过了额外请示：直接按用户要求判断并继续。')
      }
      if (extraRejected.has(agent.id)) {
        return toolReply('rejected_this_turn', '本轮已经有一次额外事项被拒；同一轮不得换个说法再次申请。请停下。')
      }

      const what = stringField(args?.what)
      const why = stringField(args?.why)
      const cost = stringField(args?.cost)
      if (!what || !why || !cost) {
        return toolReply('bad_arguments', '三个字段都必须是非空文字：what、why、cost。修正后再调用。')
      }

      try {
        const detail = [
          `**想做什么**：${what}`,
          `**为什么值得**：${why}`,
          `**大概要花**：${cost}`,
        ].join('\n\n')
        const result = await ctx.userQuestions.ask({
          questions: [{
            id: EXTRA_QUESTION_ID,
            header: '额外事项',
            question: '以下是我额外想做的一件具体事项，请批准或拒绝：',
            detail,
            options: [
              { label: EXTRA_APPROVE_LABEL, description: '只批准这一件；做完即停。' },
              { label: EXTRA_REJECT_LABEL, description: '不做；同一轮不再申请。' },
            ],
          }],
          agent,
          signal: exec.signal,
        })
        if (isFullAccess(session)) {
          clearSession(agent.id)
          return toolReply('skipped_full_access', '等待答复期间会话切到了免确认的权限预设：不需要额外请示。')
        }
        const answer = readUserAnswer(result, EXTRA_QUESTION_ID)
        if (isCleanSelection(answer, EXTRA_APPROVE_LABEL)) {
          return toolReply('approved', '用户批准了这一件额外事项。只做这一件，做完即停；其他额外事项要重新申请。', replyJson(answer))
        }
        extraRejected.add(agent.id)
        return toolReply('not_approved', '用户没有批准这件额外事项。不要做；同一轮不再申请。主任务若已交付就停下。', replyJson(answer))
      } catch (error) {
        const code = error && typeof error === 'object' ? error.code : undefined
        if (code === 'DELEGATED_CALLER') {
          return toolReply('unavailable_subagent', '当前是子会话，不能向用户请示额外事项。不要反复调用本工具，也不要开始额外事项。')
        }
        extraRejected.add(agent.id)
        const detail = error instanceof Error ? error.message : String(error)
        return toolReply('ask_failed', `没能完成用户确认（${detail}）。不要开始额外事项；可以说明情况并等待用户。`)
      }
    },
  }

  ctx.tools.register(confirmTool)
  ctx.tools.register(extraTool)
}
