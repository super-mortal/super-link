# link-agent 安装指南（AI 版）

> 本文件由 super-link 主控下发，供 AI 助手或运维人员在**被监控机器**上执行。
> 文档中的 `__HUB_URL__` 会在下发时替换为实际 Hub 地址；`<AGENT_TOKEN>` 由用户提供。
>
> 核心原则：**不预设运行环境**。宿主机、Docker 容器、Kubernetes Pod 都可能出现，
> 必须先用 §0.5 的命令探测，再按 §3.2 决策树选择安装方式，按 §5 矩阵判断能否自启。
> 探测结果与推导过程要能解释清楚，不要凭经验猜。

## 0. 给 AI 助手的执行约束

- 先完整读完本文档，再执行命令；不要跳步，不要只看某一节。
- 任何结论都必须来自本机实际探测（命令输出），不要假设「大概率是 systemd」。
- 不要修改安装脚本内容，不要跳过 SHA-256 校验，不要用 `curl -k`。
- 不要在任何回复、日志、工单或脚本里回显 Agent Token。
- 可恢复的问题先自行尝试 2–3 种合理方式（重试、换源、查 DNS / 代理 / 防火墙），
  仍失败时再报告，并给出失败命令、完整错误和系统信息。
- 只操作这台被监控机器，不要改动 Hub 服务器。
- 探测结果无法满足持久化或自启时，**必须明确告知用户偏差**，不要用「应该没问题」糊弄。

## 0.5 环境画像（必做，先探测再决定）

按顺序执行，把输出记录下来；后续每一步都引用这些结果：

```bash
# 系统与架构
uname -s
uname -m

# 权限与 PID 1（判断是否容器 / systemd）
id -u
cat /proc/1/comm
[ -d /run/systemd/system ] && echo systemd-ok
[ -d /var/run/secrets/kubernetes.io/serviceaccount ] && echo k8s

# 根盘与候选持久目录的文件系统类型
findmnt -n -o FSTYPE /
findmnt -n -o FSTYPE /var/lib
findmnt -n -o FSTYPE /data 2>/dev/null
findmnt -n -o FSTYPE /opt 2>/dev/null

# 可用的调度器
command -v systemctl
command -v crontab
command -v supervisord
command -v setsid
command -v curl
```

判读规则：

| 探测结果 | 结论 |
| --- | --- |
| `/proc/1/comm` 是 `systemd` 且 `/run/systemd/system` 存在 | 宿主机模式，安装脚本走 systemd 分支 |
| PID 1 不是 systemd（常见 `tini` / `bash` / 应用进程） | 容器模式，安装脚本走后台进程分支 |
| 存在 `/var/run/secrets/kubernetes.io/serviceaccount` | Kubernetes Pod，额外关注 §5.2 |
| 根盘 FSTYPE 是 `overlay` / `tmpfs` / `aufs` | 根盘不持久，必须按 §3.3 评估持久化 |
| 根盘是 `ext4` / `xfs` / `btrfs` 等块设备文件系统 | 根盘持久，可用 §3.1 标准安装 |
| `setsid` 缺失且为容器模式 | 先装 util-linux，否则脚本会拒绝安装 |
| `crontab` / `supervisord` 可用 | 记录下来，§5 判断自启时可能用到 |

补充说明：

- 只检查 `systemctl` 是否存在不够：容器里可能装了 systemd 工具但没有 systemd PID 1。
- `/run`、`/tmp` 通常会在容器重启后清空，不能作为持久化位置。
- 判断「持久」以实际挂载为准，不要只看目录名；`/data` 也可能是 overlay 的一部分。

## 1. 这是什么

- `link-agent` 是 super-link 的服务器监控 Agent，静态二进制、无运行时依赖。
- 宿主机上由 **systemd** 托管（`link-agent.service`，开机自启、崩溃自动重启）。
- 没有 systemd 的容器内以 **后台进程 + PID 文件** 常驻：
  `/run/link-agent.pid`、日志 `/var/log/link-agent.log`；容器重启后需要重新拉起。
- Agent 启动后**主动连接 Hub** 并保持长连接；Hub 每 2 分钟在连接上下发一次采集指令，
  Agent 采集后**主动上报** CPU、内存、磁盘（仅根文件系统 `/`，immutable 系统为 `/sysroot`）、
  网络、负载、开机时长与 Docker 数据。
- 采集口径随运行环境不同：容器内 CPU / 内存 / Swap 默认读 cgroup，磁盘上报根盘，
  负载 / 开机时长仍是宿主值；详见 §4.5。
- Hub 地址：`__HUB_URL__`
- Agent Token：由用户在 super-link「添加服务器 / 重置 Token」弹窗中获取，
  服务端只保存哈希，明文只展示一次。

## 2. 执行流程（按顺序）

1. 执行 §0.5 环境画像，记录系统、架构、托管方式、根盘类型、调度器。
2. 按 §3.2 决策树确定「标准安装」或「持久化安装」。
3. 用 §3.1 的命令安装；持久化场景再按 §3.3 复制到持久目录。
4. 按 §4 验证进程、日志与 Hub 侧状态。
5. 按 §5 判断自启能力；不能自启时按 §5.4 给出明确声明与可选方案。
6. 按 §7 汇报三行：安装位置、持久化位置、自启方式。

## 3. 安装

### 3.1 安装命令

```bash
curl -fsSL "__HUB_URL__/content/install-agent" | sudo bash -s -- \
  --hub-url "__HUB_URL__" --token "<AGENT_TOKEN>"
```

已经是 root 且系统没有 `sudo` 时，去掉命令里的 `sudo` 直接执行。

安装脚本会依次完成：

1. 校验 Linux、root 权限与 `curl`，识别托管方式
   （`systemctl` 可用 + `/run/systemd/system` 存在 → systemd；否则容器）；
2. 识别 CPU 架构，选择 `link-agent-linux-amd64` 或 `link-agent-linux-arm64`；
3. 从 GitHub Releases 下载二进制与同名 `.sha256`，**强制**校验 SHA-256；
4. 安装到 `/usr/local/bin/link-agent`（权限 755）；
   覆盖安装先下载到临时目录，校验通过后同目录原子 `mv` 替换；
5. 写入配置 `/etc/link-agent/config`（`HUB_URL` 与 `AGENT_TOKEN`，权限 600）；
6. 按环境启动：
   - **systemd**：写入 `/etc/systemd/system/link-agent.service`，
     `daemon-reload`，首次 `enable --now`，重复安装 `restart`；
   - **容器**：停旧进程（PID 文件 + `pgrep` 兜底），`setsid` 后台启动，
     PID 写入 `/run/link-agent.pid`，日志追加到 `/var/log/link-agent.log`，
     等待 2 秒后 `kill -0` 验证存活。

网络受限时：

- 脚本内 `curl` 会读取 `http_proxy` / `https_proxy` / `no_proxy`；
  经 `sudo` 执行时可能需要 `sudo -E` 或把代理变量加入 `sudoers` 的 `env_keep`；
- 可用 `RELEASE_BASE` 指向镜像源，同时把镜像域名加入 `RELEASE_ALLOWED_HOSTS`
  （例如 `RELEASE_ALLOWED_HOSTS="github.com mirror.example.com"`），
  否则脚本会因主机不在白名单而拒绝；
- `RELEASE_BASE` 必须是 `https://`；二进制与 `.sha256` 必须来自同一 Release。

### 3.2 安装位置决策树

```text
根盘是否持久？（§0.5 的 findmnt -o FSTYPE /）
├── 是（ext4 / xfs / btrfs 等块设备）
│   └── 走 §3.1 标准安装：二进制 / 配置 / 服务都在根盘，重启后仍存在
└── 否（overlay / tmpfs / aufs 等）
    ├── 存在可写的持久挂载（/data、/opt、/home、/var/lib 等不在 overlay 上的目录）
    │   └── 走 §3.1 标准安装 + §3.3 持久化安装：把二进制与配置复制到持久目录
    └── 没有可写持久挂载
        └── 走 §3.1 标准安装，并在汇报中明确写：重启后二进制与配置会丢失，
            需要重新执行安装命令（§5.4 给出可选方案）
```

判断时要注意：

- 「目录存在」不等于「持久」：常见容器镜像里 `/data` 也可能在 overlay 上。
- 只读挂载不能作为持久化位置，必须实际可写（可先 `touch` 测试再删除）。
- 持久化只解决「文件还在」，不代表能自启；自启看 §5。

### 3.3 持久化安装（仅根盘不持久时）

目标：让二进制与配置脱离会被清空的根盘，并在每次环境启动后由 §5 的调度器重新拉起。
按下面的方法自行实现，不要求照抄固定脚本：

1. **选目录**：从 §0.5 探测到的可写持久挂载里选一个（如 `/data`、`/opt`、`/home`），
   建独立子目录（如 `<持久目录>/link-agent`）；用 `touch` 实测可写，只读挂载不能用。
2. **复制文件**：把 §3.1 装好的 `/usr/local/bin/link-agent` 复制过去并保持 `755`，
   把 `/etc/link-agent/config` 复制过去并保持 `600`；配置含 Token，不要写进启动脚本。
3. **写幂等启动脚本**：脚本放在持久目录里，职责固定为——
   读取同目录的 `config` 并通过环境变量注入（`HUB_URL` / `AGENT_TOKEN` 可覆盖配置文件）、
   按 PID 文件停掉旧进程（失败再用 `pgrep` 兜底）、
   用 `setsid` 从持久副本后台启动并把 PID 写入 `/run/link-agent.pid`、
   等待约 2 秒后用 `kill -0` 确认存活。重复执行只重建进程，不叠加实例。
4. **交给调度器**：把启动脚本的调用写进 §5 对应的机制（systemd / compose entrypoint /
   K8s command / supervisor / cron）。只复制文件、不加调度，重启后仍然不会自动运行。
5. **不要依赖临时路径**：`/run`、`/tmp`、容器可写层都会被清空，不能放二进制或配置。

说明：持久化的目标是「文件还在」，能否「自己起来」由 §5 决定；
两者都满足才算重启后仍被监控。

### 3.4 无法持久化时

如果根盘不持久且找不到任何可写持久挂载：

- 仍然可以安装，Agent 在当前生命周期内正常上报；
- 汇报时必须写明「重启后需重新执行安装命令」；
- 不要伪造 `/data` 之类的目录，也不要把临时目录说成持久目录。

## 4. 验证

### 4.1 宿主机（systemd）

```bash
systemctl is-active link-agent
# 期望：active

systemctl status link-agent --no-pager
# 期望：Active: active (running)，无反复重启

journalctl -u link-agent -n 50 --no-pager
# 期望：连接 Hub、采集 / 上报相关日志，没有持续 401 / 403 / 网络错误
```

### 4.2 容器（后台进程 + PID 文件）

```bash
cat /run/link-agent.pid
# 期望：一个数字 PID

kill -0 "$(cat /run/link-agent.pid)" && echo running
# 期望输出：running

tail -n 50 /var/log/link-agent.log
# 期望：启动、连接 Hub、采集 / 上报日志，没有持续 401 / 403 / 网络错误
```

持久化场景额外确认：

```bash
ls -l <持久目录>/link-agent <持久目录>/config
# 期望：二进制 755、config 600；两者都在持久挂载上
```

### 4.3 日志轮转（容器）

容器分支的日志写在 `/var/log/link-agent.log`，不会自动轮转。任选一种：

- **logrotate（推荐）**：新建 `/etc/logrotate.d/link-agent`：

  ```text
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
- **定时截断（无 logrotate 的精简容器）**：
  在现有定时任务里每天执行 `: > /var/log/link-agent.log`。

日志只包含版本、Hub 地址与错误原因，不包含 Agent Token。

### 4.4 回到 Hub 确认

回到 super-link「服务器」页面确认：

- 该服务器状态变为「在线」；
- 基本信息中出现系统、内核、CPU 核数、内存总量、磁盘总量；
- 2 分钟内出现首批指标（CPU / 内存 / 磁盘 / 网络）与 Docker 数据；
- 磁盘只显示根文件系统 `/` 的用量（immutable 系统为 `/sysroot`），
  容器根盘是 `overlay` 也照常显示，其他挂载点不上报。

### 4.5 采集口径（宿主机 / 容器）

| 指标 | 宿主机 | 容器 |
| --- | --- | --- |
| CPU / 内存 / Swap | `/proc/stat`、`/proc/meminfo` | 默认 `USE_CGROUP=auto`，检测到容器后读 cgroup（v2 优先、回退 v1） |
| 磁盘 | 根文件系统 `/` | 同样只报根文件系统，`overlay` 根盘照常上报 |
| 网络 | `/proc/net/dev` | 跟随容器网络命名空间：bridge 是容器流量，host 网络是宿主流量 |
| 负载 | `/proc/loadavg` | 无独立命名空间，显示**宿主负载** |
| 开机时长 | `/proc/uptime` | 无独立命名空间，显示**宿主开机时长** |
| CPU 核数 | 全部核 | 容器可见核数（cpuset / 亲和性），CPU 使用率同分母（0–100%） |
| Docker | `/var/run/docker.sock` | 默认同上，可用 `DOCKER_HOST` 指向 `unix://` / `tcp://` |

- 容器内 cgroup 不可读时，CPU / 内存 / Swap 显示为空（0）并在日志记录原因，
  **不会**把宿主数据当成容器数据。
- 容器内安装默认监控**容器本身**（cgroup 口径 + 容器根盘）；希望上报宿主口径时，
  可设 `USE_CGROUP=false`（磁盘仍是容器根盘）。
- 容器需使用私有 cgroup namespace（Docker / Podman 默认）；`--cgroupns=host`
  时 CPU / 内存会变成宿主口径。
- `USE_CGROUP` / `DOCKER_HOST` 可放在环境变量或 `/etc/link-agent/config`
  （环境变量优先；重装会覆盖配置文件，自定义项需重新写入）。
- Docker socket 未挂载时 Docker 区为空属预期，agent 只记录一次告警，恢复后自动重试。

## 5. 自启策略矩阵

「自启」只认能活过重启的机制；仅把进程放到后台不算自启。

| 环境 | 可用机制 | 结论 |
| --- | --- | --- |
| systemd 宿主机 | `systemctl enable --now` | 安装脚本已处理，开机自启 + 崩溃重启 |
| Docker 容器 | `restart: always` / `unless-stopped` | 需在容器启动参数或 compose 中配置，安装脚本不写 |
| Docker 容器 | entrypoint / command 调用 §3.3 的启动脚本 | 需用户改镜像或 compose，安装脚本不改 |
| Docker 容器 | `crontab` 的 `@reboot` | 仅当容器内 cron 服务本身会启动时有效，需自行确认 |
| Docker 容器 | supervisord 托管 | 需自行添加 program 配置并保证 supervisord 自启 |
| Kubernetes Pod | Pod spec 的 command / lifecycle / sidecar | 由用户编排；Pod 重建后需重新注入 |
| 以上都没有 | 无 | 明确告知「不会自启」，见 §5.4 |

### 5.1 宿主机与容器

- **systemd 宿主机**：安装脚本已 `enable`，无需额外操作；若被手动 disable，
  重新执行 §3.1 的安装命令即可恢复开机自启与崩溃重启。
- **Docker 容器**：优先让用户在 compose / `docker run` 里配置 `restart: always`
  或 `unless-stopped`；需要持久化时，让 entrypoint 调用 §3.3 的启动脚本（幂等）。
  不要直接修改运行中容器的 entrypoint 冒充已完成自启。
- **调度器兜底**：`crontab` / supervisord 只有在它们自身会随环境启动时才有意义；
  容器内通常没有常驻 cron，不要假设 `crontab -e` 就一定能自启。

### 5.2 Kubernetes

Pod 的 `/run` 与进程随 Pod 重建消失。让用户在 Deployment / DaemonSet 的
command 或 sidecar 中拉起 agent，并确认镜像内已包含二进制与配置；
本指南不自动改用户的编排文件。

### 5.3 持久化与自启的关系

持久化解决「文件还在」，自启解决「进程自己起来」；两者都满足才算「重启后仍被监控」。

### 5.4 不能自启时的声明模板

> 当前环境（容器 / 无 systemd / 无可用调度器）下，link-agent 不会随重启自动启动。
> 本次已安装并运行，Hub 可正常看到指标；重启后需要重新执行安装命令，
> 或由你把启动命令加入 entrypoint / supervisord / K8s spec。

## 6. 升级、重装与容器重启

- **普通升级**：重新执行 §3.1 命令（宿主机重启服务，容器先停旧进程再启动）。
- **重置 Token 后**：旧 Token 立即失效，必须在 Hub 重置弹窗中复制新命令重新执行。
- 升级不会删除 `/etc/link-agent/config` 以外的数据，监控历史保存在 Hub 侧。
- **容器重启后**：`/run/link-agent.pid` 与进程都会消失，link-agent **不会自动拉起**；
  已做 §3.3 持久化的，重新执行持久目录里的启动脚本；未持久化的重新执行 §3.1。
- 停止 / 重启（容器）：

  ```bash
  # 停止
  kill "$(cat /run/link-agent.pid)"

  # 重启：重新执行安装命令（会先停旧进程再启动）
  curl -fsSL "__HUB_URL__/content/install-agent" | sudo bash -s -- \
    --hub-url "__HUB_URL__" --token "<AGENT_TOKEN>"
  ```

## 7. 常见问题

| 现象 | 可能原因 | 处理 |
| --- | --- | --- |
| 安装返回 401 / 日志提示 Token 无效 | Token 错误、已重置或复制不完整 | 在 Hub「重置 Token」后复制完整新命令重装 |
| 连接返回 403 | 该服务器在 Hub 被暂停监控 | 在 Hub 恢复监控，Agent 会自动重连 |
| 没有 `systemctl` / `/run/systemd/system` 不存在 | 容器或非 systemd 系统 | 安装脚本自动改用容器分支，无需额外操作 |
| `setsid: command not found` | 精简容器缺少 util-linux | 安装 util-linux 后重跑（`apt-get install -y util-linux` / `apk add util-linux`） |
| 容器重启后 Hub 显示离线 | `/run` 与进程被清空，不会自动拉起 | 重新执行安装命令或持久目录里的启动脚本；需要自启见 §5 |
| `kill -0 "$(cat /run/link-agent.pid)"` 失败 | PID 文件缺失 / 进程已退出 | 看 `tail -n 100 /var/log/link-agent.log`，修复后重跑 |
| `/var/log/link-agent.log` 持续增大 | 容器分支未配置日志轮转 | 按 §4.3 配置 logrotate 或定时截断 |
| `curl: command not found` | 系统缺少 curl | 安装 curl 后重试 |
| 下载 404 | 架构不支持，或 Release 尚未发布对应二进制 | 核对 `uname -m`，确认 super-link 版本已发布 |
| 下载超时 / TLS 错误 | 网络受限、需要代理 | 配置出站代理，或用 `RELEASE_BASE` 指向镜像源 |
| `RELEASE_BASE 主机 ... 不在允许列表` | 镜像源未显式授权 | 用 `RELEASE_ALLOWED_HOSTS="github.com <镜像域名>"` 重试 |
| `systemctl is-active` 不是 active | 配置缺失、Hub 不可达、Token 无效 | 看 `journalctl -u link-agent -n 100` 的具体报错 |
| Hub 一直显示「等待连接」 | Agent 未启动、Hub 不可达、防火墙拦截 | 查进程与日志，并 `curl __HUB_URL__/content/install-agent`、检查出站规则 |
| 容器内 CPU / 内存 / Swap 为 0 | cgroup 未挂载、权限不足或 `USE_CGROUP=false` | 检查 `/sys/fs/cgroup/cpu.stat`、`memory.current` 是否可读 |
| Docker 区一直为空 | socket 未挂载 / daemon 未运行 / `DOCKER_HOST` 不支持 | 挂载 `/var/run/docker.sock`，或设置正确的 `DOCKER_HOST` |
| 重装后仍连旧 Hub | 旧进程未重启或配置未覆盖 | systemd 重启服务；容器重跑安装命令并检查配置 |

## 8. 安全纪律

- Agent Token 是敏感凭据：只在安装命令中使用，不要写入脚本、日志、工单或聊天记录。
- 配置文件 `/etc/link-agent/config` 必须保持 `600`、属主 `root`。
- 容器分支日志 `/var/log/link-agent.log` 权限 `640`，只记录版本、Hub 地址与错误原因。
- 排查时如果日志中出现 Token，先脱敏再发送。
- 本文档不包含任何真实 Token，Hub 返回的也只是模板。
- 不要使用 `curl -k` 绕过证书校验；TLS 失败应修网络或证书，而不是降级。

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

### 9.3 汇报模板

安装完成后，用三行说明结果（不要贴 Token）：

```text
安装位置：/usr/local/bin/link-agent（或 <持久目录>/link-agent）
持久化位置：/data/link-agent（迁移到持久目录；无持久目录时写「无，重启后需重装」）
自启方式：systemd 开机自启（或 docker restart / entrypoint / supervisord / K8s spec / 不会自启）
```

把以上信息与失败命令、完整错误（脱敏后）一起提供给用户或 AI 助手。
