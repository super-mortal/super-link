# link-agent（agent/）

super-link 服务器监控模块的被监控端守护进程（PRD：`../docs/prd/server.md` §5.2 / 决策 D2 / D11）。

Go 编写的静态单二进制、零第三方依赖。宿主机由 systemd 托管（开机自启、崩溃自动
重启）；没有 systemd 的容器内以 `setsid` 后台进程 + PID 文件常驻（不依赖
entrypoint / cron，容器重启后需重跑安装命令）。
agent 启动后主动外连 Hub 并保持长连接（长轮询语义），Hub 每 2 分钟在连接上触发
一次采集指令，agent 采集后主动回传本机指标快照（CPU / 内存 / 根文件系统磁盘 /
网络 / 负载 / 开机时长 / Docker 容器）。

## 目录结构

| 文件 | 说明 |
| --- | --- |
| `main.go` | 入口：配置加载、日志（默认 stderr；容器分支经 `LINK_AGENT_LOG` 写 `/var/log/link-agent.log`）、信号处理（SIGTERM/SIGINT 优雅退出）、连接循环与长轮询闭环（`connectOnce` / `collectAndReport`；HTTP 客户端不设总超时，取消走请求级 context） |
| `config.go` | 配置：`/etc/link-agent/config`（KEY=VALUE）+ 环境变量覆盖 |
| `backoff.go` | 指数退避重连框架（初始 1s、倍数 2、上限 60s、±20% 抖动） |
| `backoff_test.go` | 退避框架单元测试（`go test ./...`） |
| `protocol.go` | 长轮询协议：端点路径 / `X-Agent-Token` 头、指令 / 结束行 / 回传信封的 JSON 结构、NDJSON 行分类与读取（保活空行跳过）；协议基准为 `controllers/AgentConnectController.php` 与 `AgentReportController.php` 文件头注释 |
| `ip.go` | IP 采集：`/proc/net/fib_trie` 解析默认路由（0.0.0.0/0）对应的本机 IPv4（Local 表 `/32 host LOCAL` 且非 127.x；零 exec，失败降级空串） |
| `cpu.go` | CPU 采集器：宿主机读 `/proc/stat` 两次采样增量；容器（`USE_CGROUP=auto` 检测到容器或强制 `true`）改读 cgroup 累计 CPU 时间，首采样报 0、计数器重置重建基线（PRD §5.3 口径） |
| `cgroup.go` | cgroup 采集口径：`USE_CGROUP=auto/true/false`、容器检测、CPU（v2 `cpu.stat` / v1 `cpuacct.usage`）、内存 / Swap（v2 `memory.current` / `memory.max` / `memory.swap.*`，v1 `memory.*` / `memory.memsw.*`）；读不到时留空并记录原因，不回退宿主 `/proc` |
| `memory.go` | 内存 / Swap 采集器：宿主机 `/proc/meminfo`（gopsutil Used 口径 + buff/cache + Swap）；容器按 `cgroup.go` 的 cgroup 口径 |
| `disk.go` | 磁盘采集器：`df -P -k` 拿数字 + `/proc/self/mountinfo` 拿 fstype；**只保留 mountpoint 为 `/` 的根文件系统**（immutable 系统如 Fedora Silverblue 回退 `/sysroot`），其余挂载点（NFS / CSI / bind / docker 的 `/etc/hosts` 等）一律不上报（R64）；容器根盘 `overlay` 是根文件系统本身，照常上报（R78） |
| `network.go` | 网络采集器：`/proc/net/dev` 增量 ÷ 实际间隔得速率（NICS 白/黑名单预留扩展点） |
| `load.go` | 负载采集器：`/proc/loadavg` 前三列 |
| `uptime.go` | 开机时长采集器：`/proc/uptime` 第一列 |
| `system.go` | 系统信息采集器：`/etc/os-release`（PRETTY_NAME）+ 内核版本 + 核数 + 架构 |
| `docker.go` | Docker 采集器：Docker Engine API `/containers/json` + `/containers/{id}/stats?stream=false`（容器 CPU = cpu 增量 ÷ system 增量 × 100 不乘核数；内存 = usage − inactive_file；网络 = 各接口累计增量求和速率）；端点默认 `/var/run/docker.sock`，支持 `DOCKER_HOST` 的 `unix://` / `tcp://`；不可用时留空且不刷屏（PRD §5.3 口径，R93） |
| `snapshot.go` | `Snapshot` 结构体（JSON 字段与后端 report 白名单逐字段对齐）+ `Collector.CollectAll()` 全量采集 |
| `cpu_test.go` / `memory_test.go` / `disk_test.go` / `cgroup_test.go` / `network_test.go` / `load_test.go` / `uptime_test.go` / `system_test.go` / `docker_test.go` / `protocol_test.go` / `ip_test.go` | 纯函数单测（fixture 字符串，不依赖真实 `/proc`；cgroup_test 用 fixture / 临时目录验证模式解析、容器检测、cgroup 统计文件与内存口径；docker_test 用 httptest 注入 BaseURL 并覆盖 `DOCKER_HOST` 解析，不碰真实 socket；protocol_test 用 httptest 模拟 Hub 验证指令→回传闭环 / 结束行语义 / 401 停止 / 403 退避 / 保活跳过 / 信封 ok:false；ip_test 覆盖 fib_trie fixture 解析与降级） |
| `link-agent.service` | systemd unit 模板（与 `install-agent.sh` 内嵌 unit 一致，改一边必须改另一边） |
| `install-agent.sh` | 被监控机安装脚本（单一事实源，Hub 经 `/content/install-agent` 下发）：systemd / 容器两分支自动选择，原子替换二进制，容器分支写 PID 与日志 |
| `install-agent-guide.md` | AI 安装指南（单一事实源，Hub 经 `/content/install-agent-guide.md` 下发；正文用 `__HUB_URL__` 占位、不含 Token） |

采集器全部经标准库读 `/proc` / cgroup 文件与执行 `df`，**不写 `//go:build linux`**：
Windows 开发机上 `go vet` / `go test` / 交叉编译均可通过，非 Linux 运行期因数据源缺失
而降级（零值 + 日志）；agent 按决策 D8 只部署在 Linux。Docker 采集（task18）
经 Docker Engine API 填充 `snapshot.go` 的 `Docker` 字段：默认 unix socket，
`DOCKER_HOST` 支持 `unix://` 与 `tcp://`，同样不写构建标签（`net.Dial("unix", ...)`
在 Windows 上可编译，运行期拨号失败即走「不可用留空」降级）。长轮询连接与回传协议（task19）在 `main.go` 的
`connectOnce` / `collectAndReport` 与 `protocol.go`：connect 建连（Token 只走
`X-Agent-Token` 头）→ 逐行读 ndjson（保活空行跳过）→ collect 指令触发
`Collector.CollectAll` 并经 POST report 回传 → 结束行按语义返回（reconnect
立即重连 / superseded 退避）；401 停止重连并记录，403 保持守护按退避重试。

## 构建

```bash
# 本地（开发机）构建
go build -o link-agent .

# 交叉编译（决策 D2：linux/amd64 + linux/arm64，静态编译；版本随主版本
# 发布，决策 D12，版本号经 -ldflags 注入，Hub 详情页据此做落后提示）
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -ldflags "-X main.version=v0.0.6" -o link-agent-linux-amd64 .
CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -ldflags "-X main.version=v0.0.6" -o link-agent-linux-arm64 .

# 校验（提交前门槛）
gofmt -l . && go vet ./... && go test ./...
```

模块名 `github.com/super-mortal/super-link/agent`，`go.mod` 声明 `go 1.23`（保守
下限，CI 的 setup-go 安装 ≥1.23 即可构建）。零第三方依赖：采集全部走标准库
（`/proc`、`net/http`、`encoding/json`），Docker 采集直连 Docker Engine API
（Unix socket），不用 SDK、不用 `docker stats` CLI。

## 配置

优先级：环境变量 > 配置文件 `/etc/link-agent/config`（安装脚本写入，含凭据，
权限 600）。

| 键 | 环境变量 | 必填 | 说明 |
| --- | --- | --- | --- |
| `HUB_URL` | `HUB_URL` | 是 | super-link（Hub）对外地址，如 `https://link.example.com` |
| `AGENT_TOKEN` | `AGENT_TOKEN` | 是 | 本机 Agent Token（只走 `X-Agent-Token` 请求头，添加 / 重置时完整展示一次） |
| — | `LINK_AGENT_LOG` | 否 | 日志文件路径：容器分支由安装脚本设为 `/var/log/link-agent.log`；未设置时写 stderr（systemd journal 采集） |
| `USE_CGROUP` | `USE_CGROUP` | 否 | 采集口径：`auto`（默认，容器内读 cgroup、宿主机读 `/proc`）/ `true`（强制 cgroup）/ `false`（强制 `/proc`）；也可写 `1/0`、`yes/no`、`on/off` |
| `DOCKER_HOST` | `DOCKER_HOST` | 否 | Docker Engine API 端点：`unix:///path/to/docker.sock` 或 `tcp://host:port`；不设置时用 `/var/run/docker.sock` |

`USE_CGROUP` / `DOCKER_HOST` 也可写进 `/etc/link-agent/config`（环境变量优先）；
安装脚本重装会覆盖该文件，自定义项重装后需重新写入。

缺失必填项时 agent 报错退出（中文错误信息，宿主机 `journalctl -u link-agent` 可见，容器分支见 `/var/log/link-agent.log`）。
其它默认值（采集周期 120s（2 分钟）、长轮询连接超时 70s、普通请求超时 30s）见
`config.go` 的 `DefaultConfig()`。注意 `ConnectTimeout` 当前未被 HTTP 客户端
使用：task19 起客户端不设总超时（长轮询 50s 级，总超时只会误杀健康连接），
取消一律走请求级 context，理由见 `newHTTPClient` 注释。

## 采集口径（宿主机 / 容器）

| 指标 | 宿主机 | 容器 |
| --- | --- | --- |
| CPU / 内存 / Swap | `/proc/stat`、`/proc/meminfo` | `USE_CGROUP=auto` 检测到容器时读 cgroup（v2 优先、回退 v1）；`true` / `false` 可强制。cgroup 不可读时这几项上报空值（0）并记录原因，不回退宿主 `/proc` |
| 磁盘 | 根文件系统 `/`（immutable 系统 `/sysroot`） | 同样只报根文件系统；根盘是 `overlay` 也照常上报（R78），非根挂载点仍丢弃 |
| 网络 | `/proc/net/dev` | 跟随容器网络命名空间：bridge 模式是容器流量，host 网络模式是宿主流量 |
| 负载 | `/proc/loadavg` | 无独立命名空间，显示**宿主负载** |
| 开机时长 | `/proc/uptime` | 无独立命名空间，显示**宿主开机时长** |
| CPU 核数 | 全部核 | 容器可见核数（cpuset / 亲和性）；cgroup CPU 百分比以同一核数为分母，结果 0–100 |
| Docker | `/var/run/docker.sock` | 默认同上，可用 `DOCKER_HOST` 指向 `unix://` / `tcp://`；socket 未挂载时 Docker 区为空，不影响其他指标 |

容器需使用私有 cgroup namespace（Docker / Podman 默认）才能让 cgroup 统计只覆盖容器；
`--cgroupns=host` 时 cgroup 根就是宿主根，CPU / 内存会变成宿主口径。
容器内安装默认监控**容器本身**（CPU / 内存 / Swap 为 cgroup 口径、磁盘为容器根盘）；
若希望容器内 agent 上报宿主口径，可设 `USE_CGROUP=false`（改读宿主 `/proc`，磁盘仍是容器根盘）。
Docker 不可用时只记录一次告警，恢复后自动重试并记录恢复日志，不逐周期刷屏。

## 与 install-agent.sh 的关系

安装脚本负责：识别 CPU 架构 → 从 GitHub Release 下载对应静态二进制并校验
SHA-256 → 原子安装到 `/usr/local/bin/link-agent` → 写入配置
`/etc/link-agent/config`（600）→ 按环境选择托管方式：

- **systemd**（`systemctl` 且 `/run/systemd/system` 存在）：写
  `link-agent.service`、`daemon-reload`、首次 `enable --now`、重装 `restart`；
- **容器**（其余情况）：停旧进程 → `setsid` 后台启动 → PID 写
  `/run/link-agent.pid` → 日志追加 `/var/log/link-agent.log` → `kill -0` 验证存活。

两条分支都先下载到临时目录并校验，再同目录 `mv` 原子替换，旧进程在替换完成前
继续服务。`RELEASE_BASE` 仅允许白名单主机（默认 `github.com`，镜像源需显式加入
`RELEASE_ALLOWED_HOSTS`）；二进制与 `.sha256` 同源，信任边界即所选下载源。
容器分支不做 entrypoint / cron，容器重启后需重跑安装命令；日志轮转见
`install-agent-guide.md` §4.3。

本目录的 `link-agent.service` 是 systemd unit 的模板副本（与脚本内嵌 heredoc
逐字节一致），修改时必须同步脚本内的 unit。
