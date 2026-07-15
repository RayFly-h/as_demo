# atoms demo

> 用一句话，生成可运行的应用。

一个**多智能体（multi-agent）应用生成平台**：你用自然语言描述需求，平台内多个专职 AI agent 像一支软件团队一样协作——分流、规划、调研、架构、构建、验收——最终产出一个**可在浏览器实时预览、可增量迭代、可导出**的应用。

单机运行、文件式存储、无需数据库。

---

## 目录

- [核心亮点（从 Agent 出发）](#核心亮点从-agent-出发)
- [三种运行模式](#三种运行模式)
- [Skill 技能系统](#skill-技能系统)
- [系统架构](#系统架构)
- [Agent 协作机制](#agent-协作机制)
- [事件协议与前端](#事件协议与前端)
- [实现思路与关键取舍](#实现思路与关键取舍)
- [当前完成程度](#当前完成程度)
- [后续扩展规划与优先级](#后续扩展规划与优先级)
- [快速开始](#快速开始)
- [Linux 服务器部署（Nginx）](#linux-服务器部署nginx)
- [API 一览](#api-一览)
- [目录结构](#目录结构)

---

## 核心亮点（从 Agent 出发）

设计重心是**如何让多个 agent 可靠地协作产出可运行的软件**。以下亮点均已在代码中落地。

### 1. 六个专职 Agent，各司其职

| Agent | 角色 | 职责 | 产物 |
|---|---|---|---|
| 🧭 **Coordinator** | 需求分流与协调 | 澄清需求、评估复杂度、决定执行路线 | 路由决策 |
| 📋 **Planner** | 需求规划 | 把需求整理成结构化功能规格 | `brief.json` |
| 🔬 **Researcher** | 调研 | 联网调研、收集资料与竞品要点 | 调研摘要 |
| 🏗 **Architect** | 架构设计 | 定数据模型、接口与页面结构 | `blueprint.json` |
| ⚙️ **Builder** | 构建 | 根据规格生成与迭代应用代码 | `workspace/` 代码 |
| ✅ **Reviewer** | 验收 | 独立验收，发现问题并驱动修复 | `review.json` |

> 编排器（Orchestrator）是**确定性代码**，不是 LLM——只负责调度、循环、分支、并发，把"需要智能"的判断交给 agent。控制流可预测、可恢复。

### 2. 动态复杂度分流：该用几个 agent，Coordinator 说了算

```
Coordinator 分流
├── simple  → Builder → Reviewer                              （轻量：3 个 agent）
└── complex → Planner ∥ Researcher → Architect → Builder → Reviewer  （全链路：6 个 agent）
```

简单工具直接构建；复杂系统（平台/后台/多模块）走完整规划链路。判定标准写在 prompt 里，"拿不准时优先 complex"。

### 3. 结构化交接，不靠"读自然语言"

Agent 之间传 **JSON 契约**：Planner 出 `brief`、Architect 出 `blueprint`（下游唯一真相源）、Reviewer 出 `{verdict, issues, fix_brief}`。编排器直接读 `verdict` 字段判定返工，**不做脆弱的关键词匹配**。

### 4. 验收 → 自动修复闭环（Reviewer 与 Builder 分离）

生成代码的 agent 不给自己打分。Reviewer 独立、默认怀疑；判 `needs_fix` 时 Builder 按 `fix_brief` **补丁修复**再复审，最多 2 轮，超限如实保留问题不假装通过。

### 5. 并行 wave

无依赖的 Planner 与 Researcher 用 `asyncio.Queue` 合并事件**并发执行**，wall-clock 取最慢者。

### 6. 补丁优先的增量迭代

迭代时 Builder 输出**锚点补丁** `{file, anchor, replacement}`，成本随改动量而非文件大小增长，天然规避截断；不适用时自动回退全量重写。

### 7. 每个节点都有"结论"

对话区不刷代码，展示每个 agent 的结论（"判定为复杂任务""生成 3 个文件""验收发现 2 个问题"），过程可读。生成中用固定长度滚动窗口预览。

### 8. 全程可恢复

每个节点完成即写盘（`pipeline.json` 记录节点+状态+游标），崩溃或断连后从未完成节点继续。

### 9. 可暂停的确认点

Coordinator 判断信息不足、或研究模式"是否建站"处，编排器暂停写盘、弹窗确认，回答后从暂停点恢复。

### 10. Skill 技能系统：用户可扩展 Agent 能力

内置 + 用户上传的 Markdown 技能，**启用后动态注入对应 agent 的 prompt**，无需改代码即可定制生成行为。详见下节。

---

## 三种运行模式

| 模式 | Agent 构成 | 适用 |
|---|---|---|
| ⚙️ **开发模式** | 单 agent（Builder） | 快速生成简单页 / 原型 |
| 👥 **团队模式** | 全部 6 个 agent（按复杂度动态展开） | 完整应用 |
| 🔬 **深度研究模式** | Researcher → Builder | 联网调研出报告，可一键转网站 |

三种模式共用同一套编排引擎、事件协议与会话存储，只是 pipeline 不同。

---

## Skill 技能系统

Skill 是一段**声明式的 Markdown 规范**，启用后会注入到指定 agent 的 prompt，从而定制其生成行为。

### 文件格式（YAML frontmatter + Markdown 正文）

```markdown
---
id: my-skill              # 唯一标识（kebab-case）
name: 我的技能             # 展示名
description: 一句话说明     # 简介
agent: builder            # 作用的 agent
keywords: [记账, 图表]     # 命中用户需求时才生效；留空则无条件对该 agent 生效
---

# 我的技能

这里是 Markdown 正文，会作为 instructions 注入 agent prompt。
可以有标题、- 列表、**加粗** 等任意 Markdown。
```

### 内置技能（针对本系统 agent 精选）

| Skill | 作用 agent | 用途 |
|---|---|---|
| `local-first` 本地优先存储 | Builder | localStorage 持久化 + 导入导出 |
| `viz-charts` 图表可视化 | Builder | 原生 Canvas/SVG 图表，不引外部库 |
| `a11y-responsive` 无障碍与响应式 | Builder | 语义化 + 键盘可达 + 移动端 |
| `review-rigor` 严格验收清单 | Reviewer | 5 项逐条核查清单 |
| `measurable-specs` 可量化验收标准 | Planner | 功能加可测量验收条件 |

### 注入规则

- 只注入**该 agent 的、已启用的** skill。
- skill 有 `keywords` → 命中用户需求文本才注入；无 keywords → 无条件对该 agent 生效。
- 内置默认启用、不可删；用户上传的可开关、可删除。

### 安全约束

- 纯声明式文本，**不含可执行代码**。
- 文件 ≤ 64KB，正文 ≤ 8000 字符。
- id 格式校验、agent 白名单校验；用户 skill 不能覆盖内置。

内置技能在 `backend/skills_builtin/*.md`，用户上传存 `data/user_skills/*.md`，启停状态在 `data/skills_state.json`。

---

## 系统架构

```
┌───────────────────────────────────────────────────────────────┐
│                        前端 (Next.js)                           │
│  导航：首页 · 资源(应用画廊) · Skill 市场                        │
│  工作台 ┌──────────┬────────────┬─────────────┬─────────────┐  │
│         │ 历史侧栏  │ 对话区      │ 预览/文件/详细 │ AI 团队面板  │  │
│         └──────────┴────────────┴─────────────┴─────────────┘  │
│         弹窗：澄清/确认    顶栏：快照回滚 · 导出 zip             │
└───────────────────────────────┬───────────────────────────────┘
                                 │ SSE 事件流（版本化信封）
┌───────────────────────────────▼───────────────────────────────┐
│                        后端 (FastAPI)                           │
│  Orchestrator（确定性编排：节点循环 / 分流 / 并行 / 暂停 / 闭环）│
│  Agents  Prompts  Skills(md注入)  Files(多文件/补丁/快照)  Verify│
│  LLM 客户端（OpenAI 兼容流式，重试 + mock 降级）                 │
│  Store（文件式会话存储，替代数据库）                            │
└───────────────────────────────┬───────────────────────────────┘
                                 │
┌───────────────────────────────▼───────────────────────────────┐
│   data/sessions/{id}/  meta / pipeline / messages / artifacts   │
│                        workspace / snapshots / pending / answers │
│   data/user_skills/*.md   data/skills_state.json                │
└────────────────────────────────────────────────────────────────┘
```

**五条设计原则**：磁盘即状态 · 固定骨架+智能填空 · 控制流归代码判断归模型 · 结构化优先于自然语言 · 每步可恢复可回滚可审计。

---

## Agent 协作机制

以**团队模式 · 复杂任务**为例：

```
用户需求 → 🧭 Coordinator 分流
              ├─ 信息不足 → 弹窗澄清 → 重新分流
              └─ 需求确认门 → 弹窗确认 → 按复杂度展开
                    complex → [📋 Planner ∥ 🔬 Researcher]（并行 wave）
                                   → 🏗 Architect（读 brief+report 出 blueprint）
                                   → ⚙️ Builder（读 blueprint 生成多文件）
                                   → ✅ Reviewer 验收
                                        ├─ needs_fix → Builder 补丁修复 → 复审（最多2轮）
                                        └─ pass → 完成
```

---

## 事件协议与前端

后端通过 **SSE** 推送版本化事件信封 `{v, seq, session, type, payload}`，前端据此驱动全部 UI：

| 事件 | 驱动的 UI |
|---|---|
| `mode_selected` | AI 团队面板初始化（含各节点状态） |
| `agent_start` / `agent_done`(带 `conclusion`) | 团队面板状态 + 对话结论卡 |
| `delta` | 对话区滚动预览 |
| `file_write` | 文件树 + 代码查看 |
| `artifact` / `overview` | 详细面板 |
| `parallel_start` / `parallel_done` | 并行提示 |
| `verify` | 校验/验收结果 |
| `clarify` / `confirm` | **弹窗** |
| `preview_ready` | 预览 iframe |
| `snapshot` | 快照列表刷新 |
| `done` / `error` | 收尾 / 出错 |

前端主要视图：**首页**（输入+模式选择）、**资源**（应用画廊，卡片带实时预览缩略图）、**Skill 市场**、**工作台**（四区：历史 / 对话 / 预览·文件·详细 / AI 团队）。

---

## 实现思路与关键取舍

### 核心思路

1. **确定性编排 + LLM 判断分离**。控制流（循环、分支、并发、暂停）全部由 Python 代码掌控，LLM 只在"需要智能"的节点被调用。这是整个系统可预测、可恢复、可测试的根基——纯 prompt 编排（让一个大 agent 自由决定下一步）在多步骤软件生产里极易发散。

2. **固定骨架 + 智能填空**。不让 agent 从零搭技术栈，而是约定产物形态（单页 HTML / 多文件项目），agent 只填业务代码。牺牲一部分灵活性，换来极高的"可运行"成功率。

3. **结构化交接优先于自然语言**。agent 间用 JSON 契约、验收用结构化 verdict、迭代用锚点补丁。避免"让下游 agent 去理解上游的自然语言"这一最大的不确定性来源。

4. **磁盘即状态**。一会话一目录，所有状态（元数据、对话、代码、快照、技能）都落文件。换来零运维依赖、天然可恢复、易审计。

### 关键取舍

| 取舍 | 选择 | 理由 |
|---|---|---|
| 存储 | **文件系统**，不用数据库 | 单机+少用户场景，DB 是过度工程；文件目录天然隔离、易备份 |
| 运行时 | **静态多文件预览**，不起子进程/容器 | 真实子进程运行时（npm install / 端口池 / 沙箱隔离）成本高，对 Demo 收益有限，列为后续项 |
| 迭代 | **补丁优先**，大改回退全量 | 省 token、防截断，兼顾正确性 |
| 验收 | **结构化 verdict + 独立 Reviewer** | 关键词匹配脆弱；自评有偏差 |
| Skill | **声明式 Markdown 注入 prompt**，不执行代码 | 安全、易写、对 agent 行为立竿见影 |
| LLM | **OpenAI 兼容 + mock 降级** | 可切任意兼容供应商；无 key 也能跑通骨架 |
| 前端流式 | **rAF 批量刷新 + 只显示结论** | 上万条 delta 直接 setState 会卡死浏览器 |

---

## 当前完成程度

### ✅ 已完成

- **三种运行模式**：开发 / 团队 / 深度研究，团队模式按复杂度动态展开
- **六个专职 agent** + 确定性编排器（分流 / 并行 wave / 暂停恢复 / 验收修复闭环）
- **结构化交接**：brief / blueprint / review 三份 JSON 契约
- **多文件生成** + 静态预览（相对资源正确加载）
- **补丁式增量迭代** + 全量回退
- **快照与回滚**（每次迭代前自动快照，UI 可一键回滚）
- **确认点**：澄清 / 需求确认 / 建站确认（弹窗交互）
- **崩溃恢复**：节点级 checkpoint
- **会话历史**：列表、重新打开继续迭代
- **应用画廊（资源页）**：卡片带实时预览缩略图
- **Skill 系统**：5 个内置 + 用户上传 Markdown，动态注入 agent prompt，启停/删除
- **项目导出** zip
- **前端**：白底黑字简约 UI、首页、四区工作台、agent 状态面板、详细面板（各 agent 执行情况与结论）

### ⏳ 未做（有意留到后续）

- **真实运行时**：带后端/数据库的应用只做静态前端预览，未起真实子进程/容器运行
- **行为级验证**：验收是"结构+逻辑审查"，未做 Playwright 等真实点击测试（L3）
- **密钥管理**：生成应用若需第三方密钥（支付/OAuth），无加密存储与注入
- **多用户 / 鉴权 / 并发隔离**：面向单机单用户，无登录与租户隔离
- **模型分级**：全程单一模型，未按 agent 难度分配不同档位模型
- **可观察性**：有结构化事件与目录审计，无独立 trace / 指标面板

---

## 后续扩展规划与优先级

按「投入产出比 + 对核心价值的影响」排序：

### P0 — 真实运行时（最高优先）
让带后端/数据库的应用真正跑起来（本地子进程 + 端口池，或 E2B/容器沙箱）。这是从"生成前端"跨到"生成全栈可运行应用"的分水岭，也是行为级验证的前提。
**判断依据**：当前最大能力缺口，直接决定产品上限。

### P1 — 行为级验证（L3）
在真实运行实例上，用从 `brief.acceptance` 派生的 Playwright 断言做冒烟测试（点按钮→断言 DOM 变化）。把验收从"看代码"升级为"验行为"。
**判断依据**：依赖 P0；能显著提升产出可靠性，闭环 Reviewer 的判断。

### P2 — 模型分级 + 成本优化
按 agent 难度分配模型（分流/规划用快模型，架构/编码/验收用强模型），配合 prompt 缓存。
**判断依据**：团队模式 6 agent 成本与延迟偏高，分级性价比高，独立可做。

### P3 — 密钥管理 + 集成 agent
新增专职集成 agent（Stripe/OAuth/存储），密钥加密存储、运行时注入、永不进 prompt。
**判断依据**：面向"能变现的应用"，价值高但依赖 P0 运行时。

### P4 — 多用户与协作
登录鉴权、会话隔离、项目分享。
**判断依据**：从单机 Demo 走向服务化的必要项，但非核心能力，靠后。

### P5 — 可观察性与 Skill 市场增强
接入 trace/指标；Skill 支持版本、评分、一键分享，形成生态。
**判断依据**：锦上添花，规模化后再做。

---

## 快速开始

### 一键启动

```bash
cd loom
./start.sh
```

脚本会：释放端口 → 检查依赖（缺则自动安装）→ 重新打包前端 → 启动前后端。打开 **http://localhost:3000**。

### 手动启动

**后端**
```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env          # 填入 LLM_API_KEY
uvicorn app.main:app --port 8000
```

**前端**
```bash
cd frontend
npm install
cp .env.local.example .env.local
npm run build && npm run start   # 或开发模式 npm run dev
```

### LLM 配置（`backend/.env`）

OpenAI 兼容接口，默认 DeepSeek，可切通义等：

```bash
LLM_API_KEY=sk-xxx
LLM_BASE_URL=https://api.deepseek.com/v1
LLM_MODEL=deepseek-chat
```

> 未配置 `LLM_API_KEY` 时自动降级为 mock，可在无 key 环境跑通骨架。

---

## Linux 服务器部署（PM2）

方案：**服务器上装一次依赖 → PM2 托管前后端两个进程 → Nginx 反代**。
（venv / node_modules 是平台相关的编译产物，不要从本地 mac 拷贝，在服务器上装。）

以 Ubuntu/Debian、域名 `example.com`、部署目录 `/opt/atoms-demo` 为例。

### 1. 准备环境

```bash
sudo apt update
sudo apt install -y python3 python3-venv nginx
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm install -g pm2
```

### 2. 上传代码并装依赖 + 打包（在服务器执行）

```bash
sudo mkdir -p /opt/atoms-demo && sudo chown -R $USER /opt/atoms-demo
cd /opt/atoms-demo
# 上传/克隆项目到此目录（含 backend/ frontend/ ecosystem.config.js）

# 后端依赖
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env            # 编辑填入 LLM_API_KEY

# 前端依赖 + 生产构建
cd ../frontend
echo "NEXT_PUBLIC_API_BASE=https://example.com" > .env.local
npm install
npm run build
```

### 3. PM2 启动（前后端两个进程）

项目根目录已带 `ecosystem.config.js`，直接：

```bash
cd /opt/atoms-demo
pm2 start ecosystem.config.js
pm2 save                        # 保存进程列表
pm2 startup                     # 按提示执行输出的命令，开机自启
```

此时后端跑在 `127.0.0.1:8000`、前端在 `127.0.0.1:3000`。

常用命令：

```bash
pm2 status                      # 查看状态
pm2 logs                        # 看日志
pm2 restart all                 # 更新代码后重启
pm2 stop all                    # 停止
```

> 更新代码后：`cd frontend && npm run build`（若改了前端）→ `pm2 restart all`。

### 4. Nginx 反代

创建 `/etc/nginx/sites-available/atoms-demo`：

```nginx
server {
    listen 80;
    server_name example.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;

        # SSE 关键：关闭缓冲、拉长超时，否则流式生成会卡住/断开
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 3600s;
        proxy_set_header Connection "";
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/atoms-demo /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

### 5. HTTPS（推荐）

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d example.com
```

### 数据与备份

所有运行数据在 `data/`（会话、快照、用户 skill）。打包该目录即可备份；迁移复制过去即恢复。

> ⚠️ 本项目大量用 **SSE 长连接**，Nginx 对 `/api/` 必须 `proxy_buffering off` + 长 `proxy_read_timeout`（见上），否则会出现"生成时前端长时间无反应然后断开"。


## API 一览

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/health` | 健康检查 |
| GET | `/api/modes` | 模式列表（含各模式 agent 详情） |
| GET | `/api/agents` | 全部 agent 定义 |
| GET/POST | `/api/sessions` | 会话列表 / 创建会话 |
| GET | `/api/sessions/{id}` | 会话详情（meta + 消息 + pipeline + 文件） |
| GET | `/api/sessions/{id}/run` | **SSE** 驱动 pipeline |
| POST | `/api/sessions/{id}/iterate` | **SSE** 补丁式迭代 |
| POST | `/api/sessions/{id}/answer` | 提交确认点回答（恢复运行） |
| GET/POST | `/api/sessions/{id}/snapshots` · `/rollback/{rev}` | 快照列表 / 回滚 |
| GET | `/api/sessions/{id}/export` | 导出项目 zip |
| GET | `/api/preview/{id}/{path}` | 预览工作区文件（静态服务） |
| GET | `/api/skills` | 技能列表（内置 + 用户） |
| POST | `/api/skills` | 上传 Markdown 技能 |
| POST | `/api/skills/{id}/toggle` | 启用 / 停用 |
| DELETE | `/api/skills/{id}` | 删除用户技能 |

---

## 目录结构

```
loom/
├── backend/
│   ├── app/
│   │   ├── main.py          # FastAPI 入口 + 全部 API
│   │   ├── orchestrator.py  # 编排器：节点循环 / 分流 / 并行 / 闭环 / 迭代 / skill 注入
│   │   ├── agents.py        # 6 个 agent 定义
│   │   ├── pipelines.py     # 三种模式 pipeline + 动态展开
│   │   ├── prompts.py       # 各 agent prompt 模板
│   │   ├── skills.py        # Skill 解析(md) / 校验 / 启停 / prompt 注入
│   │   ├── llm.py           # OpenAI 兼容流式客户端
│   │   ├── store.py         # 文件式会话存储
│   │   ├── files.py         # 多文件解析 / 补丁 / 快照
│   │   ├── verify.py        # HTML 完整性 + JSON 解析
│   │   ├── events.py        # SSE 事件信封
│   │   └── config.py
│   ├── skills_builtin/*.md  # 内置技能
│   └── requirements.txt
├── frontend/
│   ├── app/page.tsx         # 主页面（首页/资源/skill/工作台 + 事件处理）
│   ├── components/          # Landing / Gallery / SkillMarket / Chat / AgentTasks /
│   │                        #   CenterPanel / HistorySidebar / Snapshots / ConfirmCard / Modal / Logo
│   └── lib/api.ts           # API + SSE 客户端
├── data/                    # 运行时数据（gitignore）：sessions / user_skills / skills_state.json
└── start.sh                 # 一键启动
```

---

<div align="center">
让多个 Agent 像一支团队一样，把想法织成可运行的应用。
</div>
