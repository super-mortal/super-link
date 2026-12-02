# link-agent 安装指南（AI 版）

> 本文件由 super-link 主控下发，供 AI 助手或运维人员在**被监控机器**上执行。
> 文档中的 `__HUB_URL__` 会在下发时替换为实际 Hub 地址；`<AGENT_TOKEN>` 由用户提供。
> 按顺序执行，不要跳过「验证」章节。

## 0. 给 AI 助手的执行约束

- 先完整读完本文档，再执行命令。
- 不要修改安装脚本内容，不要跳过 SHA-256 校验。
- 不要在任何回复、日志或文件中回显 Agent Token。
- 每一步失败时，先按第 7 节排查；仍无法解决时，输出失败的命令、完整错误与该机器的系统信息。
- 只在这台被监控机器上操作，不要改动 Hub 服务器。

## 1. 这是什么

- `link-agent` 是 super-link 的服务器监控 Agent，静态二进制、无运行时依赖，由 systemd 托管。
- Agent 启动后**主动连接 Hub** 并保持长连接；Hub 每 2 分钟在连接上下发一次采集指令，Agent 采集后**主动上报** CPU、内存、磁盘（仅根文件系统 `/`，immutable 系统为 `/sysroot`）、网络、负载、开机时长与 Docker 数据。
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

### 第 3 步 检测权限与依赖

```bash
id -u
sudo -n true        # 非 root 时检查 sudo 是否可用
command -v curl
command -v systemctl
[ -d /run/systemd/system ] && echo systemd-ok
```

- 缺少 `curl`：尝试用包管理器安装（`apt-get install -y curl` / `dnf install -y curl` / `yum install -y curl` / `apk add curl`，非 root 时加 `sudo`），安装后重新检查；仍失败再报告；
- 缺少 `systemctl` 或 `/run/systemd/system` 不存在：确认是否在容器内（`cat /proc/1/comm`）；确认是容器则停止，并说明本版本不支持容器内安装，不要用 `nohup` 等方式强行启动；
- `sudo` 需要密码且无法免密时，告诉用户，由用户提供或手动执行。

### 第 4 步 检测 Hub 连通性

```bash
curl -fsS --retry 3 --retry-delay 2 -o /dev/null -w '%{http_code}\n' "__HUB_URL__/content/install-agent"
```

- 返回 200：继续；
- 非 200 或连接失败：先自行排查 2–3 次（检查 DNS：`getent hosts <Hub 域名>`，没有 `getent` 就用 `nslookup` 或 `ping`；检查 `HTTP_PROXY` / `HTTPS_PROXY`；配置了代理就带代理重试；确认端口 / 防火墙）；仍失败再报告状态码和完整错误。

### 第 5 步 安装

按第 3 节的命令执行安装。安装失败时，先重试 2–3 次；有代理则配置代理，或用 `RELEASE_BASE` 指向镜像源后重试；仍失败再报告完整错误，不要跳过 SHA-256 校验。

### 第 6 步 验证

按第 4 节验证服务状态与日志。短暂报错可等 30 秒再看一次；401 需要用户重置 Token，403 需要用户在 Hub 恢复监控；仍无法恢复再报告。

### 第 7 步 汇报

告诉用户：系统版本、架构、安装结果、服务状态、是否已连接 Hub。

## 3. 安装

执行（把 `<AGENT_TOKEN>` 替换为真实 Token）：

```bash
curl -fsSL "__HUB_URL__/content/install-agent" | sudo bash -s -- --hub-url "__HUB_URL__" --token "<AGENT_TOKEN>"
```

当前已经是 root 且系统没有 `sudo` 时，去掉命令里的 `sudo` 直接执行。

安装脚本会依次完成：

1. 校验 Linux、root 权限、`curl`、systemd；
2. 识别 CPU 架构，选择 `link-agent-linux-amd64` 或 `link-agent-linux-arm64`；
3. 从 GitHub Releases 下载二进制与同名 `.sha256`，并校验 SHA-256；
4. 安装到 `/usr/local/bin/link-agent`（权限 755）；
5. 写入配置 `/etc/link-agent/config`（`HUB_URL` 与 `AGENT_TOKEN`，权限 600）；
6. 写入 `/etc/systemd/system/link-agent.service`，执行 `systemctl daemon-reload`，首次安装 `enable --now`，重复安装 `restart`。

说明：

- 重复执行同一命令即**升级 / 重装**，会覆盖二进制与配置并重启服务；
- 下载源默认是 GitHub Releases；网络受限时可通过环境变量 `RELEASE_BASE` 指向镜像源；
- 不要手动修改 `/etc/link-agent/config`，换 Token 请走 Hub 的「重置 Token」并用新命令重装。

## 4. 验证

```bash
systemctl is-active link-agent
# 期望输出：active

systemctl status link-agent --no-pager
# 期望：Active: active (running)，无反复重启

journalctl -u link-agent -n 50 --no-pager
# 期望：能看到连接 Hub、采集 / 上报相关日志，没有持续的 401 / 403 / 网络错误
```

然后回到 super-link「服务器」页面确认：

- 该服务器状态变为「在线」；
- 基本信息中出现系统、内核、CPU 核数、内存总量、磁盘总量；
- 2 分钟内出现首批指标（CPU / 内存 / 磁盘 / 网络）与 Docker 数据；
- 磁盘只显示根文件系统 `/` 的用量（immutable 系统为 `/sysroot`），其他挂载点不上报。

## 5. 升级与重装

- **普通升级**：重新执行第 3 节命令即可；
- **重置 Token 后**：旧 Token 立即失效，必须在 Hub 重置弹窗中复制新命令并重新执行；
- 升级不会删除 `/etc/link-agent/config` 以外的数据，监控历史保存在 Hub 侧。

## 6. 卸载

```bash
sudo systemctl disable --now link-agent
sudo rm -f /etc/systemd/system/link-agent.service
sudo rm -rf /etc/link-agent
sudo rm -f /usr/local/bin/link-agent
sudo systemctl daemon-reload
```

卸载后可在 Hub「服务器」页面删除该服务器记录。

## 7. 常见问题

| 现象 | 可能原因 | 处理 |
|---|---|---|
| 安装命令返回 401 / 日志提示 Token 无效 | Token 错误、已被重置或复制不完整 | 在 Hub「重置 Token」后复制完整新命令重装 |
| 连接返回 403 | 该服务器在 Hub 上被暂停监控 | 在 Hub 恢复监控，Agent 会自动重连 |
| `systemctl: command not found` | 容器或非 systemd 系统 | 本版本不支持，请改在宿主机安装 |
| `curl: command not found` | 系统缺少 curl | 安装 curl 后重试 |
| 下载 404 | 架构不支持，或 Release 尚未发布对应二进制 | 核对 `uname -m`，确认 super-link 版本已发布 |
| 下载超时 / TLS 错误 | 网络受限、需要代理 | 配置出站代理，或用 `RELEASE_BASE` 指向镜像源 |
| `systemctl is-active` 不是 active | 配置缺失、Hub 不可达、Token 无效 | 看 `journalctl -u link-agent -n 100` 的具体报错 |
| Hub 一直显示「等待连接」 | Agent 未启动、Hub 不可达、防火墙拦截 | 检查服务状态、`curl __HUB_URL__/content/install-agent`、出站规则 |
| 重装后仍连旧 Hub | 旧进程未重启或配置未覆盖 | `systemctl restart link-agent`，检查 `/etc/link-agent/config` |

## 8. 安全纪律

- Agent Token 是敏感凭据：只在安装命令中使用，不要写入脚本、日志、工单或聊天记录；
- 配置文件 `/etc/link-agent/config` 必须保持 `600`、属主 `root`；
- 排查问题时如果日志中出现 Token，先脱敏再发送；
- 本文档不包含任何真实 Token，Hub 返回的也只是模板。

## 9. 收集排查信息

```bash
systemctl status link-agent --no-pager
journalctl -u link-agent -n 100 --no-pager
cat /etc/os-release | head -n 5
uname -a
```

把以上输出（脱敏后）与失败的命令一起提供给用户或 AI 助手。
