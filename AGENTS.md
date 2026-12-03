# AGENTS.md

本文件为 AI 编码代理提供**开发阶段**的项目指南。修改代码前先读本文件。部署、发布与运维相关内容不在这里，见 README.md。

> **本文件的维护**：项目相关变更（架构、命令、目录结构、约定等）发生时，代理必须同步更新本文件，无需事先征求同意；任务结束时向用户报告"更新了 AGENTS.md"及具体更新点。

## 项目概览

super-link 是自托管的个人数据管理工具，从书签管理起步，通过模块机制扩展（当前：书签、记事（待办 / 随手记）、Skill、账号库；服务器监控为独立路由，不进模块注册表，决策 D5）。数据完全由用户自持。

- 前端：React 19 + TypeScript 5.8 + Vite 7 SPA（`frontend/`）
- 后端：PHP 8.4 + Apache，纯 JSON REST API（无服务端渲染 UI）
- 数据库：SQLite（默认 `storage/link_navigator.db`）
- 文档：产品需求文档放在 `docs/prd/`；账号库见 [docs/prd/account-vault.md](docs/prd/account-vault.md)，优化项见 [docs/prd/optimization.md](docs/prd/optimization.md)（v0.0.6），v0.1.2（分组统一管理 / 界面修复 / 账号库清理）见 [docs/prd/refinements-v0.1.2.md](docs/prd/refinements-v0.1.2.md)，v0.1.3（界面一致性 / 待办去日期分段 / 随手记并入待办）见 [docs/prd/refinements-v0.1.3-1.md](docs/prd/refinements-v0.1.3-1.md)，账号库（主密码放宽 / 默认卡片 / 平台筛选 / 弹窗与卡片重构）见 [docs/prd/refinements-v0.1.3-2.md](docs/prd/refinements-v0.1.3-2.md)（v0.1.3 按批次拆分为 `-1`、`-2`、`-3`……，决策编号跨批次连续 R1–R71），服务器监控规格 / 根盘采集 / AI 安装指南见 [docs/prd/refinements-v0.1.3-3.md](docs/prd/refinements-v0.1.3-3.md)，v0.1.4（网络设置 / 分组默认值 / 锁定页 / 安装指引弹窗）见 [docs/prd/refinements-v0.1.4-1.md](docs/prd/refinements-v0.1.4-1.md)，服务器监控（Hub + link-agent）见 [docs/prd/server.md](docs/prd/server.md)，待办见 [docs/prd/todo.md](docs/prd/todo.md)；本地 HTML 高保真交互原型在 `mockups/`（不随仓库提交）

## 版本发布记录

| 版本 | 发布日期 | 说明 |
| --- | --- | --- |
| v0.1.4 | 2026-12-03 | 账号库备注明文（新库迁移 + 旧密文解锁后回写）与密码真实解密、凭据「其他」自定义加密项、生产版与原型对齐（授权数 / 备注 / 更新时间列、平台全量计数、锁定页只读统计、搜索覆盖备注与授权站点）；备份恢复前后端审计修复（标签大小写判重 / 重复入库 / 单条事务 / 空分组 / Skill 子目录 / 名称归一化 / 大小条数上限 / 覆盖导入确认 / 预览分批）；Skill 支持选择文件夹打包上传（fflate）；link-agent 容器内安装分支与日志落盘、overlay 根盘、USE_CGROUP、DOCKER_HOST；网络设置两卡独立测试与探测仓库改本项目、加速前缀 insteadOf 修复；服务器分组去预置种子并支持未分组、可删除到 0；安装指引弹窗收缩与接入信息卡换行、批量删除受控确认、嵌套标签计数对齐、列表与随手记间距 / 两列 / 隐藏时间、详情采集文案与备注 50 字展示 |
| v0.1.3 | 2026-12-02 | 记事模块（待办页签 / 快速记录 / 搜索 / 查看编辑复制 / 键盘操作）；Skill 详情目录与专注阅读、「更新到最新」区分已最新与网络错误；出站代理（HTTP / SOCKS5）与加速前缀预设、测试连接改 git ls-remote 双路探测；账号库主密码放宽（≥8 位含字母）、默认卡片、平台头像与 2FA 动态码胶囊、关联账号弹窗与授权关系内联编辑、去掉分组与平台文字徽章；服务器卡片 / 列表 / 详情展示核数与内存 / 磁盘总量、卡片仅头部进详情、详情头部备注与 2000 字限制、接入信息复制安装命令 / AI 提示词；采集周期 5 分钟 → 2 分钟、磁盘采集仅根文件系统、新增 AI 安装指南下发路由；路由级 / 模块级闪烁与多项 UI 修复 |
| v0.1.2 | 2026-11-27 | 待办模块（快速录入 / 列表与卡片 / 日期分段 / 已完成折叠 / 搜索与侧栏筛选 / 5 个端点 / 不纳入备份）；服务器列表卡片 / 列表双视图（D13）；分组统一管理（设置页分区 + 账号库 / 服务器分组 CRUD + 字典表）、Skill 安装进度（任务表 + worker + 轮询）、账号库清理（移除分组筛选条 / 收藏 / 卡片操作悬浮 / 徽章位置）、界面修复与分页三栏对齐、更新内容弹窗 Markdown 渲染 |
| v0.1.1 | 2026-11-23 | 板块级备份与恢复（四板块独立导出 / 恢复、预检与合并 / 覆盖、Skill 按来源重拉、服务器保留 Token 哈希与盐）；侧栏第二区统一外壳与「全部」行移除、平台 / 分组色点与三点菜单；界面细节优化（表单顺序、平台 combobox、品牌 Logo、备注可编辑、头部换行、悬浮操作、滚动条隐藏）；旧导出只导书签标签、预检响应扁平化 |
| v0.1.0 | 2026-11-17 | 服务器监控模块（Hub + link-agent 长连接架构：五张表与迁移、七个用户态端点、agent 态长轮询/回传/安装脚本端点、前端独立路由全页面、Go agent 零依赖采集、CI 双架构二进制产物、框架非对象 JSON 400 硬化） |
| v0.0.6 | 2026-11-12 | 侧栏高亮 / 底部黑边 / 卡片遮挡修复；更新日志、GitHub 三档网络设置、登录页介绍；标签按模块隔离（含数据库迁移）、筛选横幅移除、卡片槽位、侧栏动效 |
| v0.0.5 | 2026-11-10 | 账号库（加密账号 / 分组 / 平台 / TOTP）、设置页账号库分区与加密导出导入 |

- 当前版本号写在根目录 `app-info.json` 的 `version` 字段；`GET /api/app-info` 与登录页 / 设置页的版本号都取自此文件，**发版时必须同步更新**。
- 发布流程：整理版本号与四段式发布说明 → 用户过目确认 → 更新 `app-info.json` 并提交 → 打 `vX.Y.Z` tag 并推送 → CI 自动发布：`.github/workflows/docker-publish.yml` 构建 Docker 镜像推 GHCR 并创建 GitHub Release，`.github/workflows/link-agent-release.yml` 交叉编译 link-agent 双架构二进制及 `.sha256` 上传同一 Release。未经用户确认不得执行后四步。
- **Release 说明**：CI 的 `softprops/action-gh-release` 使用 `body_path: docs/releases/<tag>.md` + `generate_release_notes: true`——发布说明写成 `docs/releases/vX.Y.Z.md`（四段式）随 tag 一起提交，Release body 即为该文件内容（后附自动生成的 changelog 链接）；文件缺失时 action 警告并回退为纯自动生成，不会导致发布失败。应用内「查看更新内容」弹窗展示的就是该 body。
- **发布产物**：同一 tag 同时产 Docker 镜像（推 GHCR）与 link-agent 双架构二进制（`link-agent-linux-amd64` / `link-agent-linux-arm64` + 同名 `.sha256`，挂同一 GitHub Release；版本随主版本，决策见 [docs/prd/server.md](docs/prd/server.md) D12）。

## 协作与发布流程

### 产品阶段：原型 + PRD 先行

- 新功能 / 优化先在本地 `mockups/` 做**高保真可交互原型**（living prototype），并同步更新 `docs/prd/` 下对应 PRD。
- **用户未明确同意进入实现阶段前，不写生产代码**：只改原型、PRD 与文档；代码改动需单独确认。
- 原型与 PRD 必须同一轮一起变；PRD 的「已确认决策 / 变更记录」要写清影响范围。
- `mockups/` 不入库；验证截图、录屏、临时 HTML、浏览器 profile 等产物必须清理。

### 版本发布：必须用户确认

- 发布前先整理版本号、更新日志与影响范围，交给用户过目。
- **用户明确确认前**：不推送 tag、不创建 GitHub Release、不 `git push`、不把版本信息写入 `AGENTS.md`。
- 用户确认后，才可执行发布相关操作，并把版本信息 / 发布流程同步到 `AGENTS.md`。
- 发布说明建议按「新增 / 修复 / 优化 / 升级提示」四段编写；应用内通过 GitHub Release 的 `body` 展示（见 `docs/prd/optimization.md` O-4）。

## 技术栈与版本

| 层 | 关键依赖 |
| --- | --- |
| 前端 | React 19、TypeScript 5.8、Vite 7、Tailwind CSS 4（`@tailwindcss/vite`）、MobX 6、react-router-dom 6 |
| 组件 | shadcn/ui（new-york、neutral、CSS 变量）+ Radix；combobox 使用 `@base-ui/react` |
| 表格/表单 | `@tanstack/react-table`、react-hook-form + zod |
| 图表 | `recharts`（决策 D9，服务器详情页指标趋势；SVG presentation attribute 不解析 CSS 变量，语义色经 `getComputedStyle` 解析后传入） |
| 图标 | `lucide-react` 为主，`@tabler/icons-react` 补品牌图标 |
| 后端 | PHP 8.4、Apache + mod_rewrite、SQLite PDO、Composer |

## 常用命令

### 前端（均在 `frontend/` 目录执行）

```bash
npm ci                  # 安装依赖（有 package-lock.json，禁止 npm install）
npm run dev             # Vite dev server
npm run build           # 完整校验：prettier 检查 → eslint → tsc -b → vite build
npm run lint            # 仅 eslint
npm run lint:fix        # eslint 自动修复
npm run format:check    # 仅 prettier 检查
npm run format          # prettier 自动修复
npm run preview         # 预览构建产物
```

- **前端没有自动化测试**。任何前端改动的最低验证标准是 `npm run build` 全绿。
- ESLint 的 `no-console` 是 error：提交前不要留 `console.log`，否则构建失败。
- `src/components/ui/**` 与 `vite.config.ts` 被 ESLint 忽略，但仍应遵循 shadcn 原语风格。

### 后端

```bash
composer install --no-dev --optimize-autoloader   # 运行时依赖：guzzlehttp/guzzle、respect/validation
```

- 后端**没有测试框架、没有 test 脚本**。
- **当前开发机不安装 PHP / Docker**（用户明确要求）：后端改动只做静态审查（读代码 + Grep 核对接口契约、路由注册、响应 envelope），不要求 `php -l`、不要求本地起服务实测；运行时验证由用户的部署环境 / CI 负责。仍必须保证语法正确、路由层级与 HTTP 方法写对。
- 本地验证需要 Apache + mod_rewrite 的等价环境（`/api`、`/content` 转发到 `public/api/index.php`）。
  直接用 `php -S` 时，需自备 router 注入 `$_SERVER['SCRIPT_URL']`（Apache 才提供该变量），否则路由匹配会失败。
- 可用环境变量：`DB_NAME`（默认 `link_navigator`）；`GITHUB_ACCESS_MODE`（`auto`/`proxy`/`direct`，默认 `auto`）、`GITHUB_PROXY_PREFIX`（代理前缀，默认空）、`APP_UPDATE_CHECK`（默认 `true`）、`HTTP_PROXY` / `HTTPS_PROXY`（出站代理，默认空，类型按 scheme 推断）——这些仅作为初始默认值，设置页保存后以数据库为准（PRD O-5 / R19）。

## 本地开发环境

- 前端 dev server 把 `/api`、`/content` 代理到 `http://host.docker.internal:$BACKEND_PORT`（默认 `8000`）。
  若本机无法解析该主机名，需要在 hosts 中指向本机，或临时把代理目标改为 `127.0.0.1`。
- 主题默认 `system`，localStorage key 为 `faved-ui-theme`（历史命名，勿随意改）。
- 布局偏好：`layout-<scope>`（refinements-v0.1.3 R9，scope = `bookmarks` / `skills` / `accounts` / `todos` / `notes` / `servers`，统一经 `lib/utils.ts` 的 `getSavedLayoutPreferenceForScope` / `saveLayoutPreferenceForScope` 读写；读取顺序为场景 key → 旧全局 `layout` → 各场景默认值——书签 / Skill / 待办 / 记事 / 服务器 / 账号库默认卡片；旧全局 `layout` 保留不删、不再写入）、`column-visibility-<module>-<layout>`、`app:preferences`。
- 上次停留的板块（refinements-v0.1.3 R16）：localStorage key `active-module`，值白名单 `bookmarks` / `todos` / `skills` / `accounts` / `servers`，经 `lib/utils.ts` 的 `readActiveModule` / `writeActiveModule` 读写（均 try/catch，隐私模式 / 禁用 localStorage 时静默失败）。写入点：模块切换在 `mainStore.setModule`；账号库 / 服务器是独立路由，在 `ModuleSwitcher` 的点击入口写 `accounts` / `servers`。恢复逻辑在 `layouts/Dashboard.tsx`：**仅落地路径为 `/`** 时按记录恢复（模块 key 走 `store.setModule`，`accounts` / `servers` 以 `replace` 跳独立路由），恢复前用 `LIST_URL_PARAMS_RESET` 清空 `page` / `search` / `sort` / `order` / `tag`；详情页等非 `/` 路径不恢复、无记录 / 非法值回落书签，模块级 `restoredOnce` 保证每次页面加载只执行一次。
- 侧栏拖拽布局由 `react-resizable-panels` 持久化，`useDefaultLayout({ id: 'dashboard-layout' })`。

## 架构要点

### 前端（`frontend/src/`）

- 入口 `main.tsx` → `App.tsx`（react-router-dom 路由表），全局唯一样式 `index.css`。
- 路由：`/` 列表、`/login`、`/setup` 及三步引导、`/create-item`、`/edit-item/:itemID`、`/skills/:skillID`、`/accounts` 账号库（锁定/解锁形态由页面自己渲染，守卫只拉元信息）、`/servers` 与 `/servers/:serverID` 服务器监控（独立路由，无解锁态）、`*` 404。
- **路由 layout（refinements-v0.1.3 R11 / R20）**：`/`、`/skills/:skillID`、`/accounts`、`/accounts/:accountID`、`/servers`、`/servers/:serverID` 统一挂在 `AuthMiddleware` 下的 `<Dashboard />` 父级（`Dashboard` 缺省渲染 `<Outlet />`，`VaultGuard` 也在 Dashboard 内部，加载态只占主内容区）；侧栏 / 拖拽布局跨路由只挂载一次，切换模块或进入详情不再重挂侧栏、不闪整页 Loading。`/create-item`、`/edit-item/:itemID`、`/setup/auth|import|integrations` 是与 Dashboard 平级的全屏路由（不套侧栏），`/setup`、`/login`、`*` 维持原层级。页面组件（`ModuleList` / `SkillDetail` / `AccountVault` / `AccountDetail` / `ServerListPage` / `ServerDetailPage`）**不要再自己包裹 `<Dashboard>`**；`Dashboard` 也支持可选 `children`（显式传入时优先于 `Outlet`）。
- 布局：`layouts/Dashboard.tsx`（路由 layout：侧边栏 + 可拖拽 ResizablePanel + 主内容区，挂全局 EditItemDialog/SettingsDialog）、`Auth`、`Onboarding`、`Loading`（**主内容区骨架**，只占主内容、不含侧栏，供 Dashboard 内部的页面级加载态使用）、`NotFound`。
- **模块注册表 `lib/modules.ts`**：书签/记事/Skill/账号库的全部差异（label、noun、字段、排序、路由、文案）集中在此。侧边栏、工具栏、三种布局、分页统一消费 `ModuleConfigType`。**新增模块或改模块行为优先改这里，不要在组件里写 if-else 模块判断**。`MODULE_KEYS` 顺序即侧栏顺序（`bookmarks` → `todos` → `skills` → `accounts`）；`ModuleConfigType` 有可选 `layouts` / `defaultLayout`（`bookmarks` / `skills` / `accounts` 缺省三布局，`todos` 传 `['list','cards']`；四个模块都传 `defaultLayout` 作为布局偏好回落值：书签 / Skill / 记事 / 账号库 `cards`，账号库默认卡片见 refinements-v0.1.3-2 R23）。`todos` 的内部 key 不变、侧栏 label 为「记事」（refinements-v0.1.3 R8）。
- **记事（`todos`，PRD `docs/prd/todo.md`；refinements-v0.1.3 R8）**：普通模块，路由仍是 `/`（**不做独立路由、无解锁态**），侧栏显示名「记事」，由 `pages/ModuleList.tsx` 按 `store.module` 分发到 `components/Todo/TodoList.tsx` 独立外壳（不走通用 `ModuleList` 三布局/分页/标签）；模块切换时的 URL 列表参数清理统一在 `ModuleSwitcher.selectModule`（含进出记事，见下一条 R11 / R20 说明）。模块内两个页签「待办 / 随手记」由 `store.todoPane` 控制（侧栏据此隐藏第二区），页签切换不写 URL、**保持 `todoFilter`**，只有 `store.setModule` 同时重置 `todoPane = 'todos'` 与 `todoFilter = null`。布局偏好按场景记忆：`lib/utils.ts` 的 `getSavedLayoutPreferenceForScope` / `saveLayoutPreferenceForScope` 分存 `layout-todos` 与 `layout-notes`，非法值 / `table` 回落默认卡片。数据在 `mainStore` 的独立 observable：待办 `todos` / `todosLoading` / `todoFilter`（`fetchTodos` / `createTodo` / `updateTodo` / `deleteTodo` / `clearDoneTodos`），记事 `notes` / `notesLoading` / `notesLoaded`（`fetchNotes` / `createNote` / `updateNote` / `deleteNote`）——写操作一律乐观更新、失败回滚，不整表重拉。组件在 `components/Todo/`：`TodoList`（外壳：页签 + 按 pane 渲染待办内容或 `NotesPanel`；待办未完成只有一段、沿用 store 顺序最新在上，已完成折叠在底部，无日期分段）、`TodoToolbar`（页签即标题 + 搜索 + 列表 / 卡片切换，占位随 pane 变化）、`TodoQuickAdd`（吸顶、自动聚焦、`maxlength=200`、回车 / 添加按钮、搜索或筛选「已完成」时隐藏）、`TodoRow` / `TodoCard`（整行 / 整卡切换完成，删除按钮 `stopPropagation`，圆形勾选框 `TodoCheck`）、`TodoDoneSection`（默认收起、按 `done_at` 倒序、跟随当前布局、清除已完成二次确认）、`TodoOverview`（侧栏第二区两行「未完成 / 已完成」筛选，可点击可取消、计数与主区域同源）。记事组件在 `components/Notes/`：`NotesPanel`（页签内容：进入即 `ensureNotesLoaded`、标题 + 内容搜索并显示条数、空态 / 骨架参照待办、增删改本地更新）、`NotesQuickAdd`（标题选填 + 内容必填 + 保存，成功清空并保持焦点，提示「敏感信息请及时删除」，搜索态隐藏）、`NotesCard` / `NotesRow`（标题 + 时间 + 等宽内容；卡片正文 `max-h-32` 内滚动，列表行为单行摘要；二者共用 `NotesClickable` 外壳——Tab 聚焦、点击 / Enter / 空格打开查看弹窗）、`NotesActions`（复制常驻、编辑 / 删除 `.onhover-visible` 悬浮显隐，删除复用共享 `DeleteDialog`）、`NotesEditDialog`（PATCH 部分更新）、`NotesViewDialog`（大号查看：完整内容 `.no-scrollbar` 滚动、右上角 X 关闭无额外关闭按钮、底部只留复制 / 编辑、删除在右下角且成功连查看层一起关闭；从查看层进入编辑先关查看层再开编辑层，不叠两层）、`NotesClickable`（卡片 / 行可交互外壳：`role=button` + Enter / 空格触发，点击先聚焦自身以配合 Radix 焦点归还）；`lib/copyText.ts`（明文复制入口，只提示「已复制」，`copySecret` 复用同一实现）、`lib/noteFormat.ts`（`getNoteTitle` 首行兜底 / `getNotePreview`）。`lib/todoFormat.ts` 保留 `formatTodoTime` / `sortTodosByDoneAt`（日期分段辅助 `getTodoDayLabel` 已按 R5 删除）。侧栏入口在 `ModuleSwitcher`（`ListTodo`、徽章显示未完成数），`AppSidebar` 在待办页签渲染 `TodoOverview`、随手记页签留空，并挂载时 `ensureTodosLoaded` 补拉一次。
- **模块切换与缓存加载（refinements-v0.1.3 R11 / R20）**：`ModuleList` 里 `<Table key={store.module} />` 按模块重挂载，列顺序 / 搜索 / 排序 / 分页 / 勾选状态随重挂载天然隔离（原 `previousModule` ref 与清理 effect 已删除）。URL 列表参数（`page` / `search` / `sort` / `order` / `tag`）的清理**只保留 `ModuleSwitcher.selectModule` 一处入口**：目标模块与 `store.module` 不同时先 `setUrlState(LIST_URL_PARAMS_RESET, { replace: true })` 再 `store.setModule`（重挂载首帧读干净 URL、只产生一次 replace 历史）；从账号库 / 服务器返回**同一个**原模块时不清 URL、保留原 `tag`。`mainStore` 增加 `itemsLoaded` / `skillsLoaded` / `todosLoaded` / `notesLoaded` / `accountsLoaded` / `serversLoaded` / `serverGroupsLoaded` 缓存标记，页面 `initialLoaded` 初值取对应标记——有缓存直接渲染、只有真正无数据才显示骨架；页面级加载态统一用 `layouts/Loading.tsx` 的主内容区骨架（不再自带侧栏）。请求统一收敛到 `ensureBookmarksLoaded` / `ensureSkillsLoaded` / `ensureTodosLoaded` / `ensureNotesLoaded` / `ensureAccountsLoaded` / `ensureServersLoaded`（内部按资源 key 复用同一个在途 Promise；书签 / Skill / 待办 / 记事已加载即短路，服务器为保证状态新鲜度每次进入都刷新、同帧并发只发一次），`AppSidebar` 与页面同用这些入口。账号库 `ensureAccountsLoaded(params)` 带查询签名：**已解锁时由 `AccountVaultList` 带 URL 筛选参数调用**（签名与上次成功结果一致即复用缓存），**锁定态页面不挂列表，由 `AppSidebar` 调无参版本**——二者互斥，进入账号库只发一份请求，带筛选的结果不会被无参全量覆盖；`ensureAccountsLoaded` 只在 `vault.initialized === true` 后由调用方触发。`ServerListPage` 在 `serversLoaded && serverGroupsLoaded` 都就绪前不渲染空态。
- **react-table 列集合 `components/Table/Fields/moduleColumns.tsx`**：三模块共用——固定列（多选 / 标题 / 操作）+ `MODULES[module].fields` 字段列 + 默认隐藏的 `updated_at` 排序数据通道。书签/Skill 的 `ModuleList` 与账号库的 `AccountVaultList` 都从这里取列；账号库字段列定义在 `components/Account/Layouts/AccountTable.tsx`（按字段 key 合并）。列宽策略（refinements-v0.1.3 R12）：标题 `min-w-[11rem] max-w-[17rem]` 单行省略、描述 `min-w-[18rem] max-w-[28rem]` 两行截断 + `title` 悬浮全文、标签 `min-w-[9rem] max-w-[14rem]` 单行裁切、日期 / 指纹列 `whitespace-nowrap`；宽度类写在列 `meta.class`，`TableLayout` 的 cell 默认 `whitespace-normal` 由 `cn`（twMerge）后置覆盖为 `whitespace-nowrap`。
- 状态管理：MobX（`store/mainStore.ts` 数据 + `store/preferencesStore.ts` 偏好 + `store/vaultStore.ts` 账号库 UI 态），`observer` + `StoreContext` 注入。
  **所有 API 调用集中在 mainStore；endpoint 常量在 `store/api.ts`；组件不直接 fetch**。
  账号库数据用独立 observable（`accounts` / `accountGroups` / `accountTotal` / `currentAccount`），与书签/Skill 完全隔离（PRD §5.1.1）。
- 账号库主密码（refinements-v0.1.3-2 R21）：`lib/vaultConstants.ts` 的 `MIN_MASTER_PASSWORD_LENGTH = 8` + `MASTER_PASSWORD_LETTER_PATTERN = /[A-Za-z]/`（**至少 8 位且含 1 个英文字母**，字母计入长度），由 `VaultSetupForm` / `Settings/Vault/VaultChangeMasterCard` 的 zod 与 `vaultStore` 的 `setupVault()` / `changeMasterPassword()` 守卫共用，错误文案区分「长度不足」与「缺少字母」；**解锁 / `.slvault` 解密 / 自动锁定不校验该规则**，存量主密码照常可用；后端不参与主密码校验（改规则只动前端）。
- 列表页状态与 URL 同步：`page`、`per-page`、`sort`、`order`、`search`、`tag`（`tag=none` 表示未标记），见 `hooks/useUrlState.ts`、`hooks/useItemListState.ts`。
  账号库额外用 `platform`（见 `hooks/useAccountListState.ts`），**不写 `tag`**（不复用标签体系），也**不再有 `group` URL 参数**（refinements-v0.1.3-2 R51：分组已从账号库界面整体移除，侧栏只保留平台筛选；后端 `GET /api/accounts?group=` 与 `AccountListParamsType.group` 仍保留兼容，界面无入口）。
- 分页每页条数选项 **9 / 24 / 48 / 96，默认 24**，三模块共用（`components/Table/Controls/Pagination.tsx` + `ModuleList.tsx` 的默认值）。
- 样式：Tailwind CSS v4；设计 token 是 `index.css` 中的 CSS 变量（oklch，`:root`/`.dark` 两套）。**禁止写死颜色，一律用语义变量/类**。
- 焦点样式（refinements-v0.1.3-2 R29）：Input / Textarea / Select 触发器 / InputGroup（`focus-within`）/ Combobox 统一为 `border-ring` + `ring-2 ring-ring/35`（暗色 `dark:ring-ring/30`），保留 `outline-none`；不要再用 `ring-[3px]` / `ring-ring/50`，按钮类 `focus-visible` 不套大环。
- 弹窗关闭按钮（refinements-v0.1.3-2 R54）：`ui/dialog.tsx` 的 `DialogContent` 关闭 X 固定在距上 / 右各 `0.75rem`（`top-3 right-3`），所有弹窗共用；不要在单个弹窗里覆盖成 1rem 或其他值。
- 滚动条（refinements.md §3）：主内容 / 详情页 / 设置页 / 弹窗内容区 / 下拉面板等滚动容器统一加 `index.css` 的 `.no-scrollbar`（隐藏原生滚动条，保留 `overflow-y-auto` 可滚动）；不要用 `overflow-hidden` 顶替，也不要新建同义类名。
- 悬浮显隐：卡片 / 列表右上角操作、多选框、表格行内按钮统一用 `index.css` 的 `.onhover-visible`（0 → 100%，悬浮卡片 / 行、键盘聚焦、下拉展开时显现，触屏常显）。`.onhover-actions`（默认 45% 透明）已删除，不要再恢复或另起同义类名；卡片操作按钮统一在 `components/Table/Fields/ModuleCardActions.tsx`。
- 侧栏第二区统一外壳（refinements.md §2.1 / §2.2、refinements-v0.1.2 §3.3）：`components/Sidebar/SidebarSection.tsx`（分区容器 + 2rem 头部 + 「更多」动作位；标签搜索按钮已移除，缺失动作渲染不可见占位，切换模块列表起点不跳动）、`SidebarFilterRow.tsx`（平台 / 服务器分组共用的筛选行）、`lib/sidebarRow.ts`（行高 / 缩进 / 计数 / 色点等几何常量）。标签 / 平台 / 服务器分组三区共用，改行规格只改 `lib/sidebarRow.ts`，不要在 NavTags / NavPlatforms / NavServerGroups 里另写一份。平台行的三点菜单用 `SidebarDotColorMenu.tsx`（只有「颜色 / 恢复默认颜色」，色点覆盖值经 `lib/sidebarDotColor.ts` 存 localStorage `sidebar-dot-colors`，不入库、不参与筛选）；服务器分组行的三点菜单改用 `ServerGroupMenu.tsx`（重命名 / 删除 / 颜色：重命名走 `store.renameServerGroup`、删除走 `store.deleteServerGroup`，非空分组与服务端 400 同口径直接拒绝并提示数量、只剩一个分组禁用删除、删除空分组二次确认，颜色子菜单复用 `SidebarDotColorItems` 不复制调色板）；标签行的三点 / 颜色子菜单仍由 `SidebarTag.tsx` 自己实现。服务器分组区（`AppSidebar.tsx` 内 `NavServerGroups`）按 `store.serverGroupDict` 字典渲染（sort 升序、为 0 也展示、无「全部」行），分组管理（重命名 / 删除）只在这里，设置页不再有任何分组入口（refinements-v0.1.3-2 R26；账号库分组随 R51 一并下线），固定四项 `SERVER_GROUPS` 常量已下线。账号库路由下侧栏只渲染 `NavPlatforms`，不出现账号分组区（R51）。
- 展示 helper：`lib/accountFormat.ts`（密码年龄 / 平台品牌映射 / 登录地址映射 / 相对时间等纯函数；品牌表已扩展 Apple / AWS / Notion / Figma / Slack / Vercel / Supabase / Railway 等，refinements-v0.1.3-2 R31，未命中回退中性底 + 首字母）、`lib/serverFormat.ts`（状态 / 范围 / 排序常量 + 字节 / 速率 / 百分比 / 开机时长格式化；分组改字典 helper `getServerGroupNames` / `getServerGroupDotClass`，固定四项 `SERVER_GROUPS` / `SERVER_GROUP_DOT` 已下线，字典外分组按名称 hash 取稳定色）、`components/Account/AccountAvatar.tsx`（平台标识头像，列表与详情共用）；备份恢复弹窗的文件大小展示也复用 `formatServerBytes`。
- 设置页备份分区（refinements.md §4）：`SettingsBackupSection`（四张 `BackupCard`，条数取 store 同源计数；进入分区时若 `serverTotal` / `accountTotal` 未加载，经 store 补拉一次，账号库先确认 `vault.initialized`；导出调 `mainStore.exportBackup`，恢复只抛 `onRestore(module)`）、`BackupCard`（纯展示卡片原语，条数 / 告警 / 子内容由调用方注入）、`RestoreDialog`（pick / preview / result 三态：本地先校验扩展名 / 32MB / JSON 与 `module` 再预检，overwrite 二次确认，请求走 `previewRestore` / `restoreBackup`，成功后刷新对应模块数据，关闭即放弃）。`SettingsImport` 仍是浏览器 / Pocket / Raindrop 的 HTML / ZIP 导入，独立于备份分区，不要合并。
- 组件库：`components/ui/` 下 37 个 shadcn 风格原语；业务组件按 `Sidebar/`、`Table/`、`EditItem/`、`Settings/`、`Todo/`、`Notes/` 分目录；三种布局在 `components/Table/Layouts/`。
  账号库组件在 `components/Account/`：`Layouts/`（`AccountList` / `AccountCards` / `AccountTable` 三布局 + 账号字段列定义）、`VaultToolbar`（解锁态**无钥匙图标 / 模块标题**，从侧栏开关直接接列表控制区，refinements-v0.1.3-2 R22）、`VaultLockScreen`、`AccountVaultList`（列表外壳，默认卡片 R23）、`CredentialRow` / `AccountBadges` / `SecretButtons` 等凭据行小组件、`SecureContextWarning`（非安全上下文提示，登录页 / 锁定页 / 设置主密码共用）、`AccountAvatar`（平台头像，卡片 / 列表 / 表格 / 详情 / 侧栏色点同源）。账号弹窗 `AccountDialog` 为五段带图标分区（基础信息 / 两步验证 / 其他凭据 / 授权关系 / 备注，R30 / R89）：显示名称、平台、（账号标识 + 密码同排，R39）、登录地址 + TOTP Secret（**无发行方字段**，保存时 issuer 取平台名，R36；密码与 TOTP Secret 默认掩码 + 显示 / 隐藏切换，R37）；授权关系用行内可编辑 `AuthorizationDraftList`（新建态也能「添加一行」，随「保存账号」一起提交），关联账号由行内触发按钮打开 `LinkedAccountPicker` 选择弹窗（搜索 + 头像列表 + 当前项打勾 + 「不关联」，候选排除当前账号，R45）；弹窗内**无分组字段**（R51）。账号卡片固定六槽位（标题 → 徽章 → 账号 / 密码 → 动态码 → 备注 → 页脚，缺内容留空不塌缩，R61）：头部「头像 + 文本列」，标题行只留标题与右上角操作、徽章在标题下一行（R56）；**仅标题进入详情**、右上角悬浮按钮打开编辑（R33 / R46）；已开 2FA 直接显示 `AccountTotpCode` 动态码胶囊（等宽码 + 细进度条 + 剩余秒数 + 复制，R43 / R47），列表 / 表格用 `variant="compact"`，计时统一 `hooks/useTotpTick.ts`（模块级单 `setInterval`，`TotpCode` 只负责格式化与倒计时条，禁止另起定时器 / 复制格式化）。账号库界面**无分组**：侧栏只有平台区，卡片 / 列表 / 表格 / 详情无分组徽章与文本，卡片 / 列表不再有平台文字徽章（头像已表达平台，表格平台列保留，R41 / R51）；卡片 / 详情 / 菜单均无收藏入口。**授权数**：`GET /api/accounts` 返回按全部授权关系聚合的 `auth_count`（含已撤销，与原型 `auths.length` 口径一致），卡片 / 列表 / 表格与详情头部共用同一份数据；无数据时留空，不伪造「授权 N」。
  账号备注（refinements-v0.1.4-1 R88）：`accounts.notes` 为明文列（`TEXT NOT NULL DEFAULT ''`，上限 2000 字），列表 / 卡片 / 表格 / 详情直接展示，搜索覆盖名称 / 平台 / 账号标识 / 备注；密码、TOTP 与其他凭据仍单字段加密（`*_ct` / `*_iv`，AAD `v1|account:{id}|field:{...}`）；「其他」凭据整组为 JSON 数组 `[{ label, value }]` 的密文（`other_ct` / `other_iv`，AAD `v1|account:{id}|field:other`，最多 5 条、标签 ≤50 字、内容 ≤500 字），只出现在详情与编辑弹窗。历史加密备注保留在 `notes_ct` / `notes_iv`，账号库解锁后由前端 `useVaultNotesMigration` 拉全量账号、用 DEK 逐条解密并 PATCH 明文 `notes` 写回（后端同时清空旧密文列），失败项保留密文并显示「备注待迁移」；迁移幂等、每个解锁会话尝试一轮。`.slvault` 备份中密码等凭据仍为密文，**备注为明文**，备份说明与设置页文案需保持一致。
  服务器监控组件在 `components/Server/`：`ServerListPage`（列表页，卡片 / 列表双视图，视图按 `layout-servers` 记忆、默认 `cards`，不写 URL）+ `ServerToolbar`（视图切换在工具栏：`LayoutGrid` 卡片 / `LayoutList` 列表；工具栏无模块标题，R48）+ `ServerListRow`（列表视图单行摘要：状态徽章、名称 + 分组、系统信息（含核数与内存总量）、CPU / 内存 / 磁盘 meter（内存 / 磁盘显示「已用 / 总量」，R65）、最近上报；窄屏逐级降级——<1100px 隐藏磁盘、<860px 隐藏整组指标、<640px 隐藏最近上报，行间 `border-b` 分隔并复用 `SERVER_STATUS` / `UsageMeter` / `meterTone` / `diskPct`，不复制阈值）+ `ServerCard`（仅头部「状态点 + 名称」进入详情、指标区 / 页脚不跳转，R70；分组在页脚状态行开头；无快照用占位块 + 可点击「查看接入指引 →」，跳详情页接入信息卡）/ `ServerEmptyState`（列表页，空态文案「每 2 分钟采集并上报」，R80）、`ServerDetailPage`（详情页外壳：30s 轮询 detail + 当前 range 的指标序列，头部「开机时长 / 负载」取序列最新点——detail 接口不含快照；非在线态不停图表，保留断开前历史）、`ServerDetailHeader`（名称 / 分组 / 四态徽章 / 标题行规格大徽章（核数 / 内存 / 磁盘，数字突出）/ 系统信息（含内存总量，R65）+ 右侧操作按钮；按钮行下方为两行备注（最多两行、超出省略、无标签、无独立编辑按钮、空态「暂无备注」，编辑统一走「编辑」弹窗，R71））、`ServerStatusBadge`、`ServerStatusNotice`（离线 / 暂停 / 等待连接提示条）、`ServerBasicInfoCard`（基本信息：采集周期「2 分钟（agent 主动上报）」（R80）、内存 / 磁盘总量（R65）+ Agent 版本落后提示，D12，与 app-info 的 installed_version 对比）、`ServerInstallCard`（接入信息卡，Hub 地址取 `window.location.origin`，标题右侧「复制安装命令 / 复制 AI 提示词」，代码块同样不撑宽容器，R55 / R66；Token 按 A+C 方案：本次会话刚添加 / 重置过则直接复制真实内容，否则显示 `slk_••••••` 掩码、复制前确认重置 Token）、`ServerNoteCard`（已删除，备注改在详情头部，R71）；弹窗与操作组（task15）：`ServerFormDialog`（添加 / 编辑弹窗：单列「基础信息」分区（名称必填 / 备注 3 行 textarea、`maxLength=100` + 实时字数 `n/100`（R71）/ 分组下拉），react-hook-form + zod，schema 在组件内，新建成功后**同一弹窗内**切换到安装指引态，R53）、`ServerGroupSelect`（服务器分组单控件下拉，R35 / R59：Popover + Portal + 碰撞检测自动上下翻转 / 可用高度上限，触发器「色点 + 分组名 + 上下箭头」，菜单内「＋ 新建分组」展开输入、创建即选中并收起，展开时隐藏底部入口；弹窗正文不放会裁切浮层的 overflow-hidden / 滚动容器（仅「已创建 / Token 指引」态追加 `overflow-x-hidden` 兜底，表单态不加），禁止换回 Select）、`ServerTokenGuide`（Token 明文 + 含 Token 的一行安装命令 + AI 安装提示词三块，各带一键复制（R67），添加成功态与重置成功态**共用同一组件**，禁止复制第二份；Token 行与安装命令行同构——块级代码块 `block` + `max-w-full` + `overflow-x-auto` + `whitespace-nowrap`、外层 flex `min-w-0`，复制按钮固定在右侧，超长内容只在块内横向滚动、不撑宽弹窗，R55 / R60）、`ServerResetTokenDialog`（重置 Token：二次确认 → 新 Token 指引）、`ServerDeleteDialog`（删除二次确认，确认后 navigate 回 /servers）；暂停 / 恢复是直接动作无弹窗、**不弹 toast**（`updateServer({ paused })` + 经 detailReloadKey 重拉详情，只更新徽章 / 按钮 / 提示条）。Token 安全纪律（D6）：明文只在添加 / 重置成功态出现一次，关闭弹窗即清理内存态，列表 / 详情 / toast 不展示，复制走 `lib/copySecret.ts`（toast 只说「已复制」）；图表区（task13，recharts）：`ServerMetricsSection`（范围切换 1h / 6h / 24h / 30d 默认 6h；range 为页面 state、不做 URL 同步，切换只重拉指标不清 detail）+ `ServerMetricChartCard`（CPU / 内存面积图 --chart-1 / --chart-2、网络 rx/tx 双线 --chart-3 / --chart-4；统计行当前 / 峰值 / 均值按全量序列计算）+ `TrendChart`（recharts 封装）+ `chartTokens.ts`（getComputedStyle 解析 --chart-* 语义色，MutationObserver 跟随主题切换）+ `serverChartData.ts`（纯数据 helper：接口序列 → 图表点 / 统计值 / 120 点抽样）；磁盘 / Docker 区（task14）：`ServerDiskSection`（仅根文件系统 `/` 一条用量条，immutable 系统回退 `/sysroot`，R64；≥80% 警示 / ≥90% 危险，卡头带挂载点计数）+ `ServerDockerSection`（容器表格 名称 / 状态 / CPU / 内存 / 网络，语义化 table 非 react-table；状态圆点 + 文字，running 绿 / exited 灰 / 过渡态琥珀 / dead 红；空态二分：从未回传「等待首次上报后展示。」vs 曾回传但快照为空「未发现 Docker 容器，或未安装 Docker。」）+ `UsageMeter.tsx`（共享 meter 原语：meterTone 阈值函数 / METER_TONE_CLASS 配色 / diskPct / UsageMeter 细条，ServerCard 指标行与磁盘区共用，禁止再复制一份）。数据来源注意：detail 接口出参只有 server + docker、**不含磁盘**，磁盘取列表项 `store.servers` 的 disks（现只有根盘一条，AppSidebar 进入服务器路由时拉取，进入页面时的快照，不随 30s 轮询刷新）；Docker 取 detail.docker，随轮询自动更新。
  登录页组件在 `components/Auth/`：`LoginIntro`（左侧项目介绍：Logo、slogan、4 条能力点、非安全上下文提示、版本号，PRD O-6；<1024px 隐藏能力点），由 `layouts/Auth.tsx` 两栏外壳以 `intro` prop 承载。
  Skill 详情组件在 `components/Skill/`：`SkillMarkdown`（react-markdown + remark-gfm 只读渲染；frontmatter 剥离后折叠为「元信息」默认收起；h2 / h3 按 mdast 行号生成稳定锚点 `skill-md-h-<line>`；阅读视觉为 h1 下边框、h2 细分隔线、正文行高 1.75、链接 / 行内代码主色点缀、行内代码主色底、代码块 `bg-muted/40` + 边框浅色块）+ `SkillToc`（右侧「文件」卡片下方目录，`lg:sticky lg:top-4`；选中项主色文字 + 浅主色底 + 左侧竖条）。`pages/SkillDetail.tsx` 负责 scroll spy（滚动容器 ref + rAF 节流，滚到底部强制高亮最后一节，卸载时移除监听 / 取消动画帧）与专注阅读（SKILL.md 占满整行、不渲染右栏，按钮在 SKILL.md 头部切换，专注时目录回落正文顶部折叠块）；目录解析在同文件 `lib/skillMarkdown.ts` 的 `parseSkillHeadings`（跳过围栏代码块，仅取 h2 / h3）。
  设置页更新相关在 `components/Settings/`：`SettingsAbout`（关于页：版本号、有更新时展示目标版本与「查看更新内容」入口）、`ReleaseNotesDialog`（更新内容弹窗 + **应用更新进度**）。更新进度的实现约束与原因：Watchtower `/v1/update` 是异步触发端点，不返回进度，且容器重建期后端整体不可达，因此进度条前四段是时间估计；**唯一成功判据是轮询 `GET /api/app-info` 的 `installed_version` 与更新前不同**，检测到变化才跳到 100%，从而保证「进度条走完 = 真的更新成功」。进度态在弹窗内原地切换并锁定不可关闭（避免重建期刷新 502），总超时 10 分钟，超时后按最后一次轮询结果区分「已是最新 / 服务不可达」两种文案；成功后经 `sessionStorage`（`UPDATE_RESULT_KEY`）传结果给刷新后的页面，由 `mainStore.consumeUpdateResult()` 在 `getAppInfo()` 成功时比对版本并 toast，读后即删。`/api/app-info` 走 `DataResponse`（已带 `no-store`），轮询不会被浏览器缓存。
- 设置页**没有分组分区**（refinements-v0.1.3-2 R26：`SettingsGroups` / `GroupManageCard` 已删除；账号库分组随 R51 一并下线，服务器分组改在服务器侧栏三点菜单管理，见上方侧栏条）。Skill 安装进度在 `components/InstallSkillDialog.tsx` + `InstallSkillProgress.tsx`（阶段列表 / 不确定进度条 / 已用时长；阶段 key 与后端 `STAGE_*` 一一对应，文案集中在 `lib/skillInstall.ts`），由 `mainStore.installSkill` + `getSkillInstallStatus` 轮询状态端点驱动。上传页签同时支持 `.zip` 与文件夹（refinements-v0.1.4-1 R90）：`webkitdirectory` 读取 `webkitRelativePath`，仅根目录或一级子目录含 `SKILL.md` 时放行，浏览器端用 `fflate` 打包成「根目录包裹一层文件夹」的 zip 后复用同一上传接口，打包后仍校验 32MB。
- 设置页网络分区（refinements-v0.1.3 R15 / R18 / R19）：`SettingsNetwork`（`components/Settings/SettingsNetwork.tsx`）——加速前缀卡片在输入框上方提供 `ghfast.top` / `gh-proxy.org` / `gh-proxy.com` 预设胶囊（填入完整 `https://<host>/`，与后端 `Config::normalizeGithubProxyPrefix` 的 https + 末尾 `/` 口径一致；只是点选入口，不写默认值，当前值与预设一致时高亮）；新增「出站代理」卡片（`none` / `http` / `socks5` 三档 + 地址，提示密码明文存 DB，保存后生效，`none` 时清空地址）；「测试连接（git ls-remote，不下载仓库）」按直连 / 加速代理分栏展示可用 / 不可用 / 超时 + 耗时（超时按 `exit_code` 124 / 137 判定），请求携带未保存的出站代理表单值。保存 / 测试前的前端校验与后端同口径（加速前缀 https + 无凭据 / query / fragment；出站代理 scheme 白名单与类型一致性）。
- 表单：react-hook-form + zod（schema 在 `lib/types.ts`）。
- 别名：`@` → `src/`（vite.config.ts + tsconfig）。vite 里另有 `@components`、`@assets`、`@api`、`@utils`，但代码中统一用 `@`。
- 代码风格：prettier（2 空格、单引号、分号、printWidth 120、trailingComma es5、tailwindcss 类名排序插件）+ eslint 9 flat。

### 后端

- 入口链：`public/api/index.php`（定义 `ROOT_DIR` 并加载 autoload）→ `framework/bootstrap.php`（启动 session、时区、中间件链）→ `init.php`（ServiceContainer 绑定 PDO/Repository/TagCreator/ItemCreator）→ `routes.php`（嵌套路由数组：路径 → HTTP 方法 → 控制器类）。
- 路由：`Router` 将嵌套数组拍平为 `path/METHOD`，路径 `rtrim('/')` 后精确匹配；新增端点必须同时写对路径层级与 HTTP 方法。
- 控制器：`controllers/` 一个文件一个端点，实现 `Framework\ControllerInterface`，签名 `__invoke(array $input): ResponseInterface`；可选 `validateInput()` 供框架统一校验。
- 响应：
  - `success($message, $data)` → `{ success: true, message, data }`
  - `data($payload)` → 直接返回 payload（如 `GET /api/items` 返回数组、`GET /api/tags` 返回按 id 的对象）
  - 两种形态并存，改接口前先看对应 controller，不要默认有统一包裹。
  - `GET /api/app-info` 附带 `latest_release`（`name` / `body` / `published_at` / `html_url`，来自 GitHub Releases API 最新 release 的说明 Markdown，与版本号共用 12 小时缓存；GitHub 不可达时为 null，前端降级展示，见 optimization.md O-4）。
- 中间件（`framework/bootstrap.php` 顺序）：CSRF → DatabaseMigrations → Authentication。
  - CSRF：写操作校验 `X-CSRF-TOKEN` 请求头（或 `csrf_token` 字段）；GET 跳过；token 同时写入 `CSRF-TOKEN` cookie。
  - Authentication：`users` 表非空即启用认证，未登录返回 401；`AuthLoginController`、`AppInfoController`（后者供登录页展示版本号，只含公开版本信息，PRD O-6）与 agent 态三个控制器（详见下方「服务器监控」条）跳过；数据库未初始化时跳过。
  - 会话：cookie 名 `link-navigator-session`，有效期 7 天。
- 数据层：`models/Repository.php`（SQLite PDO 查询）、`ItemCreator.php`、`TagCreator.php`。
- **待办**（PRD `docs/prd/todo.md`）：单表 `todos`（`id` / `text` / `done` 0|1 / `created_at` / `done_at` / `updated_at`）+ 索引 `idx_todos_done_created (done, created_at)`，建表与建索引合并为 `Repository::setupTodosTable()`（`IF NOT EXISTS`，`setupDatabase()` 与 `migrate()` 双写、每请求执行也幂等）。五个端点：`GET /api/todos`（`data()` 裸数组，`created_at DESC, id DESC`）、`POST /api/todos`、`PATCH /api/todos`（只切换完成，带 `text` 一律 400）、`POST /api/todos/delete`、`POST /api/todos/clear-done`（id 走请求体，Router 无路径参数），控制器 `TodosGetController` / `TodosPostController` / `TodosPatchController` / `TodosDeleteController` / `TodosClearDoneController`；入参校验与出参白名单在 `utils/TodoPayload.php`（trim、非空、`mb_strlen` ≤200 与前端 `maxlength=200` 同口径、`done` 布尔化、`done_at` 未完成保持 null），错误为普通中文 message + 400（不引入 `SL-` 错误码）。时间全部服务端 `date('Y-m-d H:i:s')` 写入；todos 仍走会话认证 + CSRF，**不在**认证 / CSRF / migrate / session 任一跳过名单；**不纳入备份恢复**（T9，routes 的 backup 分组与前端备份分区都不含待办）。
- **记事**（refinements-v0.1.3 R8）：待办模块内的第二个页签（侧栏显示名改为「记事」，内部模块 key 仍为 `todos`），数据存服务端明文。单表 `notes`（`id` / `title` / `content` / `created_at` / `updated_at`）+ 索引 `idx_notes_created (created_at)`，建表与建索引合并为 `Repository::setupNotesTable()`（`IF NOT EXISTS`，`setupDatabase()` 与 `migrate()` 双写、每请求执行也幂等）。四个端点：`GET /api/notes`（`data()` 裸数组，`created_at DESC, id DESC`）、`POST /api/notes`、`PATCH /api/notes`（部分更新，`title` / `content` 至少传一个）、`POST /api/notes/delete`（id 走请求体，Router 无路径参数），控制器 `NotesGetController` / `NotesPostController` / `NotesPatchController` / `NotesDeleteController`；入参校验与出参白名单在 `utils/NotePayload.php`（content trim 非空、`mb_strlen` ≤5000；title trim ≤100，为空时取内容首行并截断 100 字符；id 校验口径同 `TodoPayload::parseId`），错误为普通中文 message + 400（不引入 `SL-` 错误码）。时间全部服务端 `date('Y-m-d H:i:s')` 写入；notes 走会话认证 + CSRF，**不在**认证 / CSRF / migrate / session 任一跳过名单；**不纳入板块备份 / 恢复**（「随备份走」按随数据库备份理解）。
- **服务器监控**（PRD `docs/prd/server.md`）：六张表 `servers` / `server_metrics` / `server_disks` / `server_docker` / `server_connections`（长连接注册表）/ `server_groups`（分组字典，只建表 + 存量回填、不写种子，见下方「数据库迁移」条）；30 天明细清理挂在 `migrate()` 末尾顺带执行（决策 D4，到期直接删除、不建聚合表）。用户态端点：`GET /api/servers`、`POST /api/servers`、`PATCH /api/servers`、`POST /api/servers/delete`、`GET /api/servers/detail`、`GET /api/servers/metrics?server-id=&range=1h|6h|24h|30d`（前三档明细；30d 由 `Repository::getServerMetricsHourly()` 在 SQL 层按小时聚合，AVG/MAX 口径见方法注释，决策 D4 不建聚合表）、`POST /api/servers/token`（重置 Token：旧 Token 立即失效，新明文仅此次返回，响应 no-store）、分组字典 CRUD `GET/POST/PATCH /api/servers/groups` + `POST /api/servers/groups/delete`（响应 `{ groups: [{ id, name, sort, count }], total }`；重名 400、非空 400（允许删到 0 个分组））。列表 `groups` 按字典输出全部名称（为 0 也返回，未知分组不再被丢弃）；`POST/PATCH /api/servers` 字典外分组 400，分组为可选字段：缺省或空串存空串（未分组），不回落默认分组（R74 / D4）。Token 为 SHA-256 + 每服务器随机盐（`Utils/ServerToken.php`），用户态响应一律不返回哈希与盐（`Utils/ServerPayload.php` 白名单）；安装命令组装与 Hub 地址推导共用 `Utils/ServerInstallCommand.php`（新增与重置两个端点）。agent 态端点已注册并实现：`GET /api/agent/connect`（长轮询接入，Hub 每 2 分钟在连接上触发一次采集指令 `COLLECT_INTERVAL = 120`，R69；单次持有 50s：避开生产镜像 `Dockerfile.build` 的 `max_execution_time=60`，循环内每秒 `flush()` + `connection_aborted()` 自检兑现「断开即离线（秒级）」）、`POST /api/agent/report`（回传快照）、`GET /content/install-agent`（下发安装脚本）、`GET /content/install-agent-guide.md`（下发 AI 安装指南）——对应 `AgentConnectController` / `AgentReportController` / `InstallAgentController` / `InstallAgentGuideController` 四个类；前三个凭 `X-Agent-Token` 认证（`Utils/AgentAuth`，无效 Token 与不存在服务器返回逐字节一致的 401），指南端点无鉴权（供被监控机上的 AI 未登录读取，正文不含 Token）。四个类均已按类名加入 `AuthenticationMiddleware::$skip_auth_routes` 与 `CSRFMiddleware::$skipped_routes`（三个 GET 端点天然跳过 CSRF，仍显式注册保持名单完整）、`DatabaseMigrations` 的 migrate 跳过名单，以及 `framework/bootstrap.php` 按匹配到的控制器类名跳过 `startSession()`（长轮询每次新建并锁定 session 文件会堵住用户态请求）。连接注册表（`server_connections`，决策 D11）：每 Token 单活跃连接，`server_id` 唯一索引从存储层兜底；新连接注册即删旧行挤占，旧连接在长轮询循环内每秒自检 `isServerConnectionActive()`，发现被顶替即以 `reason=superseded` 结束让 agent 退避重连（防新旧 agent 热循环）；`connection_id` 是 Hub 生成的随机标识、不存 Token 明文；行带 `expires_at`（默认 60s > 持有 50s），`cleanupServerConnections()` 清过期行作为兜底，退出时按 (server_id, connection_id) 精确删除、不会误删挤占者的新行。安装脚本单一事实源为仓库根 `agent/install-agent.sh`：`InstallAgentController` 经 `ROOT_DIR . '/agent/install-agent.sh'` 读取、文本替换 `__HUB_URL__` 占位符注入 Hub 地址后以 `text/x-shellscript` 下发（`--hub-url` / `--token` 参数优先于环境变量兜底；缺失文件 500 + error_log）；AI 安装指南单一事实源为 `agent/install-agent-guide.md`，`InstallAgentGuideController` 同套机制读取、注入 `__HUB_URL__` 后以 `text/markdown; charset=utf-8` + no-store 下发；镜像内由 `Dockerfile.build` 分别 `COPY agent/install-agent.sh` 与 `COPY agent/install-agent-guide.md` 落到 `/var/www/html/agent/`，与 ROOT_DIR 解析一致（Go 源码 / go.mod / systemd 模板不进镜像）。CI（`.github/workflows/link-agent-release.yml`）随主版本 tag 产出 `link-agent-linux-amd64` / `link-agent-linux-arm64` 及同名 `.sha256` 上传同一 GitHub Release（D12；脚本在校验文件缺失时拒绝安装）。
- **分组字典 CRUD**（refinements-v0.1.2 §3.2）：账号库分组 `GET/POST/PATCH /api/account-groups` + `POST /api/account-groups/delete`（需账号库已初始化，未初始化 409；响应 `{ groups: [{ id, name, sort, count }], total }`，为 0 的分组也返回；**界面已无入口**——refinements-v0.1.3-2 R51 移除账号分组，端点与旧数据保留兼容，不要再加回 UI），服务器分组见上方「服务器监控」条；两组端点 id 一律走请求体（Router 无路径参数），重名 / 非空一律 400（账号库分组仍保留「至少保留一个分组」守卫，服务器分组允许删到 0 个）。
- **备份 / 恢复**（refinements.md §4）：新版按板块拆分——`GET /api/backup/{bookmarks,skills,servers}` 下发备份文件内容（`data()` 裸对象 + no-store，信封为 `module` / `version` / `exported_at` + 板块数据），`POST /api/backup/<module>/restore`（multipart：`file` + `mode`=merge/overwrite + `dry_run`，先预检分类再写库）。信封与文件名同源于 `Utils/BackupPayload.php`（`super-link-<module>-YYYYMMDD.json`）；恢复实现为 `utils/BookmarkRestorer.php`（旧 `POST /api/import/data` 与新书签恢复端点共用同一份解析 / 写库逻辑）/ `SkillBackupRestorer.php`（同名 Skill 按来源地址重拉最新版本，不动本地上传的）/ `ServerBackupRestorer.php`（保留原 Token 哈希与盐、overwrite 删备份外服务器与历史指标、执行阶段单事务）。兼容口径：旧 `GET /api/export/data` 响应不带 `module` 且标签已限定 `module='bookmarks'`（不再混入 Skill 标签），旧 `POST /api/import/data` 对缺 `module` 的旧文件补默认 `bookmarks`（固定合并语义），该适配只作用于旧端点；新恢复端点严格校验 `module`，缺失 / 不匹配一律 400。预检（`dry_run`）响应为扁平分类 `{ new, same, skipped, updated?, failed? }` + `items`，执行响应为 `{ items, summary }`，前端在 `mainStore.restoreRequest` 统一归一化；服务器恢复遇到字典外分组自动建组并回 `groups_created`，账号库 `.slvault` 导入同名字段同口径，前端在恢复预检 / 结果与账号库导入提示里展示新增分组数。`Repository::deleteServer()` 用 `inTransaction()` 判断是否自开事务，允许被 `ServerBackupRestorer` 的外层事务嵌套调用（PDO 嵌套 `beginTransaction` 会抛异常）。待办（todos）**不纳入**备份恢复：新增板块时不要把它加进 `BackupPayload`、备份路由与 `SettingsBackupSection`。记事（notes）同口径**不纳入**板块备份 / 恢复（仅随数据库整体备份）。
- **GitHub 网络访问设置（PRD O-5 + refinements-v0.1.3 R19）**：`app_settings` 表（key/value）存 `github_access_mode`（auto/proxy/direct）、`github_proxy_prefix`、`app_update_check`、`outbound_proxy_type`（none/http/socks5）、`outbound_proxy_url`；读取走 `Config::getGithubAccessMode()` / `getGithubProxyPrefix()` / `isAppUpdateCheckEnabled()` / `getOutboundProxyType()` / `getOutboundProxyUrl()` / `getOutboundProxyForCurl()`（数据库优先，环境变量仅初始默认值，非法值 error_log 后回退；出站代理类型缺省时由 `HTTP_PROXY` / `HTTPS_PROXY` 的 scheme 推断）。接口 `GET/POST /api/settings/network`（响应含全部五个字段，出站代理两字段为追加，旧前端只读旧字段仍可用）、`POST /api/settings/network/test`（refinements-v0.1.3 R15：改为 `git ls-remote --heads` 探测固定仓库 `https://github.com/super-mortal/super-link.git`（本项目仓库），不接受任意 URL；超时 12s、`GIT_TERMINAL_PROMPT=0`，与 clone 共用同一套加速前缀 / 出站代理叠加逻辑，不受理「首页 HEAD 200 但仓库不可达」的假通过；direct / proxy 分别探测，auto 两项都测，响应 `data.method = 'git-ls-remote'` + `results.{direct,proxy}`（`Probe = kind/target/reachable/elapsed_ms/exit_code/error`），并保留 `reachable` / `target` / `elapsed_ms` / `error` 兼容字段取结论项；探测参数以请求体优先、缺省回落已保存配置；不创建本地目录或缓存）。`GitHelper` 的 clone/fetch 按三档执行加速前缀：direct 不用前缀、proxy 始终加 `git -c url.<前缀>.insteadOf=...`、auto 先短超时（10s）直连失败再走前缀；前缀只改写 `github.com` / `codeload.github.com` 两类原始地址，`.git/config` 与 `source_url` 始终是原始地址。**出站代理是独立的一层**：设置后所有档位的 git 网络命令都叠加 `-c http.proxy=<url> -c https.proxy=<url>`（direct 只表示不用加速前缀，不代表绕过出站代理），版本检查 / Release 说明（`fetchAppUpdateInfo`）与 Watchtower 更新调用（`AppUpdateController`）经 Guzzle `proxy` 选项使用同一份 `Config::getOutboundProxyForCurl()`；地址只接受 http/https/socks5/socks5h（socks5 统一规范为 `socks5h://`，DNS 交给代理），允许 `user:pass@host:port`，密码明文存库。
- **数据库迁移**：`DatabaseMigrations` 中间件每次请求调用 `Repository::migrate()`，做幂等的建表/建索引/删除旧列（如 `items.image`）。改表结构时：新库走 `setupDatabase()`，老库在 `migrate()` 里补增量逻辑，必须可重复执行并兼容已有数据库。两处 v0.1.2 专项：`server_groups` 只建表、不写种子（R74 起全新库为空），每次回填 `servers.group_name` 里字典缺的名称（`INSERT OR IGNORE`，空串不建组、被用户删掉的分组不会被复活）；`accounts.favorite` 先探测列再 `ALTER TABLE ... DROP COLUMN`，SQLite < 3.35 删不掉时保留列并 `error_log`（代码已不读写，禁止为删列重建表以免丢密文）。
- **标签按模块隔离**（PRD O-9）：`tags` 表有 `module` 列（`bookmarks` / `skills`，默认 `bookmarks`），唯一索引为 `(module, title, parent)`（`idx_tags_module_title_parent`，取代旧 `idx_tags_title_parent`）；标签接口按模块过滤，账号库不接入 `tags`。
- 错误码：**仅 Skill 相关接口与 `utils/Skill*`、`GitHelper` 使用 `[SL-XXX-NNNN]` 形式的错误码**（如 `SL-SKL-0005`、`SL-SEC-0003`）；其他接口返回普通中英文 message。JSON 请求异常统一返回 `{ success: false, message, error }`，HTTP 状态码取自异常 code。「JSON 请求异常」含框架 `getInput()` 对**非对象 JSON 请求体**（数字 / 字符串 / null）的统一 400：`array_merge` 抛出的 TypeError 继承 `Error` 而非 `Exception`，`run()` 的 `catch (Exception)` 捕获不到，必须在框架层显式拦截，否则会以 500 HTML 暴露（影响全部 JSON 端点，含 agent 回传）。
- Skill 文件：安装在 `storage/skills/`，GitHub 来源保留 `.git` 用于检查更新；上传支持 `.zip` 与文件夹（文件夹在浏览器端用 `fflate` 打包后走同一 zip 上传接口，后端解析逻辑不变），同名覆盖。
- **Skill「更新到最新」（refinements-v0.1.3 R14）**：`SkillInstaller::updateFromGithub()` 在 `fetchHead()` 后先比较远端 HEAD（7 位）与行内 `fingerprint`，一致时不 `reset`、不写 meta，返回 `{ skill, updated: false }`；不一致才更新并返回 `updated: true`。调用点两处——`SkillsUpdateController` 汇总 `updated` / `already_latest` 并新增同名字段（全部已最新时 message 为「已是最新版本」，`updated` 语义为实际更新数量），`SkillBackupRestorer` 不消费返回值。前端 `mainStore.updateSkill` 返回 `{ ok, updated, reason, message }`：`SL-IO-0004` / 403 / 超时 / fetch TypeError 归为「网络不可达」并给「去设置 → 网络」入口（`openSettings('network')`），其余错误透传后端原文，调用方不重复弹 toast；`SkillDetail` 记录最近检查结果（sessionStorage），已最新时禁用「更新到最新」并显示解释。
- **Skill 安装任务态（refinements-v0.1.2 §4.4 方案 B）**：`POST /api/skills/install` 不再同步 clone，改为建 `skill_install_tasks` 行（status / stage / message / 时间戳）+ `exec` 拉起 `utils/skill_install_worker.php <taskId>`（只接受数字 id、调用方 `escapeshellarg`；镜像 `Dockerfile.build` 已 `COPY utils utils`，worker 随目录入镜像），立即返回 `{ task, task_id }`；`GET /api/skills/install/status?task-id=`（等价路径 `GET /api/skills/install-status?id=` 亦已注册）返回真实阶段（`connect` / `clone` / `verify` / `write`）与 `elapsed_seconds`。worker 以 pending→running 原子认领防双跑，启动失败把任务置 failed 并写错误摘要；同来源 / 同名进行中任务 400，超时 10 分钟与历史行清理挂在查询端点与 `migrate()` 兜底。前端 `InstallSkillDialog` + `InstallSkillProgress` 轮询该端点。
- `views/` 仅保留服务端错误页：`views/layouts/primary.php`、`views/pages/error.php`；正常 UI 100% 在前端。
- PHP 代码用 **tab 缩进**（与前端 2 空格不同，各随其便）。

### 被监控端 agent（`agent/`，Go）

- `agent/` 是仓库内独立 Go module（模块名 `github.com/super-mortal/super-link/agent`，`go.mod` 声明 `go 1.23` 保守下限），**零第三方依赖**：采集全部走标准库（`/proc`、cgroup 文件、`net/http`、`encoding/json`），Docker 采集直连 Docker Engine API（默认 Unix socket，支持 `DOCKER_HOST` 的 `unix://` / `tcp://`），不用 SDK、不用 `docker stats` CLI（决策 D2）；采集器不写 `//go:build linux`，Windows 开发机上 `go vet` / `go test` / 交叉编译均可通过（决策 D8 只部署 Linux）。采集口径（R78 / R93）：容器根盘 `overlay` 照常上报 `/`；`USE_CGROUP=auto`（默认）时容器内 CPU / 内存 / Swap 读 cgroup、宿主机读 `/proc`，读不到留空并记录原因；负载 / 开机时长在容器内为宿主值；CPU 核数为容器可见核数且与 cgroup CPU 百分比同分母；Docker socket 未挂载时 Docker 区为空且不刷屏。
- 构建：本地 `go build -o link-agent .`；交叉编译 `CGO_ENABLED=0 GOOS=linux GOARCH=amd64|arm64 go build -ldflags "-X main.version=<tag>" -o link-agent-linux-<arch> .`（版本经 ldflags 注入，未注入为 `dev`；Hub 详情页据此做落后提示，D12）。提交前门槛：`gofmt -l . && go vet ./... && go test ./...`。CI 见 `.github/workflows/link-agent-release.yml`（在 `agent/` 目录内构建，仓库根无 go.mod）。
- 长轮询协议基准在 `controllers/AgentConnectController.php` 与 `AgentReportController.php` 文件头注释，agent 侧对应 `main.go` 的 `connectOnce` / `collectAndReport` 与 `protocol.go`：connect 建连（Token 只走 `X-Agent-Token` 头）→ 逐行读 ndjson（保活空行跳过）→ `collect` 指令（Hub 每 2 分钟一次，`COLLECT_INTERVAL = 120`）触发全量采集并经 POST report 回传 → 结束行按语义行动（reconnect 立即重连 / superseded 退避；401 停止重连、403 暂停退避）。
- `agent/install-agent.sh` 是三处落位的同一份文件：仓库根单一事实源、Hub `/content/install-agent` 内容路由下发（镜像内经 `Dockerfile.build` COPY 到 `/var/www/html/agent/`）、CI 产物命名以它为准；`agent/link-agent.service` 与脚本内嵌 unit 逐字节一致，改一边必须改另一边。`agent/install-agent-guide.md` 是 AI 安装指南单一事实源，同样经 `Dockerfile.build` COPY 到镜像并由 `/content/install-agent-guide.md` 下发（正文用 `__HUB_URL__` 占位、不含 Token）。安装脚本按环境自动分 systemd / 容器两分支：宿主机写 unit 并 `enable` / `restart`；无 systemd 的容器内先停旧进程，再 `setsid` 后台启动、PID 写 `/run/link-agent.pid`、日志落 `/var/log/link-agent.log`（经 `LINK_AGENT_LOG`，不记录 Token），容器重启后需重跑安装命令（不做 entrypoint / cron）。两条分支都先下载到临时目录并校验 SHA-256，再同目录原子 `mv` 覆盖；`RELEASE_BASE` 受主机白名单约束（默认仅 `github.com`，镜像源需显式加入 `RELEASE_ALLOWED_HOSTS`）。指南本身不写死运行环境：AI 必须先执行 §0.5 环境画像（根盘类型 / PID 1 / 容器 / K8s / 调度器 / 持久挂载），按 §3.2 决策树选择标准或持久化安装（§3.3），按 §5 自启矩阵判断能否开机自启；无法持久化或无法自启时必须明确声明偏差，并输出「安装位置 / 持久化位置 / 自启方式」三行汇报。目录结构 / 配置键 / 安装流程详见 `agent/README.md`。

## 常见任务

- **新增 API**：`routes.php` 注册 → `controllers/` 新建控制器 → `store/api.ts` 加 endpoint → `mainStore` 加方法；确认响应 envelope 与前端调用方一致。
- **新增前端模块**：`lib/modules.ts` 增加配置并加入 `MODULE_KEYS`；侧栏图标在 `components/Sidebar/ModuleSwitcher.tsx`；数据加载与 API 方法补在 `mainStore`；后端补路由/控制器/存储。
  账号库这类「独立路由 + 需解锁」的模块：侧栏点击走 `navigate` 而不是 `store.setModule`（不过 `ModuleList`，由 `components/Account/AccountVaultList.tsx` 自建列表外壳），侧栏分区按路由切换（`AppSidebar` 里 `isAccountsRoute` 决定渲染 `NavTags` 还是 `NavPlatforms`）。
  账号库列表外壳复用 `Table/Controls` 的视图 / 搜索 / 排序 / 分页 / 批量条与 `moduleColumns.tsx` 列集合，但搜索 / 平台 / 排序走服务端（`fetchAccounts` 带参，密文字段不可搜；`group` 参数保留在 store / 后端但界面无入口，R51），分页仍在前端（后端返回全量过滤结果），默认卡片视图（R23）；锁定态不渲染列表。账号弹窗 / 账号卡片的字段与结构（无分组、无发行方、账号密码同排、六槽位、动态码胶囊、授权行内编辑）见上方组件库条，改这些形态要五视图一起核对。
  服务器监控（决策 D5）是同类「独立路由」参照，但**不进模块注册表**（无 `ModuleConfigType`）：侧栏入口是 `ModuleSwitcher` 里 `MODULE_KEYS.map` 之外的独立行（点击 `navigate('/servers')`，高亮按 `location.pathname.startsWith('/servers')` 判定；服务器路由下三个模块行均不高亮，点模块行会 `navigate('/')` 回列表——只 `setModule` 不跳转会导致页面无反应）；侧栏分区由 `AppSidebar` 按路由切换为分组筛选（`AppSidebar.tsx` 内 `NavServerGroups`：`store.serverGroupDict` 字典 + `store.serverGroups` 计数，为 0 也展示，无「全部」行，再点取消）；选中分组存 `store.serverListParams.group`，点击即 `fetchServers` 重拉，task11 列表页直接消费；进入服务器路由时 `AppSidebar` 与 `ServerListPage` 都调 `ensureServersLoaded`（列表 + 分组字典同源，同帧并发只发一次请求）；列表 / 详情页在 `components/Server/` 自建外壳（不过 `ModuleList`，无解锁态、不再自套 `Dashboard`）。
  记事是「普通模块 + 独立外壳 + 内部页签」的参照：进注册表、路由仍 `/`，由 `ModuleList` 分发到 `components/Todo/TodoList.tsx`（自建工具栏 / 内容，不过通用三布局），模块内「待办 / 随手记」由 `store.todoPane` 切换、侧栏第二区按 `store.module === 'todos' && store.todoPane === 'todos'` 渲染 `TodoOverview`（随手记页签留空）；**不要**照搬账号库的 `navigate` + 解锁态。
- **改模块文案/字段**：只改 `lib/modules.ts`；表格列、字段勾选、卡片/列表门控都由它派生。
- **改排序**：同时改 `lib/modules.ts` 的 `sorts` 与后端控制器里的排序映射（如 `SkillsGetController::SORTS`）。
- **改表结构**：`Repository::setupDatabase()` + `Repository::migrate()` 双写，保证新库与老库都能升级。
- **改上传限制**：前端 `InstallSkillDialog` 的 `MAX_ARCHIVE_SIZE`（当前 32MB）与服务端上限保持一致；文件夹上传在打包后再校验同一上限。

## 约定与注意事项

- 注释与面向用户的文案用**中文**；用户提示统一 sonner toast。
- **界面不写解释性小字**：不要在产品界面堆「说明 / 提示 / 注释」类的小号灰字（如 Token 保存规则、安装脚本行为、备份包含什么）。只保留必要的操作、状态与不可逆操作的确认信息，其余说明留在文档与 PRD。
- **能复用的 UI 必须组件化**：页面组件只做组合，不堆叠大段 JSX；重复出现的行、按钮、弹窗、徽章抽成组件或纯函数，禁止复制粘贴。
- 新增或修改非显而易见的逻辑时补中文注释，说明原因、边界条件与安全注意事项，不要逐行翻译代码。
- 未经用户明确许可不得 `git push` 或任何远程写操作。
- 后端接口变更注意兼容：前后端可能不是同一版本，接口语义变化要在注释里说明。
- 新增/修改 UI 时保持暗色主题可用，禁止硬编码亮色。
- Skill 上传上限 32MB：前端常量与服务端限制保持同步，改动需两边一起改。
- 服务端时间字符串（`Y-m-d H:i:s`）展示时直接截取前 16 位，**不要** `new Date()` 后重排（浏览器时区会二次换算）。
- **截图验证产物必须清理**：任务过程中产生的截图、录屏、临时 HTML、浏览器 profile、比对脚本等只用于过程校验，任务结束前必须全部删除，不得留在仓库或系统临时目录；提交前用 `git status` 确认没有残留。

## 不要提交

`.gitignore` 已配置以下内容，保持不入库：

- `storage/`（仅 `.gitignore` 例外）、`.env` / `.env.*`
- `vendor/`、`.idea/`、`.DS_Store`、日志与临时文件
- `mockups/`（本地纯 HTML 原型与演示，不属于产品代码）
- `.super-agent/`、`.workbuddy/`（本地协同/记忆工作区）
- 前端 `node_modules/`、`dist/`、`*.tsbuildinfo`、`public/dist/`

`AGENTS.md` 已纳入仓库，修改后随对应变更一起提交。
