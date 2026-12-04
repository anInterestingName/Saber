# CLAUDE.md

本文件适用于 Saber（SpringBlade 官方 Vue 3 管理端）的 Claude Code 协作者。**仓库唯一权威工程规范位于根目录 [`AGENTS.md`](AGENTS.md)**；在执行任何设计、编码、样式调整或文档同步前，必须先完整阅读并严格遵守 `AGENTS.md`。

## 核心技术基线

- **技术栈**：Vue 3.5（`<script setup lang="ts">` + Composition API）、TypeScript、Vite 5、Element Plus、Vue Router 4、Pinia 4、Axios、vue-i18n、Sass。
- **已移除依赖**：`@smallwei/avue`、`avue-plugin-*`、`vuex`、`src/option/` 及旧 CRUD mixin 已彻底移除，**严禁重新引入或照搬历史 Avue/Vuex 写法**。
- **界面骨架与样式硬约束**（详见 `AGENTS.md` 第 6 节、第 8 节）：
  - 路由页外层统一使用 `<page-container layout="workspace | content | immersive">` 并登记到 `scripts/style-audit.config.mjs` 的 `pageLayouts`；模块内嵌子组件放在 `src/views/{module}/components/`。
  - 弹窗使用 `FormDialog` / `AppDialog`，抽屉使用 `DetailDrawer`，并统一使用语义尺寸档位；详情键值使用 `DetailSection` + `FieldValue`（结构化数据加 `mono`）。
  - 所有颜色、间距、圆角、阴影、字体族与字号统一引用 `src/styles/theme/tokens.scss` 中的 `--saber-*` 或 Element Plus 语义变量。

## 必跑验证门禁（`pnpm`）

```bash
pnpm run type-check    # vue-tsc + tsc 类型检查（改动 .ts / .vue 必跑）
pnpm run style-audit   # 样式与页面骨架静态审计 UI001~UI014（改动 .vue / .scss / .ts 必跑）
pnpm run build:prod    # 生产构建检查（改动共享组件、全局样式、路由或配置时必跑）
pnpm run test:session  # 会话与登录单元测试
pnpm run test:oidc     # OIDC PKCE 单元测试
```

---

## Agent skills

### Issue tracker

Issues are tracked as local markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five canonical triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`GLOSSARY.md` at root, ADRs in `docs/adr/`). See `docs/agents/domain.md`.
