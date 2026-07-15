---
id: local-first
name: 本地优先存储
description: 用 localStorage 做数据持久化，刷新不丢，附导入导出
agent: builder
keywords: [记账, 待办, 笔记, 清单, 收藏, 保存, 本地, 数据, 持久化]
---

# 本地优先存储

当应用需要保存用户数据时，遵循「本地优先」实践：

- 所有用户数据用 **localStorage** 持久化，key 用清晰前缀（如 `app:todos`）。
- 页面加载时读取并渲染已有数据；任何增删改后立即写回。
- 用单一状态对象 + `save()` / `load()` 两个函数集中管理，避免散落的读写。
- 提供「导出 JSON」和「导入 JSON」入口，方便用户备份与迁移。
- 写入前用 `try/catch` 兜底，避免超出配额时整页崩溃。
