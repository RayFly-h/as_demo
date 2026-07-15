# Loom · 技术方案

> 自然语言驱动的应用生成平台。用户描述需求，平台内多个专职 agent 协作，产出一个
> **在本地可运行、可交互迭代**的应用。
>
> 部署前提：**单机、少量用户、无外部数据库**。所有状态以文件形式落盘，一个会话对应
> 磁盘上一个独立目录。本方案为该前提量身设计，不做为规模化预留的过度工程。

---

## 1. 定位与边界

**输入**：一句自然语言需求。
**输出**：一个可在浏览器预览、可继续对话修改的应用（三档形态见 §4）。

**核心能力主张**：
1. 多 agent 分工协作，而非单个大 prompt。
2. 生成物**真的能跑**——带前后端的项目在本地子进程中启动，给出可访问的预览地址，而不仅是把一段 HTML 塞进 iframe。
3. **增量迭代**——用户后续的"把按钮改成蓝色"通过精确补丁应用，不整文件重写。

**明确不做（当前阶段）**：多租户隔离、水平扩展、外部数据库、云部署、支付/OAuth 集成、强安全沙箱。这些等有真实用户再补。

---

## 2. 设计原则

1. **磁盘即状态**：不引入 DB / 缓存中间件。会话的一切（元数据、对话、代码、快照）都在它自己的目录里。进程重启后从目录恢复。
2. **固定骨架 + 智能填空**：平台预置项目模板，agent 只在确定的技术框架内写业务代码，不从零搭栈。这是生成成功率的根本保障。
3. **控制流归代码，判断归模型**：循环、分支、并发由编排器确定性掌控；agent 只负责需要智能的节点。
4. **结构化交接**：agent 之间、验收结论、迭代补丁，一律用 JSON schema，不靠解析自然语言。
5. **改动量决定成本**：小改走补丁，成本与改动大小成正比，而非与文件大小成正比。
6. **每步可恢复、可回滚**：每个 agent 节点完成即写盘；每次迭代前对工作区做快照。

---

## 3. 目录布局（替代数据库）

全部状态落在 `data/sessions/` 下，一会话一目录：

```
data/
  sessions/
    {session_id}/
      meta.json          # 会话元数据:标题、创建时间、当前阶段、DAG 游标、产物形态
      pipeline.json      # 本次运行的 agent 执行计划(节点列表 + 完成状态)
      messages.json      # 结构化对话历史
      artifacts/         # 各 agent 的结构化产物
        brief.json       #   需求规格(Planner 产出)
        blueprint.json   #   架构规格(Architect 产出)
        review.json      #   验收裁决(Reviewer 产出)
      workspace/         # 生成的应用代码(Builder 的工作区)
        ...              #   例如 Next.js 项目文件
      snapshots/         # 迭代前的工作区快照(替代版本控制)
        rev-001/
        rev-002/
      runtime.json       # 运行时信息:分配的端口、子进程 pid、预览 URL
      secrets.env        # 用户提供的密钥(gitignore,永不进 prompt)
```

**关键收益**：workspace 路径由 `session_id` 唯一派生，会话之间天然隔离，不存在共享可变状态，也就没有并发串写问题。

---

## 4. 三档产物形态

编排器先判定形态，不同形态走不同的运行与验证路径：

| 形态 | 适用 | 运行方式 | 验证方式 |
|---|---|---|---|
| `document` | 报告、方案、说明书 | 直接渲染 Markdown | 结构完整性 |
| `single_page` | 计算器、待办等单页交互原型 | 前端 iframe 内联渲染 | 静态闭合 + headless 加载 |
| `web_app` | 带路由/后端/数据的完整应用 | **本地子进程启动 dev server** | 加载成功 + 行为冒烟 |

`web_app` 是本项目相对"HTML 生成器"的实质区别，也是复杂度所在。

---

## 5. Agent 角色

采用**功能化命名**，共 6 个专职 agent + 1 个编排器（编排器是代码，不是 LLM）。

| 角色 | 职责 | 输出 |
|---|---|---|
| **Coordinator** | 需求分流、复杂度评估、澄清提问、路由决策、全局协调 | 路由决策 |
| **Planner** | 把模糊需求澄清并展开为结构化需求规格（功能清单/用户故事/验收标准） | `brief.json` |
| **Researcher** | （需要时）联网调研、竞品/资料收集 | 调研摘要 |
| **Architect** | 定数据模型、接口、路由、依赖清单——下游唯一真相源 | `blueprint.json` |
| **Builder** | 按规格生成/迭代应用代码 | `workspace/` 代码 |
| **Reviewer** | 独立验收：结构化裁决 + 冒烟测试。与 Builder 分离，默认怀疑 | `review.json` |

分层：

```
编排        Orchestrator(代码)
理解/设计    Planner → Architect   (Researcher 按需并行)
构建        Builder
质量        Reviewer
```

**设计要点**：验收者（Reviewer）与构建者（Builder）严格分离——生成代码的 agent 不给自己打分，消除自评偏差。

---

## 5A. 三种运行模式（用户自选）

发起对话时用户选择一种模式，对应复杂度由低到高。每种模式本质是一条预定义的 agent
执行计划（pipeline）。模式决定激活哪些 agent、如何编排。

| 模式 | Agent 构成 | 适用 | 执行计划 |
|---|---|---|---|
| **开发模式** | 单 agent（Builder） | 快、省，简单页 / 原型 | `Builder → 验证` |
| **团队模式** | 多 agent 协同 | 完整应用 | `Coordinator 分流 → Planner →(Researcher 并行)→ Architect → Builder → Reviewer` |
| **深度研究模式** | Researcher 为主 + 可选建站 | 调研报告，可一键转网站 | `Researcher(联网)→ 报告 →(确认点)→ Builder 转页面` |

pipeline 定义（伪代码）：

```python
PIPELINES = {
    "dev": [
        Node("builder", output="code"),
    ],
    "team": [
        Node("coordinator", output="route", kind="triage"),
        # 分流后由编排器按复杂度动态展开为:
        #   simple  → [builder, reviewer]
        #   complex → [planner ∥ researcher, architect, builder, reviewer]
    ],
    "research": [
        Node("researcher", output="report"),
        Node("builder", output="code", input_from="report", gate=True),  # gate=确认点
    ],
}
```

- **开发模式**：跳过分流与规划，Builder 直接构建，最快。
- **团队模式**：Coordinator 先分流（澄清 + 复杂度评估），再动态展开后续节点。简单需求也走精简链路，复杂需求才全量展开。
- **深度研究模式**：先出报告，在"是否转为网站"处卡一个确认点（`gate`），用户确认后 Builder 才建站。

三种模式共用同一套编排引擎、事件协议与会话目录结构，只是 pipeline 不同。

---

## 6. 编排流程

```mermaid
flowchart TB
    U[用户需求] --> INTENT[确定性意图预判]
    INTENT --> CO[Coordinator 分流]
    CO -->|信息不足| CLAR[结构化澄清卡]
    CLAR --> CO
    CO -->|确认门| CONFIRM[需求确认卡]
    CONFIRM --> ROUTE{复杂度}
    ROUTE -->|simple| BUILD[Builder 直接构建]
    ROUTE -->|complex| PL[Planner 需求规格]
    PL -.并行.-> RS[Researcher 调研]
    PL --> AR[Architect 架构规格]
    RS --> AR
    AR --> BUILD
    BUILD --> RUN[本地运行时启动]
    RUN --> VERIFY[分级验证]
    VERIFY --> RV[Reviewer 验收]
    RV -->|需修复,最多2轮| BUILD
    RV -->|通过| DONE[完成 + 写盘]
```

### 6.1 双层意图判定

- **第一层（确定性规则）**：正则/关键词快速判定产物形态、复杂度、是否需要调研。作用是**防路由漂移**——同一句话不会因模型随机性被路由到不同分支。
- **第二层（Coordinator 语义分流）**：处理规则覆盖不到的语义模糊，并决定是否需要向用户澄清。

### 6.2 需求确认门

即使需求已清晰，也保留一次显式确认卡（"我的理解是 X，产物形态 Y，是否开始？"）。这是产品决策，避免直接开工方向跑偏。用户确认后才启动构建 DAG。

### 6.3 并行与恢复

- Planner 与 Researcher 相互独立时并发执行，两者都完成后 Architect 才综合。
- 每个节点完成即写 `pipeline.json` + `meta.json`。进程中断后，按游标从**未完成的节点**继续，而非从头重跑。

---

## 7. Agent 间结构化 Contract

### 7.1 Planner → `brief.json`

```json
{
  "product_name": "string",
  "summary": "string",
  "features": [
    { "id": "f1", "title": "添加待办",
      "story": "作为用户,我可以添加一条待办",
      "acceptance": ["输入非空可提交", "提交后列表新增一项"] }
  ],
  "pages": ["home"],
  "non_goals": ["多人协作"]
}
```

### 7.2 Architect → `blueprint.json`（下游唯一真相源）

```json
{
  "template": "web_app",
  "entities": [
    { "name": "todo", "fields": [
      {"name":"id","type":"string"},
      {"name":"title","type":"string"},
      {"name":"done","type":"boolean"}] }
  ],
  "endpoints": [
    { "method":"POST", "path":"/api/todos",
      "in": {"title":"string"}, "out": {"id":"string"} }
  ],
  "views": [{ "path":"/", "renders":"TodoList", "uses":["GET /api/todos"] }]
}
```

### 7.3 Reviewer → `review.json`（结构化裁决，非关键词）

```json
{
  "verdict": "pass | needs_fix",
  "issues": [
    { "severity":"high", "location":"POST /api/todos",
      "problem":"title 为空返回 500",
      "evidence":"冒烟用例 #3 失败" }
  ],
  "fix_brief": "对 title 做非空校验,空值返回 400",
  "smoke": [{ "case":"添加一条待办", "passed": true }]
}
```

编排器直接读 `verdict` 字段判定是否返工——不做字符串匹配。

### 7.4 Builder 迭代 → 补丁（见 §9）

---

## 8. 本地运行时

`web_app` 形态在本机以子进程运行，是核心复杂度所在。

### 8.1 启动流程

```
1. 将模板 + Builder 生成的代码写入 workspace/
2. 分配端口(从 basePort 起递增,记入 runtime.json)
3. 安装依赖(首次): 在 workspace/ 执行包管理器安装
4. 启动 dev server 子进程,记录 pid + port
5. 轮询端口就绪后,回传预览 URL 给前端
6. 前端 iframe 指向该本地 URL
```

### 8.2 进程与端口治理（单机必修）

这是单机方案唯一要认真做的运维点，不能省：

- **端口分配**：每会话一个端口，登记在 `runtime.json`；进程表统一维护，避免端口冲突。
- **生命周期**：会话空闲超时或显式关闭 → `kill` 子进程、释放端口、更新 `runtime.json`。
- **上限保护**：同时运行的 dev server 设一个上限（如 N 个），超出时按 LRU 回收最久未用的，防止单机被拖垮。
- **孤儿清理**：启动时扫描 `runtime.json` 里的 pid，清理上次异常退出遗留的进程。

### 8.3 安全说明

本机直接运行生成代码，当前**不做强隔离**（自用 demo 可接受）。上线前的补强路径：容器化 / 受限用户 / 只读文件系统白名单。方案预留但不在当前阶段实现。

---

## 9. 增量迭代：补丁优先

### 9.1 动机

用户后续修改大多是局部的。整文件重写代价高、易被 token 上限截断、可能误伤无关代码。

### 9.2 机制

编排器先给迭代指令分类：

- **局部改动**（样式/文案/小逻辑）→ **补丁模式**，Builder 输出：
  ```json
  {
    "patches": [
      { "file":"app/page.tsx",
        "anchor":"className=\"bg-gray-500\"",
        "replacement":"className=\"bg-blue-500\"" }
    ],
    "note":"按钮改蓝"
  }
  ```
  后端应用补丁；`anchor` 必须在文件中唯一命中，否则拒绝并要求 Builder 补充上下文。

- **结构性改动**（加页面/改数据模型）→ 走 Architect 更新 `blueprint.json` → Builder 重生成受影响文件。

### 9.3 回滚

每次迭代前把 `workspace/` 复制到 `snapshots/rev-NNN/`。回滚即用某个快照覆盖 workspace。轻量、无需版本控制系统。

---

## 10. 分级验证

| 级别 | 手段 | 抓什么 | 适用形态 |
|---|---|---|---|
| L1 静态检查 | 字符串结构/标签配对 | 输出被截断、语法明显不完整 | single_page / web_app |
| L2 加载校验 | headless 加载 / dev server 启动成功 | 初始化报错、编译失败、依赖缺失 | 全部 |
| L3 行为冒烟 | 从 `brief.acceptance` 派生的断言在运行实例上真跑 | "点添加按钮真能加一条"这类行为正确性 | web_app |

验证失败 → 结构化错误交给 Builder 修复 → 复审。最多 2 轮，超限则如实告知用户"存在已知问题"，不假装通过。

---

## 11. 自愈与容错

| 层面 | 策略 |
|---|---|
| LLM 调用 | 限流/5xx/网络错误指数退避重试；密钥/余额类永久错误快速失败并给用户可读提示 |
| 工具调用 | 单次超时；相同调用重复超过阈值熔断；未知工具拒绝 |
| Agent 循环 | 工具轮次上限，防死循环 |
| 输出截断 | 补丁模式天然规避；全量生成时以结构完整性为入库门槛 |
| 验收循环 | 修复最多 2 轮，超限如实上报 |
| 状态 | 每节点写盘，可从中断点恢复 |

---

## 12. 密钥管理（轻量）

- 用户提供的密钥写入会话目录 `secrets.env`，`.gitignore` 排除。
- 运行时以环境变量注入子进程；**永不进入 prompt / LLM 上下文**。
- agent 只从 `blueprint.json` 得知"需要哪些密钥名"，不接触密钥值。

---

## 13. 技术栈

| 层 | 选型 | 说明 |
|---|---|---|
| 后端 | Python + FastAPI | 异步、SSE 流式友好 |
| 前端 | Next.js + Tailwind | 工作台 + iframe 预览 |
| 编排 | 自研 Orchestrator | 确定性 DAG，状态落盘 |
| 流式 | SSE + 版本化事件 | agent 过程实时推给前端 |
| 生成应用模板 | Next.js 全栈模板 | 前后端一体，一个子进程即可跑 |
| 存储 | 本地文件系统 | 无 DB，见 §3 |
| 运行时 | 本地子进程 + 端口池 | 见 §8 |
| LLM | 单一强模型 | demo 阶段不做分级 |

---

## 14. 事件协议（前后端实时通信）

后端通过 SSE 推送带版本号的结构化事件，前端据此渲染进度、澄清卡、预览、产物、
agent 任务状态。所有 UI 交互都由这一套事件流驱动。

```json
{ "v": 1, "seq": 7, "session": "...", "type": "<事件类型>", "payload": { } }
```

事件类型全集：

| 类型 | 触发时机 | payload 关键字段 | 驱动的 UI |
|---|---|---|---|
| `mode_selected` | 用户选定模式 | `mode`, `pipeline`(节点列表) | 初始化 agent 任务栏 |
| `agent_start` | 某 agent 节点开始 | `agent`, `node`, `role` | 任务栏该节点转"进行中" |
| `agent_done` | 某 agent 节点结束 | `agent`, `node`, `status`(done/failed/skipped) | 任务栏该节点转"完成/失败/跳过" |
| `delta` | LLM 流式输出 | `agent`, `text` | 对话区实时打字 |
| `tool_call` / `tool_result` | agent 调工具 | `tool`, `args` / `result`, `status` | 对话区工具调用轨迹 |
| `file_write` | Builder 写入文件 | `path`, `content`, `change`(new/modified) | 文件树 + 代码查看器,高亮变更 |
| `artifact` | 结构化产物就绪 | `name`(brief/blueprint/review), `data` | 概览面板 |
| `overview` | 进度/规格汇总更新 | `summary`, `features`, `stack`, `progress` | 概览面板 |
| `clarify` | 需要用户澄清 | `questions`[{id,question,type,options,allow_custom}] | 对话区确认卡(单选/多选/自定义) |
| `confirm` | 确认门(需求确认/是否建站/接受已知问题) | `purpose`, `summary`, `options` | 对话区确认卡 |
| `preview_ready` | 运行时就绪 | `url`, `port` | 预览面板 iframe |
| `verify` | 某级验证完成 | `level`(L1/L2/L3), `ok`, `errors` | 验证状态条 |
| `done` | 本轮完成 | `session`, `summary`, `files` | 收尾 |
| `error` | 出错 | `message`, `fatal` | 错误提示 |

**确认点的暂停/恢复**：编排器推 `clarify` / `confirm` 后**暂停 pipeline 并写盘**（当前
节点标记为 `waiting_input`），SSE 连接可断开。前端渲染确认卡，用户提交答案 → 前端 POST
回后端 → 编排器从暂停节点恢复，继续推事件。这是节点级 checkpoint（§6.3）的自然扩展。

---

## 14A. 前端工作台布局

三栏布局，全部由 §14 事件流驱动：

```
┌───────────────┬──────────────────────────┬─────────────────┐
│  对话区        │  中央面板 (Tab 切换)        │  Agent 任务栏     │
│               │  ┌─ 预览  文件  概览 ─┐     │                 │
│  · 用户消息    │  │                    │     │  ⚙ 模式: 团队    │
│  · agent 流式  │  │  预览: iframe       │     │                 │
│    输出(delta) │  │  文件: 树+代码查看   │     │  ✅ Coordinator  │
│  · 工具轨迹    │  │  概览: 需求/架构/进度 │     │  ✅ Planner      │
│  · 确认卡      │  │                    │     │  ⏳ Architect    │
│    (clarify/   │  └────────────────────┘     │  ⬜ Builder      │
│     confirm)   │                            │  ⬜ Reviewer     │
└───────────────┴──────────────────────────┴─────────────────┘
```

- **对话区**：消息流 + 内联确认卡。确认卡是可交互组件（单选/多选/输入框），不是纯文本。
- **中央面板**：三个 Tab。
  - *预览*：`preview_ready` 后 iframe 指向本地运行实例（或 single_page 内联渲染）。
  - *文件*：`file_write` 累积成文件树，点击看内容，标记本轮 new/modified。
  - *概览*：`artifact` + `overview` 渲染成"应用是什么 / 功能清单 / 技术架构 / 当前进度"。
- **Agent 任务栏**：`mode_selected` 初始化节点清单，`agent_start`/`agent_done` 驱动每个 agent 的实时状态（进行中 / 完成 / 失败 / 跳过），并显示当前模式。

---

## 15. 落地路线（按优先级）

| 阶段 | 目标 | 交付 |
|---|---|---|
| **M0** | 骨架跑通 | 目录布局、会话生命周期、SSE 事件、开发模式生成 `single_page` 并预览 |
| **M1** | 三模式 + 多 agent 编排 | 模式选择 + 三条 pipeline；团队模式 Coordinator 分流 + Planner/Architect/Builder DAG，状态落盘可恢复 |
| **M1.5** | 工作台 UI | 三栏布局：对话区(含确认卡) + 文件/概览面板 + agent 任务栏,全部接事件流 |
| **M2** | 本地运行时 | `web_app` 子进程启动 + 端口治理 + 预览 URL（本项目的核心地基） |
| **M3** | 迭代 + 验收 | 补丁式迭代 + 快照回滚；Reviewer 结构化裁决 + 分级验证 |
| **M4** | 打磨 | 深度研究模式建站确认点、密钥注入、错误体验、L3 冒烟完善 |

**关键判断**：M2 本地运行时是本项目区别于"HTML 生成器"的立身之本，也是 L3 行为验证的前提，是最该投入的部分。多 agent 编排相对成熟，不是瓶颈。

---

## 16. 目录（代码组织）

```
loom/
  backend/
    orchestrator/      # DAG 编排、节点调度、恢复
    agents/            # 各 agent 定义 + prompt
    runtime/           # 本地子进程 + 端口池管理
    store/             # 会话目录读写(替代 DB 层)
    verify/            # 三级验证
    patch/             # 补丁应用 + 快照
    llm/               # LLM 客户端 + 重试/熔断
    events/            # SSE 事件协议
    api/               # FastAPI 路由
    templates/         # 项目脚手架模板
  frontend/
    app/               # Next.js 页面
    components/        # 工作台、对话、预览、澄清卡
  data/
    sessions/          # 运行时会话目录(gitignore)
```
