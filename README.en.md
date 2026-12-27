# Understanding discipline

English | [中文](README.zh.md)

The plugin detail page follows the active DSH UI language: Chinese shows README.zh.md; English and other languages show this page (README.en.md).

> **In one sentence: a plugin for DeepSeek Harness (DSH) that makes the AI read your words literally — restate and confirm before acting; ask separately before doing optional extra work after the main task.**

## What is the understanding discipline?

Example: you have a picture with items laid out and want to hand it to a separate program that will rearrange them, so you tell the AI: "just hand this to it; do as little as possible." Here "you" is the AI and "it" is that separate program; "do as little as possible" means the AI should stay out of it, not that the items in the picture should not move. The AI instead hears "don't move the items" and invents an "optimize the item layout" task for itself. The wording was not unclear — it did not read literally and added its own goals.

The understanding discipline is a short set of rules for the AI:

1. Read the literal message first: subject, reference, scope, modifiers, deliverable.
2. For a new actionable request, restate it in plain words and get the user's confirmation. This also applies to any later addition, correction or change of direction to already delivered work: if action is needed, restate and confirm again; an earlier confirmation does not carry over.
3. Finish the main task first; optional extra work needs a separate request.
4. Under the session's Full access or Auto review preset, every gate that asks the user to choose, confirm, approve or clarify is skipped ("read literally" and "finish the main task first" still apply).

**The full rule text is below. The plugin carries it; you do not need to copy it into `AGENTS.md` (the workspace instruction file for the AI).**

## The built-in 「理解纪律」 text

Under normal permissions the plugin injects this text through the system prompt (the rule is written in Chinese):

```markdown
【理解纪律 · 前置提示词（先于一切查证与计算）】

**收到任何一条消息，先按字面读明白，再决定要不要思考、计算或调用工具。**

### 先读字面

- 读清主语是谁（用户、我、文件、程序、物品、数据），宾语和指代是谁（「它 / 这个 / 那个」指什么），以及「尽量 / 全部 / 直接 / 能不动就不动」这些词在修饰谁。
- 读清用户要做的动词和交付物：解释、提问、转交、调用工具、输出结果，还是优化？
- 读清范围和边界：哪些要做，哪些不要做，有没有否定或例外。
- 不要直接把上一轮的任务框架套到当前这句话上；等想明白了，再看可不可以套用。

### 新要求先复述，再用一次询问确认

- 用户提出新的、要动手的要求后，先用自己的话复述：**做什么、交付什么、做到什么程度就停、不做什么 / 仍不确定什么**。
- 接着调用 discipline_confirm 提交这份复述：doing = 做什么，deliverable = 交付什么，stopping = 做到哪里停，not_doing_or_uncertain = 不做什么或仍不确定什么。工具会向用户弹一次选择式询问。只有它返回 status="confirmed" 后才开始调用其他工作工具。已确认的范围不重复确认，已确认范围内的步骤也不反复问。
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

反例：用户有一张摆着物品的图，想请另一个专门程序重新摆一下，于是对 AI 说：「这个也直接交给它跑吧，你尽量能不动就不动。」这里「你」指我（AI）、「它」指那个专门程序；「不动」是让我少插手，不是让图里的物品少移动。
```

Under Full access or Auto review this shorter text replaces it — it keeps only "read literally" and "finish and deliver the main task first", and explicitly says not to call the two confirmation tools:

```markdown
【理解纪律 · 先读字面（完全权限 / 自动审查）】

**收到任何一条消息，先按字面读明白，再决定要不要思考、计算或调用工具。**

- 读清主语是谁（用户、我、文件、程序、物品、数据），宾语和指代是谁（「它 / 这个 / 那个」指什么），以及「尽量 / 全部 / 直接 / 能不动就不动」这些词在修饰谁。
- 读清用户要做的动词和交付物：解释、提问、转交、调用工具、输出结果，还是优化？
- 读清范围和边界：哪些要做，哪些不要做，有没有否定或例外。
- 不要直接把上一轮的任务框架套到当前这句话上；等想明白了，再看可不可以套用。

**先按用户要求的范围完成并交付主任务**；额外工作不是必须的，没有真正价值的额外想法就不做。

当前会话的「完全权限」或「自动审查」已经跳过了需要用户做选择、确认、批准或回答澄清的流程：不要调用 discipline_confirm 或 discipline_extra_request，不因不确定停下来问。
```

## What this plugin does

`@local/dsh-understanding-discipline` is a Host-only DSH plugin: it runs only on DSH's host side and uses DSH's built-in question cards. It does not decide how code should be written or decide for the user; it ships the 「理解纪律」 text above, injects it through the system prompt, and connects its two "human says yes" steps to interactive tools:

- `discipline_confirm` — before a new actionable request, submit a restatement and let the user choose confirm / revise / do not do it;
- `discipline_extra_request` — after the main task is delivered, ask about optional extra work one item at a time;
- a `tools.guard` guard — blocks other work tools while a confirmation is pending or after the user declined.

Ordinary Q&A is not interrupted. **The plugin itself makes no extra model calls, no network access and writes no state files**; state is memory-only. Useful against "it acted without understanding" and "it did lots of extra things after finishing"; it is not a code-safety reviewer. The rule text is owned by the plugin and auto-injected (under normal permissions) — the single source; it does not need to be copied from a workspace `AGENTS.md`, and does not rewrite one.

## The two tools

### `discipline_confirm`

For a **new actionable request** (or a change of scope), before calling other work tools, the model calls it with four required parts:

| Field | Meaning |
|---|---|
| `doing` | What it will do: the single action in the model's own words, including subject, scope and limits |
| `deliverable` | What the user gets: content, file, or result |
| `stopping` | What "done" means: the condition at which it stops |
| `not_doing_or_uncertain` | What it will not do, and what is still uncertain; write "无" if none |

The tool shows one ordinary DSH choice question via `ctx.userQuestions.ask` (same question cards as `ask_user_question`):

- **确认，按这个理解做** → returns `status: confirmed`; the gate opens.
- **不对，我要补充或修改** → returns `not_confirmed`; incorporate the reply into a new restatement and confirm again.
- **先不做** → returns `not_confirmed`; stop and answer the user.

The confirmation card's title is only one short sentence (in Chinese: 「以下是我按自己的理解重新写的要求，请确认：」); all four parts are placed in the card body (`detail`), open by default rather than hidden in the three-line title preview; very long text scrolls inside the card.

Behavior:

- While a question is pending (`awaiting`), and after a refusal or a request for changes (`blocked`), `tools.guard` blocks other work tools. Only `discipline_confirm` and `ask_user_question` remain usable. The same thing is not asked again; the state is cleared on `agent/turn-stopping` or agent disposal, so it cannot lock a session across turns.
- Only a **clean confirmation** counts: exactly the confirm option selected and no custom text. Confirm + extra text, duplicated selections, both options, an empty/incorrect answer, a wrong question id — none count.
- After a refusal, the model can revise its restatement and call the tool again; after confirmation the gate opens.
- `bad_arguments` (blank/non-string fields) also enters `blocked`; an ordinary `ask_failed` stays blocked; a user abort does not leave stale state; a subagent that cannot ask the user gets `unavailable_subagent` and is not frozen.
- After a successful confirmation the previous `blocked` state is cleared; later tool calls are not re-reviewed one by one (this is not a per-call ACL).

### `discipline_extra_request`

After the main task is completed and delivered, if there is one genuinely useful extra item, the model submits **one concrete item**:

| Field | Meaning |
|---|---|
| `what` | The one concrete extra thing it wants to do |
| `why` | Why it is worth doing; the concrete benefit |
| `cost` | Roughly what it costs: additional steps or tool calls |

The user gets one question — approve this one item, or not:

- Approved → `status: approved`. Do only that item, then stop; any further item needs another request.
- Not approved → `not_approved`. **No new/reworded request in the same turn** (the next call returns `rejected_this_turn`). The refusal clears on the next turn or when a no-confirmation preset (Full access / Auto review) is observed.
- Semantic limit: the plugin can only stop another request; "after approval do only that item" is enforced by the prompt and returned message. It cannot classify every following tool call as belonging to that item.

The `what` / `why` / `cost` fields of the extra-item card are likewise placed in the card body (`detail`), not hidden in the title.

## Full access and Auto review (permission sensing)

On **every prompt assembly** (`systemPrompt.section` text callback) and **every guarded call** (`tools.guard`), the plugin reads `ctx.permissionPresets.current(session)` — the session's live permission preset:

- **完全权限 / Full access** (built-in machine name `danger-full-access`) →
  - the complete discipline text is no longer injected; the short text that keeps only "read literally" and "finish and deliver the main task first" is injected instead (and tells the model not to call the two confirmation tools);
  - the guard lets every tool through and clears this session's transient gate;
  - both tools return `skipped_full_access` without asking.
- **自动审查 / Auto review** (machine name `auto`) → same. The bundled `cordis.patch.yml` adds `auto` to `fullAccessPresets`: auto-review's own per-tool safety review (from `@deepseek-ai/dsh-experimental-auto-review`) still runs; the understanding-discipline gates are skipped.
- Other presets, `custom`, or an unreadable permission state → the normal gated path (fail-safe).
- Switching presets mid-session takes effect live: the guard reads every time, the prompt updates on the next assembly. If the user switches to Full access or Auto review while a confirmation is pending, the guard opens immediately; the already-displayed question is not withdrawn automatically, and its state is cleaned up when it is answered or aborted.
- A subagent reads its own session's permission; it cannot ask the user, so `discipline_confirm` returns `unavailable_subagent` and lets the subagent continue.

Note: **Auto review is not part of this plugin**. The preset is provided by the official experimental bundle `@deepseek-ai/dsh-experimental-auto-review`, which must be installed/enabled separately before it appears in the permission selector. Without it, only the default Full access preset (`danger-full-access`) is exempt.

Plugin row config:

```yaml
- id: understanding-discipline
  name: '@local/dsh-understanding-discipline'
  config:
    fullAccessPresets:
      - danger-full-access
      - auto
```

With no config, the code fallback contains only `danger-full-access`. Non-string/empty-string entries are filtered out; if no valid entry remains, it falls back to the default.

## Install

Repository: <https://github.com/QL1Ylin/dsh-understanding-discipline>.

Install this directory as a DSH bundle: in the DSH **Plugins** page add a plugin and choose this directory (or the plugin directory you just cloned/downloaded from GitHub), or use `plugin_manager` `install_bundle` with the directory's absolute path as `target` from a session that has the required permission. A one-click plugin-market/plugin-page install does the same for you.

- Host version: DSH `0.4.0-rc.1` (`engines.dsh: ^0.3.0-rc.5 || ^0.4.0-rc.1`; 0.3.0-rc.5 and 0.4.0-rc.1 are both supported).
- No runtime dependencies, no build step; the entry is `index.js` (ESM) and `package.json` declares `dsh.bundle.patch`.
- After installation/reload, a new session (or the next prompt assembly) gets the full understanding discipline text (or the short Full access/Auto review text), and the tool list gains `discipline_confirm` and `discipline_extra_request`.
- Uninstall through the plugin page or `plugin_manager remove_bundle`. It does not modify your `AGENTS.md` or other plugins.

## Known limits

- **Semantics stay with the model**: the plugin cannot tell from text alone that "a new request began", "the restatement is complete", "the main task was delivered" or "this is an extra item". It supplies gates and prompt hints; the hard gate starts after the model calls `discipline_confirm` as instructed. If the model never calls it, no tool is blocked.
- **Not per-call safety review**: after a successful confirmation, individual tool calls are not reviewed. It does not classify command, path or network risk. Use Auto review for that.
- **A pending question is not withdrawn** if the preset switches to Full access or Auto review mid-ask; the guard opens immediately, but the question waits for an answer or cancellation and then cleans its state.
- **"Only that extra item"** is a prompt constraint, not a verifiable per-call whitelist.
- **Memory-only state**: lost on process restart or plugin hot reload; also cleared on turn end, agent disposal, or observing a no-confirmation preset.
- **No length limit**: very long restatement text is placed in the question card unchanged.
- **Subagents** cannot ask the user: `unavailable_subagent` and continue; whether a subagent follows the discipline is up to its task/prompt.
- It does not change sandbox, approval policy or permission preset; it writes no state files and makes no network calls.
- FAQ: no confirmation is shown under Auto review, but Auto review's own per-tool safety review still runs before every tool call.

## Verification (2026-12-26; updated 2026-12-28)

- Unit tests (`node:test` files run directly): **66/66 pass**. Covers registration/schema, full policy injection (including "follow-up additions/corrections/changes of direction need reconfirmation"), full-access text, await/refuse/revise/empty answers/wrong ids/malformed arguments, permission switches, cross-session isolation, turn cleanup, subagents, the Auto review exemption.
- Temporary sandbox `DSH_HOME` real headless load: both tools registered; `workspace-write` gets the full discipline text, while `danger-full-access` / `auto` get the short text without confirmation instructions.
- The author's validation environment (DSH 0.3.0-rc.5, Windows): after installing into a desktop profile, one real `discipline_confirm` call was made — the tester clicked "确认，按这个理解做" → returned `confirmed`. This is the author's validation record, not a step you need after downloading.
- 2026-12-28 compatibility update: checked against the DSH 0.4 upgrade guides; the plugin's `tools.guard/register`, `systemPrompt.section`, `userQuestions.ask`, `permissionPresets.current`, `agent/turn-stopping` and `agent/disposed` have no migration items. Version 0.1.1 remounted under DSH 0.4.0-rc.1, both tool schemas are registered, and 66/66 unit tests pass. On the same day, the confirm, reject, and revise branches were exercised in the desktop Web UI on DSH 0.4.0-rc.1: confirm returned `confirmed`; reject returned `not_confirmed`, after which the tool guard blocked the attempted write; revise first returned `not_confirmed`, and after folding the new requirement into a fresh restatement it was confirmed through a second card.
- Not yet verified: how reliably a real model chooses to call these tools in ordinary conversation; the desktop UI branches for rejecting an optional extra request and switching Full access/Auto review (still covered only by mock unit tests).

## Marketplace entry copy

The awesome-dsh-plugin list uses a single-line English description (`description.en` required, ends with a period); suggested category: `workflow`.

- **zh**: 给 DSH 加两道人工确认关：新的动手要求先复述再确认，主任务后的额外事项逐件请示；这两道关口在完全权限/自动审查下跳过。
- **en**: Adds two human-confirmation gates to DeepSeek Harness: a structured restatement and confirmation before a new actionable request, plus one-item approvals for optional extra work; both gates are skipped under Full access and Auto review.

## Repository and license

- Repository: <https://github.com/QL1Ylin/dsh-understanding-discipline>
- License: MIT (see `LICENSE`)
- `package.json` still keeps the local package name `@local/dsh-understanding-discipline` and `private: true`; it is not published to npm. This repository currently ships as source on GitHub.

## Key files

- `index.js` — Host plugin: `apply`, `inject`, two tools, guard, conditional prompt section.
- `cordis.patch.yml` — bundle patch; sets `fullAccessPresets: [danger-full-access, auto]`.
- `package.json` — package metadata (name, entry, `dsh.bundle`, engines, etc.).
- `locale/en.json`, `locale/zh.json` — Plugin Manager title and short description.
- `README.md` / `README.zh.md` / `README.en.md` — this guide (Chinese / Chinese copy / English).
- `icon.svg` — original icon.
- `LICENSE` — MIT license.
- `.gitignore` — Git ignore rules (`node_modules`, etc.).
- `tests/` — three unit-test suites and a harness.
- `TESTING.md` — test record and sandbox verification notes.

## Disclaimer: this version is not enforced

**This version depends on the model's cooperation.** Whether to call `discipline_confirm` first is up to the model; only after it is called does the plugin enter a pending/blocked state. If the model never calls it, the plugin does not detect a new task, does not open the question, and does not block other tools.

So this version **cannot guarantee** that confirmation always happens; it relies on the system prompt, the model following it, and user supervision. A truly enforced version that locks work tools at the start of every turn until confirmation is a future design, not part of this version.
