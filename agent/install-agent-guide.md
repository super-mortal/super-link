# link-agent 安装指南（AI 版）

> 本文件由 super-link 主控下发，供 AI 助手或运维人员在**被监控机器**上执行。
> 文档中的 `__HUB_URL__` 会在下发时替换为实际 Hub 地址；`<AGENT_TOKEN>` 由用户提供。
> 按顺序执行，不要跳过「验证」章节。
>
> 支持两种运行环境：**宿主机（systemd 托管）** 与 **容器（无 systemd，后台进程 + PID 文件）**。
> 两者都允许安装，安装脚本会自动识别，不需要手工选择。

## 0. 给 AI 助手的执行约束

- 先完整读完本文档，再执行命令。
- 不要修改安装脚本内容，不要跳过 SHA-256 校验。
- 不要在任何回复、日志或文件中回显 Agent Token。
- 每一步失败时，先按第 7 节排查；仍无法解决时，输出失败的命令、完整错误与该机器的系统信息。
- 只在这台被监控机器上操作，不要改动 Hub 服务器。

## 1. 这是什么

- `link-agent` 是 super-link 的服务器监控 Agent，静态二进制、无运行时依赖。
- 宿主机上由 **systemd** 托管（`link-agent.service`，开机自启、崩溃自动重启）。
- 没有 systemd 的容器内以 **后台进程 + PID 文件** 方式常驻（`/run/link-agent.pid`，日志 `/var/log/link-agent.log`）；容器重启后需要重新执行安装命令。
- Agent 启动后**主动连接 Hub** 并保持长连接；Hub 每 2 分钟在连接上下发一次采集指令，Agent 采集后**主动上报** CPU、内存、磁盘（仅根文件系统 `/`，immutable 系统为 `/sysroot`）、网络、负载、开机时长与 Docker 数据。
- 采集口径随运行环境不同：容器内 CPU / 内存 / Swap 默认读 cgroup，磁盘上报根盘（`overlay` 也照常上报），负载 / 开机时长仍是宿主值；详见 §4.5。
- Hub 地址：`__HUB_URL__`
- Agent Token：由用户在 super-link「添加服务器 / 重置 Token」弹窗中获取，服务端只保存哈希，明文只展示一次。

## 2. 执行流程（按顺序，不要跳步）

> 执行原则：遇到可恢复的问题先自行尝试 2–3 种合理方式（重试、换命令、换下载源、检查网络 / DNS / 代理），不要遇到小问题就停下；只有确认无法继续时才报告，并说明尝试过什么、结果如何。

### 第 1 步 检测系统

```bash
uname -s
```

- 输出 `Linux`：继续；
- 不是 Linux：停止，告诉用户当前系统，不要安装。

### 第 2 步 检测架构

```bash
uname -m
```

- `x86_64` / `amd64` 或 `aarch64` / `arm64`：继续；
- 其他：停止并告诉用户架构不支持。

### 第 3 步 检测权限、依赖与运行环境

```bash
id -u
sudo -n true        # 非 root 时检查 sudo 是否可用
command -v curl
command -v systemctl
[ -d /run/systemd/system ] && echo systemd-ok
cat /proc/1/comm    # 判断是否为容器 / systemd 是否 PID 1
```

- 缺少 `curl`：尝试用包管理器安装（`apt-get install -y curl` / `dnf install -y curl` / `yum install -y curl` / `apk add curl`，非 root 时加 `sudo`），安装后重新检查；仍失败再报告；
- `systemctl` 存在且 `/run/systemd/system` 存在：**宿主机模式**，继续；
- 缺少 `systemctl`，或 `/proc/1/comm` 不是 `systemd`（容器环境）：**容器模式，同样支持安装**，继续执行，不要再停止；
- 容器模式额外确认 `command -v setsid`：缺失时先安装 util-linux（`apt-get install -y util-linux` / `apk add util-linux`）；`pgrep` 可选（用于兜底清理旧进程）；
- `sudo` 需要密码且无法免密时，告诉用户，由用户提供或手动执行。

### 第 4 步 检测 Hub 连通性

```bash
curl -fsS --retry 3 --retry-delay 2 -o /dev/null -w '%{http_code}\n' "__HUB_URL__/content/install-agent"
```

- 返回 200：继续；
- 非 200 或连接失败：先自行排查 2–3 次（检查 DNS：`getent hosts <Hub 域名>`，没有 `getent` 就用 `nslookup` 或 `ping`；检查 `HTTP_PROXY` / `HTTPS_PROXY`；配置了代理就带代理重试；确认端口 / 防火墙）；仍失败再报告状态码和完整错误。

### 第 5 步 安装

按第 3 节的命令执行安装。安装脚本会按第 3 步检测到的环境自动选择 systemd 或容器分支，不需要额外参数。安装失败时，先重试 2–3 次；有代理则配置代理，或用 `RELEASE_BASE` 指向镜像源（镜像域名需同时加入 `RELEASE_ALLOWED_HOSTS`）后重试；仍失败再报告完整错误，不要跳过 SHA-256 校验。

### 第 6 步 验证

按第 4 节验证。宿主机看 `systemctl is-active` 与 `journalctl`；容器看 PID 文件、`kill -0` 与 `/var/log/link-agent.log`。短暂报错可等 30 秒再看一次；401 需要用户重置 Token，403 需要用户在 Hub 恢复监控；仍无法恢复再报告。

### 第 7 步 汇报

告诉用户：系统版本、架构、运行环境（宿主机 systemd / 容器后台进程）、安装结果、进程或服务状态、是否已连接 Hub。

## 3. 安装

执行（把 `<AGENT_TOKEN>` 替换为真实 Token）：

```bash
curl -fsSL "__HUB_URL__/content/install-agent" | sudo bash -s -- --hub-url "__HUB_URL__" --token "<AGENT_TOKEN>"
```

当前已经是 root 且系统没有 `sudo` 时，去掉命令里的 `sudo` 直接执行。

安装脚本会依次完成：

1. 校验 Linux、root 权限与 `curl`，并识别托管方式（`systemctl` + `/run/systemd/system` → systemd；否则容器）；
2. 识别 CPU 架构，选择 `link-agent-linux-amd64` 或 `link-agent-linux-arm64`；
3. 从 GitHub Releases 下载二进制与同名 `.sha256`，校验 SHA-256（下载源域名受限，镜像源需显式加入 `RELEASE_ALLOWED_HOSTS`）；
4. 安装到 `/usr/local/bin/link-agent`（权限 755）；覆盖安装先下载到临时目录，校验通过后同目录原子 `mv` 替换，不中断正在运行的旧进程；
5. 写入配置 `/etc/link-agent/config`（`HUB_URL` 与 `AGENT_TOKEN`，权限 600）；
6. 按环境启动：
   - **systemd**：写入 `/etc/systemd/system/link-agent.service`，`systemctl daemon-reload`，首次 `enable --now`，重复安装 `restart`；
   - **容器**：停止旧进程（`/run/link-agent.pid` + `pgrep` 兜底），`setsid` 后台启动，PID 写入 `/run/link-agent.pid`，日志追加到 `/var/log/link-agent.log`，等待 2 秒后 `kill -0` 验证存活。

说明：

- 重复执行同一命令即**升级 / 重装**：宿主机重启 systemd 服务；容器先停旧进程再启动新进程；
- 下载源默认是 GitHub Releases；网络受限时可通过环境变量 `RELEASE_BASE` 指向镜像源，同时用 `RELEASE_ALLOWED_HOSTS` 加入镜像域名（默认只允许 `github.com`）；
- 不要手动修改 `/etc/link-agent/config`，换 Token 请走 Hub 的「重置 Token」并用新命令重装。

## 4. 验证

### 4.1 宿主机（systemd）

```bash
systemctl is-active link-agent
# 期望输出：active

systemctl status link-agent --no-pager
# 期望：Active: active (running)，无反复重启

journalctl -u link-agent -n 50 --no-pager
# 期望：能看到连接 Hub、采集 / 上报相关日志，没有持续的 401 / 403 / 网络错误
```

### 4.2 容器（后台进程 + PID 文件）

```bash
cat /run/link-agent.pid
# 期望：一个数字 PID

kill -0 "$(cat /run/link-agent.pid)" && echo running
# 期望输出：running

tail -n 50 /var/log/link-agent.log
# 期望：link-agent 启动、连接 Hub、采集 / 上报相关日志，没有持续的 401 / 403 / 网络错误
```

查看实时日志：`tail -f /var/log/link-agent.log`。

### 4.3 日志轮转与清理（容器）

容器分支的日志写在 `/var/log/link-agent.log`，不会自动轮转。任选一种方式限制体积：

- **logrotate（推荐）**：新建 `/etc/logrotate.d/link-agent`：

  ```
  /var/log/link-agent.log {
    daily
    rotate 7
    size 10M
    missingok
    notifempty
    copytruncate
  }
  ```

  `copytruncate` 避免要求重启进程（agent 以追加方式写同一个文件）。
- **定时截断（无 logrotate 的精简容器）**：在容器已有定时任务里每天执行
  `: > /var/log/link-agent.log`（或 `truncate -s 0 /var/log/link-agent.log`）。

日志只包含版本、Hub 地址与错误原因，不包含 Agent Token。

### 4.4 回到 Hub 确认

然后回到 super-link「服务器」页面确认：

- 该服务器状态变为「在线」；
- 基本信息中出现系统、内核、CPU 核数、内存总量、磁盘总量；
- 2 分钟内出现首批指标（CPU / 内存 / 磁盘 / 网络）与 Docker 数据；
- 磁盘只显示根文件系统 `/` 的用量（immutable 系统为 `/sysroot`），容器根盘是 `overlay` 也照常显示，其他挂载点不上报。

### 4.5 采集口径（宿主机 / 容器）

| 指标 | 宿主机 | 容器 |
| --- | --- | --- |
| CPU / 内存 / Swap | `/proc/stat`、`/proc/meminfo` | 默认 `USE_CGROUP=auto`，检测到容器后读 cgroup（v2 优先、回退 v1）；`true` 强制 cgroup，`false` 强制 `/proc` |
| 磁盘 | 根文件系统 `/` | 同样只报根文件系统，`overlay` 根盘照常上报 |
| 网络 | `/proc/net/dev` | 跟随容器网络命名空间：bridge 模式是容器流量，host 网络模式是宿主流量 |
| 负载 | `/proc/loadavg` | 无独立命名空间，显示**宿主负载** |
| 开机时长 | `/proc/uptime` | 无独立命名空间，显示**宿主开机时长** |
| CPU 核数 | 全部核 | 容器可见核数（cpuset / 亲和性），CPU 使用率以同一核数为分母（0–100%） |
| Docker | `/var/run/docker.sock` | 默认同上，可用 `DOCKER_HOST` 指向 `unix://` / `tcp://`；socket 未挂载时 Docker 区为空 |

- 容器内 cgroup 不可读时，CPU / 内存 / Swap 显示为空（0）并在日志记录原因，**不会**把宿主数据当成容器数据；
- 容器内安装默认监控**容器本身**（cgroup 口径 + 容器根盘）；若希望上报宿主口径，可设 `USE_CGROUP=false`（CPU / 内存 / Swap 改读宿主 `/proc`，磁盘仍是容器根盘）；
- 容器需使用私有 cgroup namespace（Docker / Podman 默认）；`--cgroupns=host` 时 cgroup 根就是宿主根，CPU / 内存会变成宿主口径；
- `USE_CGROUP` / `DOCKER_HOST` 可放在环境变量或 `/etc/link-agent/config`（环境变量优先；安装脚本重装会覆盖配置文件，自定义项需重新写入）；
- Docker socket 未挂载时 Docker 区为空属预期，agent 只记录一次告警，挂载 / 恢复后自动重试，不影响其他指标。

## 5. 升级、重装与容器重启

- **普通升级**：重新执行第 3 节命令即可（宿主机重启服务，容器先停旧进程再启动）；
- **重置 Token 后**：旧 Token 立即失效，必须在 Hub 重置弹窗中复制新命令并重新执行；
- 升级不会删除 `/etc/link-agent/config` 以外的数据，监控历史保存在 Hub 侧；
- **容器重启后**：`/run/link-agent.pid` 与进程都会消失，link-agent **不会自动拉起**，需要在容器启动后重新执行第 3 节安装命令。本版本不写 entrypoint、不写 cron；如需要随容器启动自动运行，请把启动命令加入容器 entrypoint 或另配 supervisor（后续版本再考虑内置）。

容器内的停止 / 重启命令：

```bash
# 停止
kill "$(cat /run/link-agent.pid)"

# 重启（重新执行安装命令即可，会先停旧进程再启动）
curl -fsSL "__HUB_URL__/content/install-agent" | sudo bash -s -- --hub-url "__HUB_URL__" --token "<AGENT_TOKEN>"
```

## 6. 卸载

### 6.1 宿主机（systemd）

```bash
sudo systemctl disable --now link-agent
sudo rm -f /etc/systemd/system/link-agent.service
sudo rm -rf /etc/link-agent
sudo rm -f /usr/local/bin/link-agent
sudo systemctl daemon-reload
```

### 6.2 容器（后台进程）

```bash
kill "$(cat /run/link-agent.pid)" 2>/dev/null || true
sudo rm -f /run/link-agent.pid /var/log/link-agent.log
sudo rm -rf /etc/link-agent
sudo rm -f /usr/local/bin/link-agent
```

卸载后可在 Hub「服务器」页面删除该服务器记录。

## 7. 常见问题

| 现象 | 可能原因 | 处理 |
|---|---|---|
| 安装命令返回 401 / 日志提示 Token 无效 | Token 错误、已被重置或复制不完整 | 在 Hub「重置 Token」后复制完整新命令重装 |
| 连接返回 403 | 该服务器在 Hub 上被暂停监控 | 在 Hub 恢复监控，Agent 会自动重连 |
| 没有 `systemctl` / `/run/systemd/system` 不存在 | 容器或非 systemd 系统 | 安装脚本自动改用容器分支（`setsid` 后台进程 + PID 文件），无需额外操作 |
| `setsid: command not found` | 精简容器缺少 util-linux | 安装 util-linux 后重跑安装命令（`apt-get install -y util-linux` / `apk add util-linux`） |
| 容器重启后 Hub 显示离线 | 容器重启清空了 `/run` 与进程，不会自动拉起 | 重新执行安装命令；需要自启请写入 entrypoint 或 supervisor |
| `kill -0 "$(cat /run/link-agent.pid)"` 失败 | PID 文件缺失 / 进程已退出 | 看 `tail -n 100 /var/log/link-agent.log`，修复后重跑安装命令 |
| `/var/log/link-agent.log` 持续增大 | 容器分支未配置日志轮转 | 按 §4.3 配置 logrotate 或定时截断 |
| `curl: command not found` | 系统缺少 curl | 安装 curl 后重试 |
| 下载 404 | 架构不支持，或 Release 尚未发布对应二进制 | 核对 `uname -m`，确认 super-link 版本已发布 |
| 下载超时 / TLS 错误 | 网络受限、需要代理 | 配置出站代理，或用 `RELEASE_BASE` 指向镜像源（域名加入 `RELEASE_ALLOWED_HOSTS`） |
| `RELEASE_BASE 主机 ... 不在允许列表` | 镜像源未显式授权 | 用 `RELEASE_ALLOWED_HOSTS="github.com <镜像域名>"` 重试 |
| `systemctl is-active` 不是 active | 配置缺失、Hub 不可达、Token 无效 | 看 `journalctl -u link-agent -n 100` 的具体报错 |
| Hub 一直显示「等待连接」 | Agent 未启动、Hub 不可达、防火墙拦截 | 宿主机查 `systemctl status`，容器查 `kill -0` / `tail`，并 `curl __HUB_URL__/content/install-agent`、检查出站规则 |
| 容器内 CPU / 内存 / Swap 显示为 0 | cgroup 未挂载、权限不足或 `USE_CGROUP=false` | 检查 `/sys/fs/cgroup/cpu.stat`、`memory.current` 是否可读；确认 `USE_CGROUP=auto`（或 `true`），并看日志中的 cgroup 失败原因 |
| Docker 区一直为空 | socket 未挂载 / daemon 未运行 / `DOCKER_HOST` 不支持 | 挂载 `/var/run/docker.sock`，或设置 `DOCKER_HOST=unix:///path/to/docker.sock` / `tcp://host:port`；其他指标不受影响 |
| 重装后仍连旧 Hub | 旧进程未重启或配置未覆盖 | 宿主机 `systemctl restart link-agent`；容器重跑安装命令，检查 `/etc/link-agent/config` |

## 8. 安全纪律

- Agent Token 是敏感凭据：只在安装命令中使用，不要写入脚本、日志、工单或聊天记录；
- 配置文件 `/etc/link-agent/config` 必须保持 `600`、属主 `root`；
- 容器分支日志 `/var/log/link-agent.log` 权限 `640`，agent 只记录版本、Hub 地址与错误原因，不记录 Token；
- 排查问题时如果日志中出现 Token，先脱敏再发送；
- 本文档不包含任何真实 Token，Hub 返回的也只是模板。

## 9. 收集排查信息

### 9.1 宿主机（systemd）

```bash
systemctl status link-agent --no-pager
journalctl -u link-agent -n 100 --no-pager
cat /etc/os-release | head -n 5
uname -a
```

### 9.2 容器（后台进程）

```bash
cat /run/link-agent.pid 2>/dev/null
kill -0 "$(cat /run/link-agent.pid)" 2>/dev/null && echo running
tail -n 100 /var/log/link-agent.log
cat /etc/os-release | head -n 5
uname -a
```

把以上输出（脱敏后）与失败的命令一起提供给用户或 AI 助手。
