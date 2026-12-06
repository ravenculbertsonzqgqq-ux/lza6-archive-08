# CI/CD 流水线

GitHub Actions 实现的完整流水线：PR 质量门禁（含 E2E）→ develop 自动部署 staging（默认关闭）→ main 部署生产（GitHub Pages；`production` environment 当前未配置审批，push 即自动发布）。

## 流水线总览

```
┌────────────────────────────────────────────────────────────────────────┐
│                    ci.yml  (pull_request / 非 main 分支 push)            │
│                                                                        │
│  ┌───────────┐   ┌───────────┐   ┌───────────────┐   ┌──────────────┐  │
│  │  quality  │   │   build   │   │     test      │   │   security   │  │
│  │ eslint    │   │ npm ci    │   │ vitest run    │   │ npm audit    │  │
│  │ prettier  │   │ vite build│   │ --coverage    │   │ (runtime)    │  │
│  │ vue-tsc   │   │ → dist/   │   │ 阈值 90/90/80 │   │ gitleaks     │  │
│  └─────┬─────┘   └─────┬─────┘   └───────┬───────┘   └──────┬───────┘  │
│        └───────────────┴────────┬────────┘                  │          │
│                                 ▼                           │          │
│                       ┌──────────────────┐                  │          │
│                       │  notify (仅失败)  │◄─────────────────┘          │
│                       │  Slack webhook   │                             │
│                       └──────────────────┘                             │
│  另含 e2e job：vite preview + 自持 headless Chrome + 截图 artifact      │
└────────────────────────────────────────────────────────────────────────┘
          │ PR 合并到 develop                      │ PR 合并到 main
          ▼                                        ▼
┌──────────────────────────┐        ┌─────────────────────────────────────┐
│ deploy-staging.yml       │        │ deploy.yml                          │
│ push develop 自动触发     │        │ push main 触发                       │
│ build → rsync 到 staging │        │ build → environment: production     │
│ 主机（vars 开关控制）      │        │          └─ 人工审批 ─┐              │
└──────────────────────────┘        │ deploy-pages → GitHub Pages         │
                                    └─────────────────────────────────────┘
```

PR 本身即预览环境：`ci.yml` 的 build job 上传 `dist-<sha>` artifact，可在 Actions 页面下载后本地 `npx vite preview` 验收。

## 参数落位

| 模板占位符 | 本项目取值 |
|---|---|
| 语言 / 框架 | TypeScript + Vue 3 + Vite |
| CI/CD 平台 | GitHub Actions |
| 环境 | PR 预览（artifact）/ staging（develop）/ production（main） |
| 部署基础设施 | GitHub Pages（静态托管）；staging 为 rsync 通用模板 |
| 数据库 | 无（纯前端，数据源为外部 HTTP API） |

## Workflow 文件

| 文件 | 触发 | 职责 |
|---|---|---|
| `.github/workflows/ci.yml` | PR、非 main 分支 push、手动 | 质量、构建、测试、安全、E2E 五道门禁 + 失败通知 |
| `.github/workflows/deploy.yml` | push main、手动（可传 ref） | 生产部署 GitHub Pages，environment 审批后执行 |
| `.github/workflows/deploy-staging.yml` | push develop、手动 | staging 部署（rsync），由 `STAGING_ENABLED` 开关控制 |

E2E job 使用 `vite preview`（`BASE_URL=http://localhost:5173/IPcoonfig`）+ 自持 headless Chrome（`CHROME_PATH`），截图写入 `.verify/shots` 并作为 artifact 上传。

配套文件：`eslint.config.js`、`.prettierrc.json`、`.prettierignore`、`vitest.config.ts`、`.gitleaks.toml`、`src/env.d.ts`（.vue 模块声明）。

## Stage 详解

### 1. 构建（ci.yml `build` / deploy 各自 build）

`npm ci` 安装锁文件精确版本 → `npm run build`（`vue-tsc -b && vite build`）→ 上传 `dist` artifact（保留 14 天）。依赖缓存由 `actions/setup-node` 的 `cache: npm` 提供，命中 `package-lock.json` 哈希。

deploy workflow 独立构建而非复用 ci artifact：部署由 push main 单独触发，跨 workflow 取 artifact 需要 `workflow_run` 链，复杂度换不来收益（构建约 3 分钟）。

### 2. 质量门禁（ci.yml `quality`）

- `npm run lint` = `eslint . && prettier --check .`：ESLint flat config（vue + typescript 规则集），Prettier 只查代码文件，`*.md` 与工具目录在 `.prettierignore` 中排除。
- `npm run typecheck` = `vue-tsc -b`：完整类型检查，与构建同源。

任何一项失败即阻断 PR。

### 3. 测试（ci.yml `test`）

`npm run test:coverage`（Vitest + v8 覆盖率）。阈值定义在 `vitest.config.ts`: lines 90 / functions 90 / branches 80，低于阈值进程非零退出。当前实测：lines 96.8%、functions 95.65%、branches 80.14%，覆盖范围 `src/lib/**`（IP 查询主链路、双主源、离线库、批量解析、WGS-84→GCJ-02）。

覆盖率摘要写入 Job Summary 表格，`coverage/` 目录作为 artifact 上传。测试全部为纯函数与 `fetch` mock 级别，无外部服务依赖（本项目无数据库、无 Redis，不存在集成服务夹具问题）。

### 4. 安全（ci.yml `security`）

- **依赖漏洞**：`npm audit --omit=dev --audit-level=high`，仅卡运行时依赖（leaflet / vue / 字体包）的 high 及以上；devDependencies 的零散告警不阻塞。步骤内显式切官方 registry，避免镜像源不支持 audit 端点。
- **密钥泄露**：gitleaks 扫描完整 git 历史（`fetch-depth: 0`），测试文件中的构造凭证通过 `.gitleaks.toml` allowlist 排除。

SAST：TypeScript/Vue 项目的类型系统（strict 模式 + `vue-tsc`）本身构成第一道静态分析；如需更重的规则集，可在 `security` job 追加 semgrep OSS（`semgrep ci`），当前规模未启用。

### 5. 部署

**staging**（`deploy-staging.yml`）：push develop 自动触发。默认关闭（`vars.STAGING_ENABLED` 非 `'true'` 时 job 跳过），启用后经 secrets 配置的 SSH 私钥 rsync 发布 `dist/` 到目标主机，`--delete` 保证陈旧文件清理。换 Cloudflare Pages / Vercel 只需替换"rsync 发布"一步。

**production**（`deploy.yml`）：push main 触发，build 后 `deploy-pages@v4` 直接发布。当前 `production` environment 未配置 Required reviewers（2026-12-02 以 `gh api repos/lza6/IPcoonfig/environments` 核实，保护规则为空）；需要人工审批时在 Settings → Environments → production 添加 Required reviewers，此后部署会等待审批。

**回滚**：三种路径，按操作成本排序：

1. Actions → "Deploy to GitHub Pages" → Run workflow，`ref` 填上一个正常版本的 commit SHA，走完整审批后覆盖发布。
2. `git revert` 出问题合并提交并推送 main，回归正常发布流。
3. 紧急时在仓库 Settings → Pages 切断/恢复自定义域名之外的流量（不常用）。

### 6. 通知（ci.yml `notify`）

`notify` job 在所有门禁 job 完成后仅在失败时运行，向 Slack Incoming Webhook 发送仓库、分支、失败 job 名、commit、日志链接。`SLACK_WEBHOOK_URL` 未配置时静默跳过，不制造红灯。GitHub 原生邮件通知始终兜底。

## Secrets 与 Variables

| 名称 | 类型 | 用途 | 必配 |
|---|---|---|---|
| `SLACK_WEBHOOK_URL` | secret | CI 失败通知 | 否 |
| `STAGING_ENABLED` | variable | `'true'` 时启用 staging 部署 | 启用 staging 时 |
| `STAGING_URL` | variable | staging 站点地址（environment 展示） | 启用 staging 时 |
| `STAGING_SSH_KEY` | secret | staging 部署私钥（ed25519） | 启用 staging 时 |
| `STAGING_HOST` / `STAGING_USER` / `STAGING_PATH` | secret | staging 目标主机 / 用户 / 发布目录 | 启用 staging 时 |

GitHub Pages 无需额外 secret：`permissions: pages: write` + `id-token: write` 走 OIDC。

## 分支模型

> 当前仓库实际只使用 `main`（另有早期历史分支 `tooling-init`，未参与流水线）。下面的 `develop` / staging 是可选模板：`STAGING_ENABLED` 默认未开启，未配置时 staging job 直接跳过。

```
feature/*  ──PR──►  ci.yml 全绿 ──squash──►  develop  ──push──►  Deploy Staging（自动）
hotfix/*   ──PR──►  ci.yml 全绿 ──merge───►  main     ──push──►  Deploy Production（审批）
fix/*      ──PR──►  ci.yml 全绿 ──squash──►  develop  ──PR──►   main
```

建议在 Settings → Branches 配置：

- `main`：Require a pull request（1 review）、Require status checks（`quality` / `build` / `test` / `security`）、禁止 force push。
- `develop`：Require status checks 同上，允许 maintainer 直推 hotfix 时临时放宽。
- 命名：`feature/<描述>`、`fix/<描述>`、`hotfix/<描述>`；hotfix 合并 main 后 cherry-pick 回 develop。

本地提交前自检与 CI 完全一致：

```bash
npm ci && npm run lint && npm run typecheck && npm run test:coverage && npm run build
```

## 性能优化（已落地）

| 手段 | 效果 |
|---|---|
| `actions/setup-node` `cache: npm` | 依赖安装从 ~40s 降到 ~10s（命中锁文件哈希） |
| 四个门禁 job 并行 | 总时长 = 最慢 job，而非串行之和 |
| `concurrency` + `cancel-in-progress` | 同分支连推时自动取消旧跑，节省额度 |
| build artifact 14 天保留 | PR 预览零额外基础设施 |
| Prettier/ESLint 排除工具目录与 md | lint 只扫项目代码，秒级完成 |
| deploy 侧独立轻量构建 | 避免 workflow_run 串联复杂度 |

矩阵构建（node 18/20/22）未启用：运行时目标单一（GitHub Pages 静态站，构建产物与 node 版本无关），矩阵只会三倍消耗不产生信号。

## 排障指南

| 现象 | 原因 | 处理 |
|---|---|---|
| `npm ci` 报锁文件不同步 | 改了 `package.json` 未更新 lock | 本地 `npm install` 后提交 `package-lock.json` |
| ESLint 扫描到工具目录报错 | flat config ignores 未覆盖 | 在 `eslint.config.js` 的 `files-to-ignore` 补充目录 |
| `prettier --check` 报未格式化 | 提交前未跑 format | `npm run format` 后提交 |
| typecheck 报 `Cannot find module './App.vue'` | 缺 `.vue` 模块声明 | `src/env.d.ts` 已提供；新增入口目录时确认 tsconfig include 覆盖 |
| 覆盖率低于阈值 | 新增逻辑无测试 | 补测试，或在 `vitest.config.ts` 明确调整阈值并随提交说明 |
| `npm audit` 报 `/security/* not implemented` | 镜像源不支持 audit 端点 | CI 已显式切官方 registry；本地出现属镜像限制，不阻塞 |
| gitleaks 误报构造凭证 | 测试/文档中的假密钥 | 在 `.gitleaks.toml` 的 allowlist 加路径 |
| GitHub Pages 发布后页面 404 / 资源裂开 | `base` 路径与实际部署路径不符 | `vite.config.ts` 中 `base` 对 `GITHUB_ACTIONS` 已设为 `/IPcoonfig/`；更换仓库名需同步 |
| deploy job 一直 pending | environment 审批未处理 | Settings → Environments → production 的部署记录里批准/拒绝 |
| staging job 直接 skipped | `STAGING_ENABLED` 未设 | 配置 variable 为 `'true'` 并补齐 STAGING_* secrets |
| rsync 报 Host key verification failed | known_hosts 未收录或主机指纹变化 | `ssh-keyscan` 已在步骤内执行；指纹变化须核对主机真实性 |
| Slack 未收到通知 | webhook secret 未配或 job 本身没失败 | 配 `SLACK_WEBHOOK_URL`；`notify` 仅失败触发 |
| PR 上 required check 一直 Expected | workflow 级 `paths-ignore` 跳过整条流水线 | 本项目未使用 workflow 级 paths-ignore，规避此坑 |
