---
id: a11y-responsive
name: 无障碍与响应式
description: 保证键盘可达、语义化、移动端友好
agent: builder
keywords: [响应式, 移动端, 无障碍, 适配, 手机, 可访问, 键盘]
---

# 无障碍与响应式

生成界面时保证可访问性与响应式：

- 用语义化标签（`header/main/nav/button/label`），交互元素用 `button` 而非 `div`。
- 表单控件都有关联 `label`；图标按钮加 `aria-label`。
- 支持键盘操作：可聚焦、Enter/Space 可触发、focus 有可见样式。
- 用相对单位与 flex/grid + 媒体查询，窄屏（<640px）单列布局不横向滚动。
- 文字与背景对比度不低于 **4.5:1**。
