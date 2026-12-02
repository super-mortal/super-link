// 磁盘采集器（口径：PRD docs/prd/refinements-v0.1.3-3.md §3 R64 / §2 D1，
// 对齐 beszel agent/disk.go 的默认口径：只监控根文件系统）
//
// 数据源组合：
//   - 用量数字：df -P -k 输出（-P 为 POSIX 单行格式，不折行、挂载点含空格
//     也能按列切分；-k 固定 1024 字节块——POSIX 下 -P 默认 512 字节块，
//     显式 -k 消除单位歧义）；
//   - 文件系统类型：/proc/self/mountinfo（fstype 用于伪文件系统排除）。
//
// 上报口径：只保留 mountpoint 为 "/" 的根文件系统。immutable 系统（如
// Fedora Silverblue）真实根挂在 /sysroot，与 beszel 一致回退到 "/sysroot"。
// 其余所有挂载点（NFS / CSI / bind / docker 的 /etc/hosts 等）一律不上报；
// 额外挂载点配置本轮不做。
//
// 伪文件系统排除保留（PRD §5.3「只统计真实块设备」，封闭清单）：proc、sysfs、
// tmpfs、devtmpfs、squashfs 及零块设备。overlay 是容器根文件系统本身，按真实
// 根盘照常上报（R78，对齐 beszel）；只有非根挂载点仍被丢弃。根盘若命中上述
// 伪文件系统 / 零块设备，返回空 disks 并写警告日志，不影响其他指标（Hub 接受
// 空 disks）。mountinfo 读不到时按 df 源名列兜底排除。
//
// 跨平台取舍同 cpu.go：非 Linux 运行期 df / mountinfo 缺失，降级为空列表
// + 日志（Hub 接受空 disks，不影响其余指标——PRD §5.3）。

package main

import (
	"context"
	"log/slog"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"time"
)

// DiskUsage 单个挂载点用量（字节）；JSON 字段与 AgentReportController
// parseDisks 白名单（mount / used / total）一致
type DiskUsage struct {
	Mount string `json:"mount"`
	Used  uint64 `json:"used"`
	Total uint64 `json:"total"`
}

// dfTimeout df 命令超时：df 对僵死的 NFS 挂载会无限阻塞，采集不能拖垮
// task19 的回传循环
const dfTimeout = 10 * time.Second

// diskRootFallback immutable 系统（ostree 系）的根文件系统挂载点；与
// beszel agent/disk.go 的 getRootMountPoint 一致
const diskRootFallback = "/sysroot"

// excludedFsTypes 伪文件系统排除清单（PRD §5.3，封闭）
var excludedFsTypes = map[string]bool{
	"proc":     true,
	"sysfs":    true,
	"tmpfs":    true,
	"devtmpfs": true,
	"squashfs": true,
}

// excludedFsNames df 源名列的兜底排除名：mountinfo 查不到该挂载点（异常）
// 时使用。devtmpfs 在 df 源名列常显示为 udev；squashfs 源名列即 squashfs。
var excludedFsNames = map[string]bool{
	"proc":     true,
	"sysfs":    true,
	"tmpfs":    true,
	"devtmpfs": true,
	"udev":     true,
	"squashfs": true,
}

// mountInfo /proc/self/mountinfo 中本采集关心的字段
type mountInfo struct {
	// fsType 文件系统类型：排除清单依据（比 df 源列名权威）
	fsType string
}

// dfEntry df -P -k 输出的一行（未过滤）
type dfEntry struct {
	source string
	total  uint64 // 字节（1024 块 × 1024）
	used   uint64 // 字节
	mount  string
}

// collectDisks 采集磁盘用量：df 拿数字，mountinfo 拿类型；只保留根文件系统
func collectDisks() []DiskUsage {
	ctx, cancel := context.WithTimeout(context.Background(), dfTimeout)
	defer cancel()
	out, err := exec.CommandContext(ctx, "df", "-P", "-k").Output()
	if err != nil {
		slog.Warn("磁盘采集失败，本次上报空列表", "error", err)
		return []DiskUsage{}
	}
	mounts := readMountinfo()
	return filterDiskEntries(parseDfOutput(string(out)), mounts, rootMountPoint())
}

// rootMountPoint 返回根文件系统挂载点。默认 "/"；ostree 系 immutable 系统
// （Fedora Silverblue / CoreOS / Flatcar / 原子版 RHEL / CentOS）真实根在
// "/sysroot"，与 beszel 的 getRootMountPoint 判定一致。
func rootMountPoint() string {
	if data, err := os.ReadFile("/etc/os-release"); err == nil {
		content := string(data)
		if strings.Contains(content, "fedora") && strings.Contains(content, "silverblue") ||
			strings.Contains(content, "coreos") ||
			strings.Contains(content, "flatcar") ||
			strings.Contains(content, "rhel-atomic") ||
			strings.Contains(content, "centos-atomic") {
			if _, err := os.Stat(diskRootFallback); err == nil {
				return diskRootFallback
			}
		}
	}
	// /run/ostree 是 ostree 系系统的可靠标记
	if _, err := os.Stat("/run/ostree"); err == nil {
		if _, err := os.Stat(diskRootFallback); err == nil {
			return diskRootFallback
		}
	}
	return "/"
}

// readMountinfo 读 /proc/self/mountinfo，建「挂载点 → fstype」表
//
// 行格式（内核 Documentation/filesystems/proc.txt）：
//
//	36 35 98:0 /mnt1 /mnt2 rw,noatime master:1 - ext3 /dev/root rw,errors=continue
//	(1)(2)(3)   (4)   (5)   ...          可选字段...      -  (9)   (10)      (11)
//
// (5) 之后到 "-" 分隔符之前是任意长度的可选字段（shared:X / master:X /
// tag:value），故定位 "-" 后再取其后一项（fstype）。挂载点在 mountinfo 里以
// 八进制转义表示（空格 \040 等），需反转义才能与 df 输出的原始路径对齐。
// 同一挂载点被重复挂载（overmount）时后出现者才是可见的那个（与 df 一致），
// 故后者覆盖前者。
func readMountinfo() map[string]mountInfo {
	data, err := os.ReadFile("/proc/self/mountinfo")
	if err != nil {
		slog.Warn("读取 /proc/self/mountinfo 失败，磁盘类型判断降级为按名排除", "error", err)
		return nil
	}
	return parseMountinfoContent(string(data))
}

// parseMountinfoContent 解析 /proc/self/mountinfo 内容（纯函数，测试用
// fixture；行格式注释见 readMountinfo）
func parseMountinfoContent(content string) map[string]mountInfo {
	mounts := make(map[string]mountInfo)
	for _, line := range strings.Split(content, "\n") {
		fields := strings.Fields(line)
		sep := -1
		for i, f := range fields {
			if f == "-" {
				sep = i
				break
			}
		}
		// sep < 5 时 fields[4]（挂载点）不存在；sep+1 越界则没有 fstype
		if sep < 5 || sep+1 >= len(fields) {
			continue
		}
		mounts[unescapeMountPath(fields[4])] = mountInfo{fsType: fields[sep+1]}
	}
	return mounts
}

// unescapeMountPath 还原 mountinfo 的八进制转义（\040 空格、\011 制表、
// \012 换行、\134 反斜杠；内核对路径里的这几类字符统一转义，真实路径
// 中的反斜杠一定写成 \134，不会误判）
func unescapeMountPath(s string) string {
	if !strings.Contains(s, `\`) {
		return s
	}
	return strings.NewReplacer(`\040`, " ", `\011`, "\t", `\012`, "\n", `\134`, `\`).Replace(s)
}

// parseDfOutput 解析 df -P -k 输出。表头（含本地化表头）第二列非数字，
// 被 ParseUint 自然跳过。挂载点是最后一列且可能含空格（-P 保证单行不
// 折行），故第 6 列起整体作为挂载点（含多个连续空格时会折叠成一个，
// 真实挂载点几乎不会出现，且 Hub 侧 mount ≤255 字符）。
func parseDfOutput(out string) []dfEntry {
	var entries []dfEntry
	for _, line := range strings.Split(out, "\n") {
		fields := strings.Fields(line)
		if len(fields) < 6 {
			continue
		}
		total, err := strconv.ParseUint(fields[1], 10, 64)
		if err != nil {
			continue
		}
		used, err := strconv.ParseUint(fields[2], 10, 64)
		if err != nil {
			continue
		}
		entries = append(entries, dfEntry{
			source: fields[0],
			total:  total * 1024,
			used:   used * 1024,
			mount:  strings.Join(fields[5:], " "),
		})
	}
	return entries
}

// filterDiskEntries 只保留根文件系统（口径集中在此，便于测试）：
//   - 优先取 rootMount；取不到且它并非 /sysroot 时回退 /sysroot（immutable
//     系统真实根）；
//   - 根盘零块设备（total=0）或 fstype 命中伪文件系统清单时返回空列表并
//     写警告（mountinfo 缺失时退回按 df 源列名判断）；
//   - 其他挂载点（NFS / CSI / bind / docker 的 /etc/hosts 等）一律丢弃，
//     原 major:minor 去重随「只保留根盘」自然失效，已删除。
func filterDiskEntries(entries []dfEntry, mounts map[string]mountInfo, rootMount string) []DiskUsage {
	root, ok := findDfEntry(entries, rootMount)
	if !ok && rootMount != diskRootFallback {
		root, ok = findDfEntry(entries, diskRootFallback)
	}
	if !ok {
		slog.Warn("未找到根文件系统挂载点，本次上报空列表", "mount", rootMount)
		return []DiskUsage{}
	}
	if root.total == 0 {
		slog.Warn("根文件系统块设备为空，本次上报空列表", "mount", root.mount)
		return []DiskUsage{}
	}
	if mi, ok := mounts[root.mount]; ok {
		if excludedFsTypes[mi.fsType] {
			slog.Warn("根文件系统为伪文件系统，本次上报空列表", "mount", root.mount, "fstype", mi.fsType)
			return []DiskUsage{}
		}
	} else if excludedFsNames[root.source] {
		slog.Warn("根文件系统源名为伪文件系统，本次上报空列表", "mount", root.mount, "source", root.source)
		return []DiskUsage{}
	}
	return []DiskUsage{{Mount: root.mount, Used: root.used, Total: root.total}}
}

// findDfEntry 查找指定挂载点的 df 行（精确匹配）
func findDfEntry(entries []dfEntry, mount string) (dfEntry, bool) {
	for _, e := range entries {
		if e.mount == mount {
			return e, true
		}
	}
	return dfEntry{}, false
}
