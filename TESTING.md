# 测试记录（2026-12-26）

> 这是作者的开发验证记录，不是用户手册。里面的 `.dsh-sandbox-test`、本机 desktop profile、用户点击等只属于作者当时的验证环境；从 GitHub 或插件市场安装时不需要照做。

环境：DSH 0.3.0-rc.5，Windows。临时沙盒使用工作区内的 `.dsh-sandbox-test` 作为 `DSH_HOME`（不是桌面的 `~/.dsh`），`headless` profile；另在桌面 profile 做过一次真实验证。两种环境先后都试过，最后一次代码状态见下文「规则正文搬入插件」。2026-12-28 宿主升级到 DSH 0.4.0-rc.1，兼容性检查与验证见第 5 节。

## 1. 单元测试：66 个用例，66/66 通过

```text
node understanding-discipline-plugin\tests\discipline.test.mjs   → 10 pass, 0 fail
node understanding-discipline-plugin\tests\extended.test.mjs     → 48 pass, 0 fail
node understanding-discipline-plugin\tests\stress.test.mjs       → 8 pass, 0 fail
```

（`node --test ...` 在本机沙盒下会因 Node 测试运行器要 spawn 子进程而 EPERM，所以改为直接 `node 文件` 在单进程里跑。）

覆盖类别：

1. **注册与契约**：两个工具、一个守卫、提示段；`host: independent`；参数 schema 的 required/additionalProperties；工具描述。
2. **提示段**：普通权限注入完整规则，含“后续对已交付内容的补充/更正/改口也要重新确认”；完全权限/自动审查注入只保留「先读字面」「主任务」的精简文本（不含确认说明）；无 context、无 session 返回空；从普通切完全再切回；权限读取失败走普通。
3. **确认等待门**：等待期间各类工作工具被拦；只有 `discipline_confirm` / `ask_user_question` 放行；拒绝是字符串原因不是异常；没有 agent / 初始无状态时不拦。
4. **确认结果**：干净确认；带自定义文本、重复选中、确认+修改、确认+先不做、错误问题 id、空 answers、缺字段答案、非数组 selected；拒绝、先不做、bad_arguments。
5. **失败路径**：用户提问抛错、用户取消（aborted）、子会话 `DELEGATED_CALLER`；确认抛错时保持拦截、取消时不残留拦截、子会话不被卡死。
6. **状态清理 / 隔离**：`turn-stopping`、`agent/disposed` 清掉拦截；只影响对应会话；两个插件实例互不影响；成功确认不会清掉“本轮额外已拒”的回归。
7. **权限感知**：默认只认 `danger-full-access`；`custom`、空值、大小写/空白变体不算；可配置额外 full-access 预设（含 `auto`）；非法/空配置回退默认；另一会话的完全权限不影响本会话；切权限立即解除等待门。
8. **额外请示**：批准；带自定义文本不算批准；错误 id/空答案/同时选两项；同轮被拒后再申请被挡；下一轮可再申请；批准后可再申请下一件；完全权限清掉先前拒绝；ask 失败记本轮拒绝；非法参数不挡普通工作。
9. **随机/模糊**：13 类非法 confirm 参数（null/数字/布尔/数组/Symbol/函数/null-prototype 对象等）不抛错也不误弹；18 种畸形 answer 形状不会变成同意；13 种奇怪权限值不触发完全权限；60 次随机确认结果序列结束后 turn-stopping 一定解锁；非法 extra 参数；无效 agent；等待中 extra 也被拦。
10. **自动审查例外**：默认 `auto` 不算完全权限；把 `auto` 加进 `fullAccessPresets` 后，`auto` 下为精简文本，切回普通权限后恢复完整规则。
11. **确认卡排版**：`discipline_confirm` 的 `question` 只保留短标题，四段复述放在默认展开的 `detail`；`discipline_extra_request` 的 what/why/cost 同样在 `detail`。测试断言待确认内容不出现在短标题里，并限制标题/选项说明长度（不依赖三行标题预览与两行选项说明）；确认成功文案也说明后续补充、更正或改口需重新确认。

### 加测时发现并修掉的问题

- **额外拒绝被确认成功顺手清掉**：`clearSession` 同时清 `blocked` 与 `extraRejected`，同轮成功 confirm 会把先前已经拒绝过的 extra 重新放行 → 已分开清理，并加回归用例。
- **完全权限的 extra 没清旧拒绝**：先拒绝、再切完全权限、再切回普通权限，旧拒绝还在 → 完全权限分支现在也清状态。
- **确认提问失败后拦截消失（fail-open）**：原来 catch 里清掉拦截，与返回文案“现在不要调用其他工作工具”不一致。现在非 abort 的普通失败会保持 blocked；用户取消不残留 blocked；子会话的 `DELEGATED_CALLER` 返 `unavailable_subagent`，不给它 blocked，避免子会话被卡死。
- **答案 id 不匹配时会退回取第一条答案**，可能误把错误答案当确认 → 现在必须 id 对上。
- **额外请示 ask 失败后可以无限重试** → 现在会记一次本轮拒绝，后续直接 `rejected_this_turn`。

## 2. 临时沙盒里真实 DSH loader 的烟囱测试

在临时 `DSH_HOME` 的 `headless` profile 里，通过 `--patch` 把插件（以及后来加的 auto-review 插件）加入；用 `smoke-wrapper.js` 在 `apply` 后确认工具存在，并在 `agent/pre-step` 读权限、组装系统提示、检查文本标记。**没有改当前 desktop profile 的安装状态。**

最终（规则正文搬进插件后）的实测结果：

```text
workspace-write:   full-discipline=true   core-only=false
danger-full-access: full-discipline=false core-only=true
auto:              full-discipline=false core-only=true
```

对应日志（每种模式都以 `MISSING_CREDENTIAL` 停在模型调用前，这是临时沙盒没有 LLM key，不是插件错误）：

```text
[smoke] apply start
[smoke] confirm=true
[smoke] extra=true
[smoke] apply end
[smoke] agent-created preset=workspace-write
[smoke] pre-step preset=workspace-write full-discipline=true core-only=false

[smoke] pre-step preset=danger-full-access full-discipline=false core-only=true
[smoke] pre-step preset=auto full-discipline=false core-only=true
```

已验证：插件在真实 loader 中激活，`discipline_confirm` 和 `discipline_extra_request` 注册成功；`ctx.permissionPresets.current(session)` 在 `agent/pre-step` 分别读到三种预设；普通权限注入完整规则，完全权限/auto 注入的精简文本只有「先读字面」/「主任务」内容。`agent/created` 时仍是 `workspace-write`，到 `agent/pre-step` 才变成 `danger-full-access` —— 必须每次现读，不能只读一次缓存。

## 3. 安装到当前 desktop profile 后的真实验证

- 用 `plugin_manager install_bundle` 装了工作区里的 `understanding-discipline-plugin`：返回 `stage: enable`、`enabled: true`、`changed: true`、`application: applied`、`version: 0.1.0`、`warnings: []`。
- 当前 desktop profile 的 `package.json` 已多出 `@local/dsh-understanding-discipline` 的本地链接依赖，bundle 列表也包含它（第 18 行）；旧 `cordis.patch.yml` 未改。
- 本会话实时收到了提示段和两个工具 schema；`cordis_inspect Tool.listTools` 也列出了 `discipline_confirm` 和 `discipline_extra_request`。
- **真实确认已走通一次**：安装后调用 `discipline_confirm` 提交“安装后只读检查”的四段复述，用户点选「确认，按这个理解做」，工具返回 `status: confirmed`，随后继续调用只读检查工具成功。
- 后续修改（`auto` 例外、规则正文搬入插件）都用 `plugin_manager set_plugin` 重载返回 `application: applied`；最后一次系统提示显示「replaces the earlier instructions from understanding-discipline:guide」并给出新的完整「理解纪律」正文。

## 4. 后续变化：auto 例外、规则正文搬入插件

- `cordis.patch.yml` 的 `config.fullAccessPresets` 已设为 `[danger-full-access, auto]`（代码在没配置时只兜底 `danger-full-access`）。
- `index.js` 现在自带 `DISCIPLINE_TEXT`（普通权限注入的完整「理解纪律」正文）和 `FULL_ACCESS_TEXT`（完全权限/自动审查下只保留「先读字面」「先按用户要求完成并交付主任务」等非抉择规则，不出现确认工具调用说明）。
- 工作区 `AGENTS.md` 的「理解纪律」整段已删除，只留一句“规则正文由 understanding-discipline 插件注入”的指针；时间纪律未动。`AGENTS.md` 不再和插件各存一份规则。
- 说明文档（README/README.en/README.zh/locale）改为“插件自带规则并自动注入、不用改 AGENTS.md”；测试改成验证完整规则与完全权限精简文本。
- 后续全文复查又同步了残留措辞：示例里的旧用词统一改成「物品」并补了“摆图→交给专门程序→误读不动”的因果；删掉了没有上下文的额度说法；工具说明、skipped 文案和代码注释不再只写“完全权限”，同时覆盖“自动审查”等免确认预设。
- 按用户要求加入“后续补充/更正/改口也要重新确认”一条，并在 README 末尾加“本版不是强制执行、靠模型自觉”的免责声明；补对应断言后 **66/66 通过（10 + 48 + 8）**。

## 仍没真实验证到的

- 拒绝额外请示、完全权限切换这些分支仍只在 mock 单测里覆盖，尚未在桌面 Web UI 中逐一点过（确认/拒绝/修改三支已在 0.4.0-rc.1 实测，见第 6 节）。
- 尚未重启桌面程序再确认安装持久化（profile 的 package.json 与 bundle 列表已经写入）。
- 完全权限/自动审查下两个工具仍留在工具表里，但规则文本要求不要调用；即使被调用也直接返回 `skipped_full_access`，不拦不问。
- 没有长度上限校验：很大的复述文本会照原样塞进问题里。

## 5. 2026-12-28：DSH 0.4.0-rc.1 兼容更新

- DSH 升级到 0.4.0-rc.1 后，插件原来的 `engines.dsh: ^0.3.0-rc.5` 被判为 `incompatible-version`，bundle 被跳过。对照 0.4 升级指南（v0.4.0-alpha.1 / alpha.2 / alpha.3）核对：本插件只用 `tools.guard/register`、`systemPrompt.section`、`userQuestions.ask`、`permissionPresets.current`、`agent/turn-stopping`、`agent/disposed`，没有需要迁移的接口项。
- 将 `engines.dsh` 改为 `^0.3.0-rc.5 || ^0.4.0-rc.1`，插件版本升到 0.1.1。`plugin_manager set_bundle`（`@local/dsh-understanding-discipline`）返回 `application: applied`；随后本会话出现 `discipline_confirm` / `discipline_extra_request` 的工具 schema，`cordis_inspect` 的 Config 也能看到 `include:understanding-discipline` 条目。
- 语法检查通过；三组测试 66/66（10 + 48 + 8）通过。
- 2026-12-28 已在 0.4.0-rc.1 下实测确认、拒绝、修改三条真实分支，记录见第 6 节；系统提示注入后的自然对话行为仍未单独验证。

## 6. 2026-12-28：DSH 0.4.0-rc.1 真实确认分支实测

环境：DSH 0.4.0-rc.1，desktop profile，桌面 Web UI。

- 确认：`discipline_confirm` 返回 `status: confirmed`（用户选「确认，按这个理解做」）。
- 拒绝：返回 `status: not_confirmed`（用户选「先不做」）；随后尝试写工作区文件，被 `tools.guard` 拦住。
- 修改：第一张卡返回 `status: not_confirmed`（用户选择补充/修改并给出新增要求）；把新增要求并入新版复述后，第二张卡确认通过，返回 `status: confirmed`。
- 仍未验证：系统提示注入后的自然对话行为；拒绝额外请示、完全权限/自动审查切换等桌面 UI 分支。
