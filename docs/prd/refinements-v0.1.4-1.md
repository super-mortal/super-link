# v0.1.4 需求与修复（第 1 部分）

> 本文档承接 v0.1.3 的 R1–R71，决策编号从 **R72** 起连续。本文件是 v0.1.4 第 1 批需求与修复的唯一事实源。
>
> **当前阶段**：只完成 PRD 与 `mockups/` 本地 HTML 原型，未修改生产代码；生产实现需用户另行确认。

## 1. 背景与目标

用户在 v0.1.3 实际使用中反馈了四组问题，均来自真实操作路径：

1. **网络设置入口分裂**：「加速前缀」卡里选完预设后找不到测试连接；测试按钮实际在下一张「出站代理」卡底部，测试结果又显示回「加速前缀」卡；两张卡看起来像同一功能。
2. **测试目标不是自己的项目**：测试连接固定探测 `octocat/Hello-World`，用户希望默认改为本项目仓库地址。
3. **服务器分组被预置**：全新安装后侧栏直接出现「家庭 / 公网 / 公司 / 归档」四个分组，用户不需要初始分组。
4. **两处布局溢出**：账号库「设置主密码」页在常规窗口高度下出现整页滚动；添加服务器成功后的安装指引弹窗里，长安装命令横向撑出弹窗、复制按钮被裁掉。

本批目标：把网络设置的「配置 / 测试 / 保存」关系理顺，测试目标改成本项目仓库；服务器分组改为全新库 0 个分组；锁定页与安装指引弹窗在常规桌面尺寸内不产生横向溢出和整页滚动。

## 2. 已确认决策

| # | 决策 | 说明 |
|---|---|---|
| D1 | 加速前缀与出站代理各自独立设置、独立测试 | 两张卡各自包含「配置 + 测试按钮 + 本卡结果」；测试结果只落在本卡，不再出现「底部一起测试、顶部一起显示」；保存统一放在网络分区底部一次提交 |
| D2 | 测试目标固定为本项目仓库 | `https://github.com/super-mortal/super-link.git`；仍然只接受服务端固定常量，不接受任意 URL（避免被当作 SSRF 探测器），但目标地址在界面上明示 |
| D3 | 服务器分组不再预置默认值 | 全新数据库 `server_groups` 为空；已有库不动，已创建 / 已删除的分组都不回填、不复活 |
| D4 | 允许删除最后一个分组，并支持未分组服务器 | 去掉「至少保留一个分组」守卫；`group_name` 允许为空，新增 / 编辑服务器可选「未分组」；0 分组时也能直接添加未分组服务器；侧栏分组为空时隐藏分区 |
| D5 | 账号库设置主密码 / 锁定页在内容区内居中且不整页滚动 | 容器高度改为内容区高度，压缩卡片间距；极矮窗口仍允许主内容区内部滚动兜底 |
| D6 | 安装指引弹窗长内容只在代码块内部横向滚动 | 代码块获得可收缩宽度，复制按钮固定在右侧常显；AI 提示词保持自动换行 |
| D7 | 本批只改文档与原型 | 生产代码按 §5 的顺序在用户确认后实施 |

## 3. 条目说明

### R72 网络设置：测试入口、结果与配置归位

**问题**

- 在「加速前缀」卡点击任一预设后，卡内没有「测试连接」按钮，用户以为功能消失；
- 按钮实际位于「出站代理」卡底部，而测试结果又渲染在「加速前缀」卡内，入口 / 结果 / 配置三者分离；
- 「加速前缀」与「出站代理」两张卡视觉结构相近，用户无法判断是不是同一功能。

**根因（静态定位）**

- R18 在「加速前缀」卡加入预设按钮，R19 又在同一文件加入「出站代理」卡，并把 `测试连接` 放进了出站代理的 `CardFooter`：`frontend/src/components/Settings/SettingsNetwork.tsx` L402–L411；
- 测试结果 `testResult` 的渲染位置仍在加速前缀卡的 `CardContent`：同文件 L331–L351；
- 两轮需求叠加后，按钮与结果分属不同卡片，文案也没有并列解释两种代理的差异。

**方案**

网络分区改为「每张卡自带设置 + 测试 + 保存」，不再新增独立测试卡：

1. **GitHub 访问策略**（保持现状）；
2. **加速前缀**：
   - 预设胶囊 + 输入框 + 说明；
   - 卡内「测试连接」：按当前访问策略探测直连 / 加速代理两路，结果显示在本卡；
   - 测试结果上方常显「测试目标：`https://github.com/super-mortal/super-link.git`」，加速代理档位显示拼接后的地址；
3. **出站代理**：
   - 类型切换 + 地址 + 说明；
   - 卡内「测试代理」：以 `direct` 模式携带当前出站代理调用同一测试端点，只取 `direct` 结果（即经出站代理访问 GitHub），结果显示在本卡；
4. **版本检查**（保持现状）；
5. **保存设置**：网络分区底部统一一个按钮，一次提交访问策略、加速前缀、出站代理与版本检查。

两卡的结果状态必须分开保存（如 `prefixTestResult` / `outboundTestResult`），任一卡片测试只更新自己的结果，不能覆盖或串到另一张卡。

文案明确区分两者：

- **加速前缀**：只改写 `github.com` / `codeload.github.com` 的下载地址（`insteadOf`），不改变网络出口；
- **出站代理**：网络层代理，作用于 git、GitHub API（版本检查 / Release 说明）与更新调用，与加速前缀可叠加。

**影响**

- `SettingsNetwork.tsx` 卡片结构与测试状态拆分；
- 后端仍使用同一测试端点，无需新增接口；出站代理测试复用 `direct` 探测结果；
- 保存按钮从「出站代理」卡底部移到网络分区底部，语义仍是一次提交全部网络配置。

**验收**

- 选择任一预设后，加速前缀卡内的「测试连接」按钮始终可见、可点击；
- 测试结果与按钮同卡展示，不再出现在其他卡片；
- 两张配置卡的说明能直接看出「地址改写」与「网络代理」的区别；
- 保存后刷新页面，四项配置均保持。

### R73 测试连接目标改为本项目仓库

**问题**

- 测试连接固定探测 `https://github.com/octocat/Hello-World.git`，与用户实际关心的项目无关；
- 界面上没有展示测试目标，用户不知道在测什么。

**根因（静态定位）**

- `controllers/SettingsNetworkTestController.php` L29：`const PROBE_REPOSITORY = 'https://github.com/octocat/Hello-World.git';`
- 前端只在结果区显示「可达 / 耗时」，未回显 `target`。

**方案**

- 服务端常量改为本项目仓库：`https://github.com/super-mortal/super-link.git`；
- 仍然只使用固定常量，**不新增任意 URL 输入**，保留防 SSRF 的约束；
- 前端在加速前缀 / 出站代理卡的测试区域常显测试目标；加速代理档位显示 `前缀 + 目标` 的完整拼接地址；
- 说明文案补一句：测试的是 GitHub 主机与代理链路，Skill 安装使用的是同一套网络路径。

**影响**

- 后端仅改一个常量与注释；
- 前端增加目标展示，不改变接口字段（`data.target` 已有）。

**验收**

- 直连 / 加速代理的 `target` 均为本项目仓库（代理档位为拼接后的地址）；
- 界面能看到当前测试目标；
- 不提供任意 URL 输入入口。

### R74 服务器分组不再预置默认分组

**问题**

- 全新安装后，服务器侧栏默认出现「家庭 / 公网 / 公司 / 归档」四个分组，用户不需要；
- 用户手动删到只剩一个后，无法继续删除，只能留下一个无用分组。

**根因（静态定位）**

1. `models/Repository.php` L4026–L4038：`setupServerGroupsTable()` 建表后直接调用 `seedServerGroups()`；
2. 同文件 L3164–L3168：`migrate()` 每次请求都会再调一次 `seedServerGroups()` 兜底；
3. 同文件 L4047–L4063：空表时写入四个默认分组；
4. 同文件 L3986：`servers.group_name` 新库默认值写死为 `'家庭'`；
5. `controllers/ServerGroupsDeleteController.php` L47–L49：只剩一个分组时 400，无法删到 0；
6. `Repository::createServer()` L1756–L1766 在未传分组时回落到 sort 最小的分组，`getDefaultServerGroup()` L1612–L1622 的注释假设「迁移总会补种子」。

**方案**

1. `setupServerGroupsTable()` 只建表，不再写种子；
2. `migrate()` 删除 `seedServerGroups()` 调用；保留 `backfillServerGroups()`，只把 `servers.group_name` 里实际存在的名称补进字典；
3. `servers.group_name` 新库默认值由 `'家庭'` 改为 `''`（已有库列默认值不改，不影响存量数据）；
4. 删除 `ServerGroupsDeleteController` 的「至少保留一个分组」守卫；非空分组仍返回 400；
5. **分组可选**：`createServer()` 不再自动回落默认分组；`ServerPayload::parseCreate()` / `parseGroup()` 允许缺省或空串，`group_name` 存 `''`；`parsePatch()` 允许显式传空串把服务器改回未分组；
6. `getDefaultServerGroup()` 与 `seedServerGroups()` 若不再有其他调用方则删除，避免留下「迁移总会补种子」的过时假设；
7. 前端 `ServerFormDialog`：分组选择器增加「未分组」选项；0 分组时默认未分组，也可以点「＋ 新建分组」创建；提交不再强制分组；
8. 侧栏 `AppSidebar` 的 `NavServerGroups`：分组列表为空时不渲染整个「分组」分区（连标题一起隐藏）；未分组服务器不产生额外的侧栏行；
9. 保留既有行为：已存在但计数为 0 的分组仍展示；备份恢复遇到字典外分组仍自动建组，空分组按未分组建回。

**兼容性**

- 全新库：0 个分组，侧栏无分组区；
- 已有库：现有分组原样保留；用户之前删掉的种子分组不会被下一次 `migrate()` 复活；
- 账号库分组（`account_groups`）不受影响，仍保持原有种子逻辑（界面已无入口）。

**边界情况**

- 0 分组 + 新增服务器：可以直接选「未分组」提交，也可以当场新建分组；
- 删除最后一个空分组：允许，删除后侧栏分组区消失；
- 已有服务器所属分组：编辑服务器时可改成「未分组」；
- 备份恢复：自动建组逻辑不变，空分组按未分组建回。

**验收**

- 全新数据库启动后 `GET /api/servers/groups` 返回空列表，侧栏不出现「分组」标题；
- 删除最后一个空分组成功，`server_groups` 变为 0 行；
- 0 分组时可以直接添加未分组服务器；编辑时可把已有服务器改回未分组；
- 已有库升级后分组列表与升级前一致。

### R75 账号库设置主密码页单屏居中

**问题**

- 账号库「设置主密码」页在常规桌面窗口下出现整页纵向滚动条，卡片没有在内容区垂直居中。

**根因（静态定位）**

- `frontend/src/components/Account/VaultLockScreen.tsx` L33 使用 `min-h-screen`；
- 该页面挂在 `layouts/Dashboard.tsx` L132 的 `<main className="no-scrollbar h-full">` 内，`min-h-screen` 等于 100vh，再加上顶部工具栏高度后必然超过内容区，触发外层滚动；
- `CardContent` 的 `gap-6` 与统计卡片留白偏大，进一步放大高度。

**方案**

- 容器由 `min-h-screen` 改为 `min-h-full`（必要时补 `h-full`），在 Dashboard 内容区内居中；
- `CardContent` 间距 `gap-6` 收紧为 `gap-4` / `gap-5`，统计卡片与说明文字同步压缩；
- 极矮窗口（内容区高度不足）仍由 `main` 的滚动兜底，但不出现整页横向 / 双层滚动；
- 同步修正组件文件头「不挂在 Dashboard 侧栏里」的过时注释（当前账号库路由已统一挂在 Dashboard 下）；
- 原型同步收紧 `.vault-lock`、`.vault-lock-card`、`.vault-lock-body` 的内边距与间距。

**验收**

- 1280×720、1024×768 下设置主密码页无整页滚动条，卡片在内容区垂直居中；
- 360×640 下内容仍可完整访问（必要时内容区内部滚动）；
- 解锁态锁定页同样不产生整页滚动。

### R76 安装指引弹窗：长内容行内滚动 + 复制按钮可见

**问题**

- 添加服务器成功后的安装指引弹窗中，一行安装命令横向撑出弹窗边界，被右侧裁切；
- 命令右侧的「复制」按钮不可见；
- 代码块没有出现预期的横向滚动条。

**根因（静态定位）**

1. `frontend/src/components/ui/dialog.tsx` L51：`DialogContent` 使用 `grid` 布局；
2. `ServerTokenGuide` 根节点与各 `section` 都没有 `min-w-0`，grid 子项默认 `min-width:auto`；
3. 安装命令是 `whitespace-nowrap` 的长字符串，把 grid 轨道撑到 min-content 宽度；
4. `ServerFormDialog.tsx` L158 在「已创建」态给 `DialogContent` 加了 `overflow-x-hidden`，只负责裁切，不会让内部代码块获得可收缩宽度；
5. 结果：代码块自身的 `overflow-x-auto` 没有生效，整行连同复制按钮一起被裁掉。

**方案**

- `ui/dialog.tsx` 的 `DialogContent` 增加 `grid-cols-[minmax(0,1fr)]`，让所有弹窗的 grid 轨道允许收缩（全局收益，行为不变）；
- `ServerTokenGuide` 根节点与三个 `section` 补 `min-w-0`；
- 代码块保持 `min-w-0 flex-1 basis-0 overflow-x-auto whitespace-nowrap`，复制按钮保持 `shrink-0`；
- AI 提示词代码块保持 `whitespace-pre-wrap break-words`，不横向滚动；
- `ServerFormDialog` 的 `overflow-x-hidden` 保留为兜底，但不再依赖它；
- 同一组件被 `ServerResetTokenDialog` 复用，两处一并生效；详情页 `ServerInstallCard` 的命令块按同一口径回归检查。

**验收**

- 360 / 768 / 1280 三种宽度下，安装命令只在代码块内部横向滚动，复制按钮始终可见；
- AI 提示词自动换行，不撑宽弹窗；
- 弹窗与页面均不出现横向滚动；
- Token 行、安装命令、AI 提示词三块的复制按钮位置一致。

### R77 容器内安装 link-agent（阻塞安装）

**问题**

- 在容器环境执行安装指南时，第 3 步检测到 `/run/systemd/system` 不存在，指南要求 AI 停止并声明「本版本不支持容器内安装」；
- 用户明确：容器内安装是允许的，第一版可以安装，本轮只要求修正磁盘读取口径，不应把容器安装一并禁掉。

**根因（静态定位）**

1. `agent/install-agent-guide.md` L55：缺少 `systemctl` 或 `/run/systemd/system` 不存在时，要求确认容器后停止，并明确「不要用 nohup 等方式强行启动」；
2. 同文件 L148：FAQ 直接写「本版本不支持，请改在宿主机安装」；
3. `agent/install-agent.sh` L122–L124：硬性要求 `systemctl` 与 `/run/systemd/system`；
4. 同文件 L192–L242：安装流程写死 systemd unit、`systemctl daemon-reload` / `enable --now` / `restart`；
5. 结果：容器内即使有 `systemctl` 二进制、没有 systemd PID 1，也会在环境检查阶段直接退出。

**方案**

安装脚本按托管方式分两条分支：

- **systemd 分支**（保持不变）：`command -v systemctl` 且 `/run/systemd/system` 存在时，写 unit、`daemon-reload`、`enable --now` / `restart`；
- **容器分支**（新增）：
  1. 同样安装二进制到 `/usr/local/bin/link-agent`、写入 `/etc/link-agent/config`（600）；
  2. 停掉旧进程：优先读 `/run/link-agent.pid`，`kill` 后等待退出，再用 `pgrep -f /usr/local/bin/link-agent` 兜底；
  3. 启动：`setsid /usr/local/bin/link-agent >>/var/log/link-agent.log 2>&1 < /dev/null &`，PID 写入 `/run/link-agent.pid`；
  4. 等待 2 秒用 `kill -0` 验证进程存活，失败时输出日志末尾并 `exit 1`；
  5. 输出容器内的停止 / 重启 / 查看日志命令；
  6. 容器重启后不会自动拉起：文档明确要求把启动命令加入容器 entrypoint，或重启后重新执行安装命令；检测到 `crontab` 时可追加 `@reboot`（可选，不强制）。

安装指南同步调整：

- 第 3 步：容器环境标记为可安装，继续执行，不再停止；
- 安装章节：分别说明 systemd 托管与容器内后台进程两种方式；
- 验证 / 卸载章节：按分支给出 `systemctl` 或 `kill -0` + `tail` 命令；
- FAQ：删除「不支持容器」条目，改为容器重启后如何恢复。

**影响**

- `agent/install-agent.sh` 新增容器分支；
- `agent/install-agent-guide.md` 第 3/4/5/6/7 节同步；
- `agent/README.md`、`docs/prd/server.md`（D2 / §5.2）、`AGENTS.md` 同步「systemd 或容器内常驻进程」；
- 宿主机 systemd 安装路径行为不变。

**验收**

- 无 systemd 的容器内执行安装命令后进程保持运行，Hub 显示在线；
- 容器内重复安装会停旧进程并启动新进程；
- 宿主机安装仍走 systemd，`systemctl is-active` 为 active；
- 日志不含 Token。

### R78 容器根盘 overlay 采集

**问题**

- 容器内根文件系统是 `overlay`，磁盘区上报空数据（「0 个挂载点 / 等待首次上报后展示」），但 CPU / 内存 / 网络正常；
- 参考项目 beszel 的 agent 在容器内可以上报根盘用量，不应该直接判空。

**根因（静态定位）**

- `agent/disk.go` L52–L59 的 `excludedFsTypes` 与 L63–L71 的 `excludedFsNames` 都包含 `overlay`；
- 同文件 L227–L234：根盘命中排除清单时直接返回空列表并写警告；
- R64 的目标是「只保留根盘、去掉 NFS / CSI / bind 噪声」，overlay 是容器根盘本身，不应随噪声一起排除。

**方案**

- 从 `excludedFsTypes` / `excludedFsNames` 中移除 `overlay`，其余伪文件系统（proc / sysfs / tmpfs / devtmpfs / squashfs）保留；
- 更新 `agent/disk.go` 文件头注释：容器根盘 overlay 按真实根盘上报，对齐 beszel；
- 更新 `agent/disk_test.go`：overlay 根盘 fixture 由「返回空列表」改为「返回一条 `/` 记录」；零块设备仍为空；
- `docs/prd/server.md` §5.3 与 `AGENTS.md` 同步「容器 overlay 根盘照常上报」的口径；
- Docker 采集依赖 `/var/run/docker.sock`，容器未挂载时 Docker 区为空属预期，不在本条修复范围。

**验收**

- 容器内上报一条根盘 `/`，含总量与已用；
- 宿主机上 NFS / CSI / bind 等非根挂载仍不上报；
- `cd agent && gofmt -l . && go vet ./... && go test ./...` 通过。

### R79 详情页「接入信息」标题竖排

**问题**

- 实际页面右侧「接入信息」标题被压成一字一行（竖排），与本地原型不一致；
- 同一行的「复制安装命令 / 复制 AI 提示词」按钮仍然横排，导致标题被挤到只剩一个字符宽。

**根因（静态定位）**

- `frontend/src/components/ui/card.tsx` L20：`CardHeader` 在存在 `CardAction` 时使用 `grid-cols-[1fr_auto]`；
- 同文件 L40：`CardAction` 是固定右列、单行布局；
- `ServerInstallCard.tsx` L97–L106：`CardAction` 内放两个长文字按钮，右列宽度超过卡片可用宽度；
- 标题所在的 `1fr` 列被压缩到 min-content（一个中文字符宽），中文逐字换行形成竖排；原型使用 `flex-wrap` 头部，所以没有这个问题。

**方案**

- 详情页接入信息卡头部改为可换行布局：`CardHeader` 用 `flex flex-wrap items-center justify-between gap-2`，标题 `whitespace-nowrap`；
- 按钮容器用 `flex flex-wrap items-center justify-end gap-2`，窄列时两个按钮允许换行 / 上下排列；
- 检查其他使用 `CardAction` 且按钮文字较长的卡片，避免同样的标题压缩；
- 原型保持现有 flex-wrap 头部，作为生产实现的对齐基准。

**验收**

- 1024px 与 360px 宽度下「接入信息」保持横排；
- 两个复制按钮始终可见，必要时换行；
- 标题与按钮不重叠、不出现逐字换行。

### R80 采集周期文案简化

**问题**

- 详情页「采集周期」写成「2 分钟（Hub 触发采集，agent 主动上报）」，括号内容过长，信息行显得拥挤；
- 用户要求直接写「2 分钟（agent 主动上报）」。

**方案**

- `frontend/src/components/Server/ServerBasicInfoCard.tsx` L89 改为「2 分钟（agent 主动上报）」；
- 同口径检查空态 / 安装说明中的「由 Hub 触发采集」表述，统一简化为「每 2 分钟采集并上报」；
- 技术说明（PRD / AGENTS）保留「Hub 在长连接上触发 collect」的机制描述，不改协议事实。

**验收**

- 详情基本信息显示「2 分钟（agent 主动上报）」；
- `frontend/` 与 `mockups/` 中不再出现「Hub 触发采集」的用户可见文案。

### R81 详情头备注下移与 50 字展示上限

**问题**

- 详情页头部的备注紧贴操作按钮，长备注会显得拥挤；
- 用户希望备注稍微下移，并且最多显示 50 字。

**根因（静态定位）**

- `frontend/src/components/Server/ServerDetailHeader.tsx` L136：备注行只有 `truncate`，没有展示长度上限；
- 同文件 L111 容器 `gap-2`，备注与按钮行间距偏小；
- 原型 `mockups/app.js` L5422 的 `.srv-head-note` 同样直接展示全文。

**方案**

- 备注行增加小幅上边距（如 `mt-1` / 原型 `margin-top: .25rem`）；
- 展示时截断到 50 字：`note.length > 50 ? note.slice(0, 50) + '…' : note`；
- `title` 悬浮仍展示完整备注，编辑弹窗仍保留 2000 字上限，不改变存储与编辑规则；
- 空备注继续显示「暂无备注」。

**验收**

- 备注超过 50 字时头部只显示前 50 字 + 省略号，悬浮可见全文；
- 备注与按钮行之间有明显但不夸张的间距；
- 编辑弹窗仍可查看 / 修改完整备注。

### R82 标签计数数字位置对齐

**问题**

- 侧栏嵌套标签的计数数字没有对齐：父标签的 2 在右侧，子标签的 2 被缩进带着一起左移，看起来像「位置偏差」；
- 用户确认：不是计数口径问题，计数本身不需要改。

**根因（静态定位）**

- `NavTags.tsx` / `SidebarTag.tsx` 的子标签列表 `<ul>` 使用 `ms-2 ps-1.5`（左侧外边距 + 内边距）表达层级（`SidebarTag.tsx` L398–L402）；
- 子行因此比父行窄，计数用 `absolute right-1` 相对**每一行**定位（`lib/sidebarRow.ts` L42–L43、`SidebarTag.tsx` L137–L152）；
- 父行与子行的右边缘不在同一条线上，计数数字就跟着左移，形成截图里的错位；
- 原型 `.side-sub` 同样是 `margin-left: .5rem; padding-left: .375rem`（`styles.css` L557–L563），复现了同一现象。

**方案**

- 让所有层级的行保持**相同的右边缘**，只缩进行内内容：
  - 优先方案：子列表不再用 `margin-left` 缩进，把缩进加到子行按钮的左内边距 / 内容槽；
  - 或者把计数渲染到分区级固定右栏，而不是相对每个缩进行定位；
- 保留层级竖线：用子列表的 `border-left` + 内容左内边距表达层级，不再缩窄整行；
- **不改计数口径**：`includeNestedTagItems` 默认仍为 `true`，父标签继续显示包含子标签的数量，子标签显示自己的数量；
- 原型同步：`.side-sub` 改为只加左内边距、不缩窄整行。

**验收**

- 一级、二级、三级标签的计数数字在同一条垂直线上右对齐；
- 计数口径保持不变（包含嵌套开关默认开启）；
- 子标签的缩进、层级竖线、hover 三点位置不受影响。

### R83 批量删除二次确认

**问题**

- 书签批量选择后点底部「删除」，用户反馈没有二次确认，直接删除。

**根因（静态定位 + 待复现）**

- 当前代码已有确认弹窗：`frontend/src/components/Table/Controls/BulkActionControls.tsx` L275–L292 使用 `DeleteDialog`，`DeleteDialog.tsx` 是 `AlertDialog`，标题为「删除 N 个项目？」；
- 用户实测未出现，可能是部署版本较旧、`AlertDialogTrigger` 在固定悬浮条中的触发异常，或点击事件被批量条拦截；需要在实际环境复现确认；
- 原型 `mockups/app.js` 的 `bulk-delete`（L6397–L6407）已走 `confirmDelete`。

**方案**

- 批量删除改为**受控确认**：`BulkActionControls` 自己维护 `deleteConfirmOpen`，点击删除按钮先 `setOpen(true)`，确认后才执行 `deleteSelected`；
- 不再依赖 `AlertDialogTrigger` 的嵌套触发，避免固定悬浮条 / Portal 场景下的边缘问题；
- 确认文案保持「删除 N 个项目？此操作无法撤销。」
- 原型保持现有确认弹窗，不改交互。

**验收**

- 点击批量删除必出确认弹窗；
- 取消不删除、选中状态保留；
- 确认后删除并清空选择；
- 单条删除与批量删除使用同一套确认文案风格。

### R84 内容区与顶部工具栏的间距

**问题**

- 书签 / Skill 的列表与卡片紧贴顶部工具栏，视觉上拥挤；
- 待办、随手记内容与上方快速输入 / 工具栏也偏紧。

**根因（静态定位）**

- `frontend/src/pages/ModuleList.tsx` L430：内容滚动容器没有顶部内边距，布局直接从工具栏下方开始；
- `frontend/src/components/Todo/TodoList.tsx` L232：内容区只有 `py-3` / `sm:py-4`，与快速输入之间靠 `gap-1.5`；
- 原型 `.note-cards` 的 `margin-top` 为 `1.25rem`，与其他区域不统一。

**方案**

- 列表 / 卡片 / 表格内容容器统一增加顶部间距（如 `pt-4`，移动端可略小）；
- 待办快速输入与列表之间增加一档间距；
- 随手记卡片区 `margin-top` 统一为 `1.5rem`；
- 只加顶部间距，不改变分页与底部悬浮条位置。

**验收**

- 书签 / Skill 列表与卡片、待办、随手记内容与上方工具栏均有明显但不夸张的间距；
- 窄屏不出现新的溢出或双滚动条。

### R85 随手记两列 + 卡片隐藏时间

**问题**

- 随手记在宽屏使用三列，卡片标题被时间与操作按钮挤压，出现「open...」「https:」这类截断；
- 用户要求最多两列，并且卡片 / 列表上不显示时间，只在点击查看时显示。

**根因（静态定位）**

- `frontend/src/components/Notes/NotesPanel.tsx` L115：`@5xl/main:grid-cols-3`，宽屏三列；
- `frontend/src/components/Notes/NotesCard.tsx` L32–L41：标题行同时放标题、时间、操作组，标题 `truncate` 后空间不足；
- `frontend/src/components/Notes/NotesRow.tsx` L29–L36：列表行同样把时间放在标题行。

**方案**

- 卡片网格最多两列：保留 `@2xl/main:grid-cols-2`，删除 `@5xl/main:grid-cols-3`；
- `NotesCard` / `NotesRow` 移除时间展示，标题获得完整宽度；时间只在 `NotesViewDialog`（大号查看）中展示；
- 操作组仍常驻 / 悬浮显隐，不因移除时间改变位置；
- 原型同步：`.note-cards` 去掉 3 列规则，卡片与列表行移除 `.note-time`，查看弹窗保留时间。

**验收**

- 宽屏随手记最多两列；
- 卡片与列表标题不再被时间挤断；
- 点击卡片打开的查看弹窗仍能看到创建 / 更新时间。

### R86 加速前缀改写导致 Skill 克隆失败（高优先级）

**问题**

- 使用加速代理安装 Skill 时，克隆失败：
  `fatal: repository 'https://gh-proxy.com/https://github.com/super-mortal/super-agent/' not found`
- 用户反馈「一直找不到、一直克隆不了」。

**根因（已复现）**

- `utils/GitHelper.php` L242 当前写法：
  `url.{$prefix}.insteadOf={$origin}`，其中 `$prefix = https://gh-proxy.com/`、`$origin = https://github.com/`；
- Git 的 `insteadOf` 语义是**用 base 替换匹配到的前缀**，所以
  `https://github.com/super-mortal/super-agent` 被改写成
  `https://gh-proxy.com/super-mortal/super-agent`（丢掉了 `https://github.com/`）；
- 而 gh-proxy / ghfast 等代理要求的形式是
  `https://gh-proxy.com/https://github.com/super-mortal/super-agent`；
- 本地已用 `GIT_TRACE=1` 复现：错误写法下 `git remote-https` 实际访问的是
  `https://gh-proxy.com/super-mortal/super-agent.git`，返回 not found；
  改成 `-c url.https://gh-proxy.com/https://github.com/.insteadOf=https://github.com/` 后，
  `git ls-remote` 立即成功；
- 同一个方法也用于「测试连接」，所以代理探测同样会被误判为不可用。

**方案**

- `withTransportOptions()` 的前缀规则改为：
  `url.{$prefix}{$origin}.insteadOf={$origin}`；
- 保持 `source_url` 与 `.git/config` 中的地址仍是原始 GitHub 地址；
- 增加回归检查：代理档位下 `git ls-remote` 成功、真实安装一个 Skill 成功；
- 该修复只需改一行，但属于生产代码；本轮按用户要求只写文档，未落代码。

**验收**

- 代理档位「测试连接」显示可用；
- 通过加速代理安装 `https://github.com/super-mortal/super-agent` 成功；
- direct 档位行为不变；
- 克隆后的 `.git/config` origin 仍是原始 GitHub 地址。

### R87 账号库列表 / 卡片动作与 mockup 对齐

**问题**

- 实际部署的账号库卡片 / 列表里，点「显示密码 / 复制密码」只提示「密码解密将在后续任务接入」「密码复制将在后续任务接入」；
- 用户看到这些提示，认为账号库「还没开始实现」，与本地 HTML 差距很大。

**根因（静态定位）**

- `frontend/src/hooks/useAccountSecretActions.ts` L21–L28 是占位实现：`revealPassword` / `copyPassword` 只弹 toast，不拉详情、不解密；
- `AccountCards.tsx` L29、`AccountList.tsx` L27 仍在使用这个占位 hook；
- 详情页已有真实的 `useAccountSecretDecrypt.ts`（拉详情、AES-GCM 解密、60 秒缓存），但列表 / 卡片没有接上；
- `AccountFieldCells.tsx` L73 的备注列同样是占位「—」。

**方案**

- 列表 / 卡片的显示 / 复制改为与详情页同一套解密链路：
  - 点击时按 account id 拉详情（列表接口只带密文存在性）；
  - 解锁态用 DEK 解密 password / totp / notes；
  - 解密结果只放内存缓存 60 秒，复制走 `copySecret`，不落 localStorage / sessionStorage；
  - 解密失败给出明确提示（未解锁 / 密文损坏 / 网络失败），不显示假明文；
- 卡片 / 列表的字段槽位、徽章、操作按钮按 mockup 对齐；删除「后续任务接入」文案与相关 TODO；
- 原型本来就有模拟的显示 / 复制交互，保持为生产实现的对齐基准。

**验收**

- 列表 / 卡片点击显示 / 复制密码有真实结果，不再出现「后续任务接入」；
- 复制二次确认与详情页一致；
- 锁定态不渲染明文、不发起解密请求；
- 卡片 / 列表与 mockup 的布局、按钮位置一致。

### R88 账号备注改为明文

**问题**

- 账号卡片备注区显示「备注已加密，解锁后在详情页查看」；
- 用户明确：备注不需要加密，希望能直接看到。

**根因（静态定位）**

- `accounts` 表用 `notes_ct` / `notes_iv` 存密文（`Repository.php` L3847–L3848）；
- `VaultSecretFieldName` 包含 `notes`（`lib/types.ts` L197），AAD 为 `v1|account:{id}|field:notes`；
- `AccountCards.tsx` L116–L117 只渲染 `EncryptedNotesHint`；`AccountFieldCells.tsx` L73 备注列占位；
- `AccountNotesCard.tsx` L84 编辑时先 `encryptField` 再写 secrets。

**方案**

- `accounts` 表新增明文列 `notes TEXT NOT NULL DEFAULT ''`；
- 新写入：备注不再进 `secrets`，直接写 `notes` 列；`AccountDialog` / `AccountNotesCard` 改为明文提交；
- 读取：列表 / 卡片 / 详情 / 表格直接使用 `account.notes`；卡片与列表展示备注（截断 / 两行），不再显示加密提示；
- 搜索：`getAccounts()` 的搜索范围加入 `notes`；
- 兼容迁移：保留 `notes_ct` / `notes_iv` 作为历史列；账号库解锁后做一次前端迁移——逐条拉详情、解密旧备注、PATCH 写回明文；迁移完成前旧备注显示「备注待迁移」，失败项保留密文并记录；
- 备份 / 恢复：`.slvault` 仍是客户端整体加密，备注在备份文件内受备份加密保护；板块备份为 JSON 时备注为明文，需在文档中标注；
- 安全说明：这是用户明确选择的取舍——备注按明文存 SQLite，密码 / TOTP / 其他凭据仍加密。

**验收**

- 卡片 / 列表 / 详情直接看到备注，不再出现「备注已加密」；
- 搜索能命中备注；
- 旧账号的加密备注迁移后可见，未迁移项有明确提示；
- 密码 / TOTP / 其他凭据仍保持加密。

### R89 凭据区新增「其他」

**问题**

- 账号详情「凭据」只有账号标识 / 密码 / 两步验证，用户希望还能记录 API Key、恢复码、PIN 等其他凭据。

**方案**

- 数据模型：在 `secrets` 中新增加密字段 `other`，内容为 JSON 数组
  `[{ label, value }]`；新增 `other_ct` / `other_iv` 列，AAD 为
  `v1|account:{id}|field:other`；后端列白名单同步；
- 详情页「凭据」卡在两步验证后新增「其他」区块：
  - 每条显示 label + 掩码值 + 显示 / 复制 / 删除；
  - 右下「＋ 添加其他凭据」，行内或弹窗填写 label / value；
  - 空态显示「还没有其他凭据」；
- 编辑账号弹窗增加可增删的「其他凭据」行，随账号一起保存；
- 限制：label ≤ 50 字、value ≤ 500 字、最多 20 条；label 允许重复但给出提示；
- 卡片 / 列表不展示「其他」，只在详情与编辑弹窗内出现（按用户要求，只在图四位置加）；
- 删除某条其他凭据需二次确认或可撤销提示，避免误删。

**验收**

- 详情凭据区可以添加 / 显示 / 复制 / 删除其他凭据；
- 刷新后仍存在，且服务端只存密文；
- 锁定态不显示内容；
- 卡片 / 列表不出现额外区块。

### R90 Skill 上传支持文件夹

**问题**

- 安装 Skill 的「上传压缩包」只接受 `.zip`，用户希望可以直接选择文件夹。

**根因（静态定位）**

- `InstallSkillDialog` 的上传入口 `accept=".zip"`，只读取单个 File；
- 后端上传接口按 zip 解析，限制 32MB；
- 原型同样是 `.zip` 单文件。

**方案**

- 前端增加「选择文件夹」入口：`<input type="file" webkitdirectory multiple>`，读取 `webkitRelativePath`；
- 选择后先校验：根目录或一级子目录必须包含 `SKILL.md`，否则提示；
- 浏览器端把文件夹打包成 zip（使用 `fflate` 或 `jszip`，优先体积小的 `fflate`），再走现有 zip 上传接口，**后端不需要改解析逻辑**；
- 压缩后仍执行 32MB 上限校验；拖拽区域文案改为「选择 ZIP / 文件夹，或拖拽 .zip」；
- 文件夹来源同样标记为上传来源、无上游更新检测；
- 原型增加「选择文件夹」按钮并把提示文案同步。

**验收**

- 选择包含 SKILL.md 的文件夹能安装成功；
- 缺少 SKILL.md 时给出明确提示；
- 超过 32MB 时拒绝并提示；
- zip 上传路径行为不变。

### R91 账号库生产版与 mockup 全量对齐（补齐清单）

**问题**

- 用户实际部署的账号库与本地 HTML 差距较大，部分按钮点击后提示「后续任务接入」；
- 本轮要求：线上实际代码对齐 mockup 的 UI 与功能，图中未完成的功能一起做完。

**差距清单（来自独立代码审计）**

| 优先级 | 差距 | 生产现状 | mockup 目标 |
|---|---|---|---|
| P0 | 列表 / 卡片 / 表格的密码显示 / 复制 | `useAccountSecretActions.ts:21-27` 只弹占位 toast | 真实解密、显示 / 复制，60 秒内存缓存 |
| P0 | 凭据「其他」 | `AccountCredentials.tsx:66-128` 只有账号 / 密码 / TOTP | 详情可添加 / 显示 / 复制 / 删除其他凭据（R89） |
| P1 | 授权数 / 备注列 | `AccountFieldCells.tsx:67-74` 固定「—」 | 卡片 / 列表 / 表格展示真实授权数与备注 |
| P1 | 表格更新时间列 | `moduleColumns.tsx:193-213` 仅作隐藏排序通道 | 表格显示更新时间列，可由字段开关控制 |
| P1 | 侧栏平台计数 | `NavPlatforms.tsx:35-52` 从当前筛选结果派生，选一个平台后其他平台消失 | 始终基于全量账号计数与展示 |
| P1 | 详情凭据辅助入口 | 缺「仅解锁后可见」与未开启时的「添加 TOTP」 | 与 mockup 一致 |
| P2 | 锁定页统计 | `VaultLockScreen.tsx:12-16` 固定 0 | 显示账号总数 / 2FA 数 / 平台数 |
| P2 | 搜索范围 | 只搜名称 / 平台 / 标识；占位「搜索...」 | 备注、授权站点可搜；占位文案对齐 |
| P2 | 卡片页脚 | 无「2FA 已开启 / 未开 2FA」 | 页脚展示 2FA 状态 |
| P2 | 账号批量条 | 无「刷新」 | 保留刷新入口 |
| P2 | 未初始化工具栏 | 显示「账号库已锁定」 | 显示「账号库尚未初始化」 |
| P2 | 详情头部按钮 | 复制密码非主按钮、删除非 destructive、无「已解锁」标签、授权单位「条」 | 与 mockup 的主按钮 / destructive / 「N 个站点」一致 |

**方案**

- P0 按 R87 / R89 实施；
- 列表接口在 R88 后返回明文 `notes`，并补充 `auth_count`；平台计数改为服务端按全量账号聚合，或前端维护全量平台集合，不随筛选收缩；
- 锁定页统计新增只返回计数的端点（不含任何账号内容），或复用 vault meta；
- 表格 `updated_at` 从隐藏排序通道改为可见列；
- 详情 / 卡片 / 批量条 / 未初始化工具栏按 mockup 调整文案与按钮层级；
- 逐项对照 mockup 做一次 1024 / 1280 宽度走查。

**验收**

- 账号库四种布局（卡片 / 列表 / 表格 / 详情）与 mockup 的区块、按钮、文案一致；
- 列表 / 卡片密码显示 / 复制可用，无「后续任务接入」；
- 平台筛选不再导致侧栏其他平台消失；
- 锁定页统计为真实数量。

### R92 备份 / 恢复审计修复与大数据预览

**问题**

- 用户要求排查备份 / 恢复是否有 bug，并说明数据很多时逐条预览如何显示；
- 已用两个独立子 agent 只读审计前后端，发现以下可证实问题。

**后端问题**

| 级别 | 问题 | 位置 | 修复方向 |
|---|---|---|---|
| 高 | 标签合并判重忽略大小写，撞 UNIQUE 后整批回滚；dry-run 仍报成功 | `BookmarkRestorer.php:279-281`、`Repository.php:3948` | 判重加 `COLLATE NOCASE`，或 `INSERT ... ON CONFLICT` 后重查 |
| 中 | overwrite 模式重复 URL 重复入库 | `BookmarkRestorer.php:386/395` | 两种模式统一用内存集合判重 |
| 中 | 单条 items_tags 失败时 items 已落库，计 failed 但残留 | `BookmarkRestorer.php:405-438` | 单条 SAVEPOINT 或先建关系 |
| 中 | 服务器空分组恢复：新建回落默认分组，更新为未分组 | `ServerBackupRestorer.php:319-329`、`Repository::createServer()` | 恢复路径显式禁用默认分组回落 |
| 中 | Skill 子目录来源恢复后名字变成仓库名 | `SkillInstaller.php:333-339`、`SkillBackupRestorer.php:266` | 备份 branch / subpath / name，恢复后校验 |
| 低 | 恢复文件无大小 / 条数上限；Skill 逐条同步 clone | 三个 Backup*RestoreController、`SkillBackupRestorer.php:228-283` | 限制体积 / 条数，分批执行 |
| 低 | 服务器按名称精确匹配，大小写 / 空格差异会误删并清历史 | `ServerBackupRestorer.php:390-397` | 名称归一化后匹配 |

**前端问题**

| 级别 | 问题 | 位置 | 修复方向 |
|---|---|---|---|
| 高 | 账号库覆盖导入无二次确认 | `VaultTransferCard.tsx:154-162` | 补确认弹窗，明示清空范围 |
| 高 | 大量数据预览一次性渲染全部条目，隐藏滚动条 | `RestoreDialog.tsx:545-549/607-611` | 默认前 100 条 + 加载更多 / 虚拟滚动 |
| 中 | dry-run 与执行分类不一致（same vs updated） | `ServerBackupRestorer.php:226-235`、`SkillBackupRestorer.php:201-202` | 预检覆盖模式标「将更新」，或统一为 updated |
| 中 | `.slvault` 只靠 accept，无扩展名 / 大小 / 空文件校验；导入后账号总数不刷新 | `VaultTransferCard.tsx:139-149`、`vaultBackup.ts:33-75` | 补校验并刷新 `accountTotal` |
| 低 | 归一化只补 summary，不兜底 items | `mainStore.ts:1962-1990` | `items` 默认 `[]` |
| 低 | 无 AbortController / ref 锁，关闭后请求仍可能写库 | `RestoreDialog.tsx:334-341`、`mainStore.ts:1937-1956` | 取消与防重 |

**大数据预览方案**

- 统计区保留全量汇总；
- 逐条列表默认只渲染前 100 条，按失败 / 跳过优先排序，再按原顺序；
- 「加载更多」每次追加 100 条；超过 1000 条改为虚拟滚动（`@tanstack/react-virtual`）；
- 后端预检可返回 `items_truncated` 与总数，前端显示「共 M 条，仅展示前 N 条」；
- 32MB JSON 解析移到 Web Worker，避免主线程长任务；
- 原型已按「前 100 条 + 加载更多」更新。

**验收**

- 大量数据预览不再一次性渲染全部条目，页面保持可交互；
- 备份恢复的标签大小写、重复 URL、空分组、Skill 名称、服务器名称匹配按上表修复；
- 账号库覆盖导入有二次确认；
- dry-run 与执行结果分类一致。

### R93 link-agent 容器兼容与采集口径补齐

**问题**

- R77 / R78 目前只有文档，生产脚本 / 指南 / Go 采集尚未修改；
- 独立审计发现容器内除 systemd 与 overlay 外，还有 CPU / 内存 / 负载 / 开机时长 / Docker 采集口径问题。

**审计结论**

| 问题 | 位置 | 参考项目 / 建议 |
|---|---|---|
| 安装硬依赖 systemd | `install-agent.sh:122-124/192-242`、指南 `:55/:148` | beszel 容器版直接运行镜像，不依赖 systemd；按 R77 增加 PID / setsid / kill -0 分支 |
| 根盘 overlay 被排除 | `disk.go:52-71/227-236` | beszel 不按 fstype 排除根盘，解析失败时用最活跃 I/O 设备兜底；按 R78 移除 overlay |
| 容器内 CPU / 内存 / Swap / 负载 / uptime 读宿主 `/proc` | `cpu.go:96-107`、`memory.go:58-68`、`uptime.go:35`、`load.go:44` | beszel 在 LXC / `USE_CGROUP` 下读 cgroup（cpu.stat / cpu.max / memory.current / memory.max）；建议增加 `USE_CGROUP=auto/true/false`，默认 auto，容器内读 cgroup，宿主机读 `/proc` |
| 核数按 cpuset、使用率按宿主 | `system.go:73`、`cpu.go` | 与上一条一起决定「监控容器还是宿主」，并在安装指南明示 |
| 网络口径随网络模式变化 | `network.go:51-65` | bridge 模式是容器流量、host 模式是宿主流量；文档明确 |
| Docker socket 硬编码 | `docker.go:56` | 增加 `DOCKER_HOST` / Podman socket 支持；未挂载时 Docker 区为空 |
| 容器日志没落盘 | `main.go:42` | 容器分支重定向 `/var/log/link-agent.log`，并说明日志轮转 / 查看方式 |
| 指南验证 / 卸载 / FAQ 全用 systemctl | 指南 `:107-114/:132-138/:148` | 增加容器分支的 `kill -0` / `tail` / PID 文件命令 |
| 覆盖安装非原子 | `install-agent.sh:183` | 先写临时文件再 `mv`，失败不影响旧进程 |
| `RELEASE_BASE` 可覆盖且摘要同源 | `install-agent.sh:34/148-177` | 限制域名或内置摘要，避免二进制与校验文件被一起替换 |
| 文档口径冲突 | `docs/prd/server.md:90/111/192/231` | 同步 systemd / 容器、overlay、beszel CPU 口径 |

**方案**

- 先按 R77 / R78 落地安装与根盘；
- 同批增加 `USE_CGROUP` 与容器模式采集，默认 auto：检测 `/.dockerenv`、`/run/.containerenv` 或 cgroup 路径，容器内读 cgroup v2 / v1，宿主机保持 `/proc`；
- Docker 采集支持 `DOCKER_HOST`；
- 指南与 `agent/README.md` 增加容器安装、验证、卸载、日志与指标口径说明；
- 安装脚本加 PID 文件锁、原子替换、日志重定向与轮转提示。

**验收**

- 无 systemd 容器可安装并保持运行，Hub 显示在线；
- 容器内磁盘显示根盘；CPU / 内存 / Swap 口径明确且与文档一致；
- 宿主机 systemd 安装行为不变；
- Docker socket 未挂载时给明确空态，不报错；
- `go test ./...` 与脚本静态检查通过。

## 4. 原型改动点（`mockups/`）

- **网络设置**：加速前缀 / 出站代理两张卡各自带「测试 + 本卡结果」；两张卡的测试结果状态分开保存；保存按钮统一放在网络分区底部；测试目标改为本项目仓库并常显；补充两者差异文案。
- **服务器分组**：`SERVER_GROUPS` 初始为空，演示服务器为未分组状态；分组为空时侧栏不渲染「分组」分区；删除最后一个分组不再被拦截；添加 / 编辑服务器弹窗可选「未分组」，也可通过「＋ 新建分组」创建分组。
- **设置主密码页**：收紧 `.vault-lock` / `.vault-lock-card` / `.vault-lock-body` 的内边距与间距，内容区居中且常规窗口不滚动。
- **安装指引弹窗**：强化 `.srv-token-row` / `.code-block` 的收缩约束，长命令块内横向滚动、复制按钮常显；AI 提示词保持自动换行。
- **详情页**：接入信息卡头部保持 flex-wrap（标题横排、按钮可换行）；采集周期文案改为「2 分钟（agent 主动上报）」；备注行下移并截断到 50 字。
- **agent 安装 / 磁盘**：无本地 HTML 原型，改动点在 `agent/install-agent.sh`、`agent/install-agent-guide.md` 与 `agent/disk.go`，按 R77 / R78 执行。
- **标签计数**：只调整嵌套标签行的右边缘，让父 / 子计数数字在同一条垂直线上；计数口径不变，`includeNested` 默认仍为 `true`（R82）。
- **内容间距**：卡片 / 列表 / 表格容器顶部间距统一加一档；待办与随手记的快速输入到内容之间加大间距（R84）。
- **随手记**：卡片最多两列，卡片与列表行不再显示时间，查看弹窗保留时间（R85）。
- **批量删除**：原型已有确认弹窗，保持；生产实现改为受控确认（R83）。
- **克隆失败**：属于后端 `GitHelper`，无 HTML 原型；修复方案见 R86。
- **账号库**：详情「凭据」卡新增「其他」区块（示例凭据 + 添加 / 显示 / 复制 / 删除）；备注按明文展示，不再出现加密提示；列表 / 卡片的显示 / 复制保持可用的模拟交互（R87 / R88 / R89 / R91）。原型本身已接近目标版，本轮以它作为生产对齐基准。
- **备份恢复**：逐条预览默认只显示前 100 条，底部提供「加载更多」，并显示「共 N 条，仅显示前 M 条」（R92）。
- **Skill 上传**：上传页签增加「选择文件夹」入口，文案改为支持 ZIP / 文件夹，并提示文件夹会先在浏览器打包（R90）。

## 5. 实施顺序与依赖（生产代码阶段）

1. **R86**（阻塞克隆，一行修复）：修正加速前缀 `insteadOf` 的拼接方式，先用本项目仓库跑通代理 `git ls-remote` 与一次真实 Skill 安装；
2. **R87 / R88 / R89 / R91**（账号库对齐）：列表 / 卡片真实解密、备注明文、凭据「其他」、授权数 / 备注 / 平台计数 / 锁定页统计等全量补齐；
3. **R92**（备份恢复）：先修后端高危（标签大小写、重复 URL、空分组、Skill 名称、服务器名称匹配），再做前端预览上限与账号库覆盖确认；
4. **R90**（Skill 上传文件夹）：前端打包 + 复用现有 zip 接口；
5. **R77 / R78 / R93**（link-agent）：安装容器分支、根盘 overlay、cgroup 采集口径、Docker / 日志 / 文档同步；
6. **R76 / R79**：弹窗与卡片的收缩 / 换行约束，改动集中在 `ui/dialog.tsx`、`ServerTokenGuide`、`ServerInstallCard`；
7. **R72 / R73**：网络设置两卡独立测试 + 后端探测常量与目标展示；
8. **R75**：改 `VaultLockScreen` 高度与间距；
9. **R82 / R83**：标签计数数字对齐 + 批量删除受控确认；
10. **R84 / R85**：内容区顶部间距、随手记两列与隐藏时间；
11. **R74**：移除种子、分组可选、侧栏空分区隐藏；需同时验证全新库与已有库升级；
12. **R80 / R81**：采集周期文案与详情头备注展示。

> R74 涉及数据库迁移语义，实施时必须分别用「全新 SQLite」和「已有 v0.1.3 数据」各跑一次；R77 / R78 需要一台无 systemd 的容器与一台正常 systemd 主机各回归一次。
>
> 本批仍按「文档 + 原型先行」执行：R77 / R78 涉及 `agent/install-agent.sh`、`agent/install-agent-guide.md` 与 `agent/disk.go`，尚未落生产代码；如需先解安装阻塞，需单独授权后实施。
>
> R86 只需改 `GitHelper::withTransportOptions()` 一行，但直接影响 Skill 安装；建议优先单独授权修复并做一次真实安装回归。

## 6. 待确认

1. **D2 测试目标仓库**：按当前仓库地址 `https://github.com/super-mortal/super-link.git` 固定；若后续仓库改名或转为私有，需要同步调整常量。
2. **D4 未分组服务器**：已确认支持，分组改为可选，按 R74 执行；不再作为待确认项。
3. **R75 极矮窗口**：正常窗口（内容放得下）不出现滚动；只有窗口特别矮、卡片放不下时才允许内容区内部滚动，避免内容被截断。
4. **R77 容器重启后的自启**：这里指整个容器被重启（不是单个进程崩溃）后，link-agent 是否要自动再起来。本轮按「手动重跑安装命令」处理：脚本只保证当前容器运行期间常驻，不写 cron、不依赖 systemd；如果希望容器一启动就自动拉起，需要把启动命令写进容器 entrypoint 或另配 supervisor，可后续单独加。
5. **R81 备注上限**：本轮「50 字」只限制详情头展示，编辑与存储仍保留 2000 字；如果希望直接收紧备注字段本身，需要单独确认。
6. **R83 批量删除**：当前代码已有确认弹窗，用户实测未出现；实施前需在实际环境复现，确认是部署版本较旧还是触发异常，再决定是否改为受控弹窗。
7. **R86 部署版本**：当前仓库代码生成的是缺少 `https://github.com/` 的短地址，而用户错误里的 URL 是完整地址；实施前先核对线上运行版本与已保存的前缀值，再按 `prefix + origin` 修正并重测。
8. **R88 旧备注迁移**：旧备注是密文，需要账号库解锁后由前端逐条解密并写回明文；迁移失败项保留密文并提示，不能静默丢失；板块备份中的备注将变为明文，需要用户知情。
9. **R89 其他凭据**：按加密字段实现，新增 `other_ct` / `other_iv` 列；只出现在详情与编辑弹窗，不进卡片 / 列表。
10. **R90 文件夹上传**：前端需要新增 zip 打包依赖（推荐 `fflate`，体积小）；这是项目内 npm 依赖，不是电脑全局依赖，安装后会随 `package-lock.json` 固化。
11. **R91 账号列表接口**：需要返回明文 `notes`（R88 后）与 `auth_count`；平台计数与锁定页统计建议新增只读聚合字段 / 端点，不能把账号内容暴露到锁定态。
12. **R92 预览上限**：默认 100 条 + 加载更多；超过 1000 条是否引入虚拟滚动（`@tanstack/react-virtual`）需要按实际体验决定；32MB JSON 解析是否移到 Web Worker 也按实测决定。
13. **R93 容器采集口径**：推荐 `USE_CGROUP=auto`——容器内读 cgroup 的 CPU / 内存 / Swap，宿主机继续读 `/proc`；负载与开机时长在容器内没有命名空间，需要明确「显示宿主值」。如果希望容器安装等同于监控宿主，要改成显式配置并在指南写明。

## 7. 变更记录

- 2026-12-02：建立文档，记录 R72–R76 与 D1–D7；本批只改文档与 `mockups/` 原型，未进入生产代码。
- 2026-12-02：按实际使用反馈追加 R77–R81（容器安装、容器根盘、接入信息竖排、采集周期文案、备注展示）；R72 改为两张卡各自独立测试、保存统一在底部。
- 2026-12-02：再追加 R82–R86（标签计数数字对齐、批量删除确认、内容顶部间距、随手记两列并隐藏时间、加速前缀改写导致克隆失败）；D4 改为支持未分组服务器。
- 2026-12-02：追加 R87–R90（账号列表 / 卡片真实解密、备注明文、凭据「其他」、Skill 上传文件夹）；账号库按 mockup 对齐。
- 2026-12-02：按用户澄清修正 R82——问题是计数数字位置错位，不是计数口径；恢复 `includeNested` 默认开启。
- 2026-12-02：追加 R91–R93——账号库生产版全量对齐清单、备份恢复独立审计问题与大数据预览、link-agent 容器兼容与采集口径补齐；原型补充分批预览。
