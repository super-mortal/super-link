// cgroup 采集口径（PRD docs/prd/server.md §5.3；refinements-v0.1.4-1 R78 / R93）
//
// USE_CGROUP=auto（默认）：检测到容器环境时，CPU / 内存 / Swap 读 cgroup
// （cgroup v2 优先，回退 v1），宿主机继续读 /proc；true 强制读 cgroup；
// false 强制读 /proc。
//
// 为什么需要：容器内 /proc/stat、/proc/meminfo 默认仍是宿主口径（lxcfs 例外），
// 直接上报会把整机数据当成容器数据；cgroup 的 cpu.stat / memory.current 只
// 统计本容器（私有 cgroup namespace 下挂载根即容器根）。负载（load.go）与
// 开机时长（uptime.go）没有独立的命名空间，容器内仍显示宿主值；网络
// （network.go）跟随容器网络命名空间；CPU 核数（system.go）是容器可见核数，
// cgroup CPU 百分比同以该核数为分母（0–100）。
//
// 读不到时（容器未挂载 cgroup、权限不足、文件缺失）CPU / 内存 / Swap 上报
// 空值（0）并记录原因，不回退宿主 /proc——避免用「看起来正常」的假数据掩盖
// 采集失败。
//
// 跨平台取舍同其他采集器：不写 //go:build linux，全部经 os.ReadFile 读取，
// Windows 上编译 / vet / 单测通过，运行期路径缺失降级为空值 + 日志。

package main

import (
	"errors"
	"fmt"
	"log/slog"
	"math"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	// envUseCgroup 采集口径开关：auto / true / false（true 也可写 1 / yes / on）
	envUseCgroup = "USE_CGROUP"

	// cgroupV2Root cgroup v2 默认挂载点（mountinfo 不可读时的兜底）
	cgroupV2Root = "/sys/fs/cgroup"
	// procSelfCgroup / procSelfMountinfo 进程所属 cgroup 与挂载信息
	procSelfCgroup    = "/proc/self/cgroup"
	procSelfMountinfo = "/proc/self/mountinfo"

	// v1UnlimitedThreshold cgroup v1 「无限制」哨兵值：LONG_MAX 按页对齐，
	// 同时覆盖 32 位内核（beszel 同款判定）
	v1UnlimitedThreshold = uint64(1)<<63 - (1 << 20)
	// v1Unlimited32Bit 32 位内核上的另一种 LONG_MAX 表现
	v1Unlimited32Bit = uint64(2147479552)
)

// cgroupMode USE_CGROUP 解析后的模式
type cgroupMode int

const (
	cgroupModeAuto cgroupMode = iota
	cgroupModeForce
	cgroupModeDisabled
)

// parseCgroupMode 解析 USE_CGROUP：空串 / auto → auto；true / 1 / yes / on
// → 强制 cgroup；false / 0 / no / off → 强制 /proc。无法识别时按 auto 处理并
// 返回 false，由调用方记一次警告。
func parseCgroupMode(raw string) (cgroupMode, bool) {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "", "auto":
		return cgroupModeAuto, true
	case "true", "1", "yes", "on":
		return cgroupModeForce, true
	case "false", "0", "no", "off":
		return cgroupModeDisabled, true
	default:
		return cgroupModeAuto, false
	}
}

// useCgroupAccounting 决定本次是否走 cgroup 口径；第二个返回值是配置无效时的
// 说明（调用方据此记日志）。
func useCgroupAccounting(raw string, container bool) (bool, string) {
	mode, valid := parseCgroupMode(raw)
	if !valid {
		return container, fmt.Sprintf("USE_CGROUP=%q 无法识别（支持 auto/true/false），按 auto 处理", raw)
	}
	switch mode {
	case cgroupModeForce:
		return true, ""
	case cgroupModeDisabled:
		return false, ""
	default:
		return container, ""
	}
}

// agentMetricSettings 启动时解析一次的采集口径
type agentMetricSettings struct {
	useCgroup bool
}

var (
	agentMetricsOnce  sync.Once
	agentMetricsValue agentMetricSettings
)

// agentMetrics 返回进程级采集口径：USE_CGROUP（环境变量 > 配置文件）+ 容器
// 检测。只解析一次，避免每个采集周期重复读配置与日志刷屏。
func agentMetrics() agentMetricSettings {
	agentMetricsOnce.Do(func() {
		raw := readAgentSetting(envUseCgroup)
		container, marker := detectContainer()
		use, note := useCgroupAccounting(raw, container)
		if note != "" {
			slog.Warn(note)
		}
		if use {
			reason := "USE_CGROUP=true"
			if marker != "" {
				reason = "容器（" + marker + "）"
			}
			slog.Info("CPU / 内存 / Swap 使用 cgroup 采集口径", "reason", reason)
		}
		agentMetricsValue = agentMetricSettings{useCgroup: use}
	})
	return agentMetricsValue
}

// containerSignals 容器检测信号（纯数据，便于单测）
type containerSignals struct {
	dockerenv    bool
	containerenv bool
	envContainer string
	selfCgroup   string
	selfNs       string
	pid1Ns       string
}

// containerFromSignals 判定是否运行在容器内，并返回依据。
//
// 判定顺序：/.dockerenv、/run/.containerenv、container 环境变量（systemd /
// LXC 设置）、cgroup namespace 与 PID 1 不同、/proc/self/cgroup 路径含容器
// 运行时标记。宿主 systemd 的 cgroup 路径（/system.slice/...）不会被误判。
func containerFromSignals(s containerSignals) (bool, string) {
	switch {
	case s.dockerenv:
		return true, "/.dockerenv"
	case s.containerenv:
		return true, "/run/.containerenv"
	case strings.TrimSpace(s.envContainer) != "":
		return true, "container 环境变量"
	case s.selfNs != "" && s.pid1Ns != "" && s.selfNs != s.pid1Ns:
		return true, "cgroup namespace"
	case cgroupPathLooksContainer(s.selfCgroup):
		return true, "/proc/self/cgroup"
	default:
		return false, ""
	}
}

// detectContainer 读取实际文件后做容器检测
func detectContainer() (bool, string) {
	return containerFromSignals(containerSignals{
		dockerenv:    fileExists("/.dockerenv"),
		containerenv: fileExists("/run/.containerenv"),
		envContainer: os.Getenv("container"),
		selfCgroup:   readFileString(procSelfCgroup),
		selfNs:       readLinkString("/proc/self/ns/cgroup"),
		pid1Ns:       readLinkString("/proc/1/ns/cgroup"),
	})
}

// cgroupPathLooksContainer /proc/self/cgroup 的路径是否带容器运行时标记
// （docker / kubepods / containerd / libpod / podman / lxc / garden / buildkit）
func cgroupPathLooksContainer(content string) bool {
	markers := []string{"docker", "kubepods", "containerd", "libpod", "podman", "lxc", "garden", "buildkit"}
	for _, line := range strings.Split(content, "\n") {
		parts := strings.SplitN(line, ":", 3)
		if len(parts) < 3 {
			continue
		}
		path := strings.ToLower(parts[2])
		for _, marker := range markers {
			if strings.Contains(path, marker) {
				return true
			}
		}
	}
	return false
}

// cgroupMountPoint 从 mountinfo 内容中找指定 fstype（可选 controller）的挂载点。
// mountinfo 行格式见 disk.go readMountinfo；"-" 之后依次是 fstype、source、
// super options，controller 在 super options（第三列）里按逗号分隔。
func cgroupMountPoint(mountinfo, fstype, controller string) string {
	for _, line := range strings.Split(mountinfo, "\n") {
		left, right, ok := strings.Cut(line, " - ")
		if !ok {
			continue
		}
		post := strings.Fields(right)
		if len(post) == 0 || post[0] != fstype {
			continue
		}
		if controller != "" && !mountOptionHas(post, controller) {
			continue
		}
		fields := strings.Fields(left)
		if len(fields) < 5 {
			continue
		}
		return unescapeMountPath(fields[4])
	}
	return ""
}

// mountOptionHas super options（"-" 后第三列）中是否含指定 controller
func mountOptionHas(post []string, opt string) bool {
	if len(post) < 3 {
		return false
	}
	for _, o := range strings.Split(post[2], ",") {
		if o == opt {
			return true
		}
	}
	return false
}

// cgroupV2Dir cgroup v2 挂载点：优先 mountinfo 的 cgroup2 挂载，其次
// /sys/fs/cgroup/cgroup.controllers 兜底
func cgroupV2Dir(mountinfo string) string {
	if dir := cgroupMountPoint(mountinfo, "cgroup2", ""); dir != "" {
		return dir
	}
	if fileExists(filepath.Join(cgroupV2Root, "cgroup.controllers")) {
		return cgroupV2Root
	}
	return ""
}

// cgroupV1Dir cgroup v1 指定 controller 的挂载点：优先 mountinfo，其次
// /sys/fs/cgroup/<controller> 兜底
func cgroupV1Dir(mountinfo, controller string) string {
	if dir := cgroupMountPoint(mountinfo, "cgroup", controller); dir != "" {
		return dir
	}
	fallback := filepath.Join(cgroupV2Root, controller)
	if dirExists(fallback) {
		return fallback
	}
	return ""
}

// cgroupCPUReader 容器 CPU 累计用量读取器（单位微秒）
type cgroupCPUReader struct {
	read func() (uint64, error)
	desc string
}

// newCgroupCPUReader 探测 cgroup v2 cpu.stat（usage_usec）或 v1
// cpuacct.usage（纳秒，换算微秒）；都读不到时返回原因。
func newCgroupCPUReader() (cgroupCPUReader, error) {
	mountinfo := readFileString(procSelfMountinfo)
	if dir := cgroupV2Dir(mountinfo); dir != "" {
		path := filepath.Join(dir, "cpu.stat")
		if values, err := readCgroupStatValues(path); err == nil {
			if _, ok := values["usage_usec"]; ok {
				return cgroupCPUReader{
					read: func() (uint64, error) {
						current, err := readCgroupStatValues(path)
						if err != nil {
							return 0, err
						}
						usage, ok := current["usage_usec"]
						if !ok {
							return 0, fmt.Errorf("%s 缺少 usage_usec", path)
						}
						return usage, nil
					},
					desc: path,
				}, nil
			}
		}
	}
	if dir := cgroupV1Dir(mountinfo, "cpuacct"); dir != "" {
		path := filepath.Join(dir, "cpuacct.usage")
		if _, err := readUintFile(path); err == nil {
			return cgroupCPUReader{
				read: func() (uint64, error) {
					ns, err := readUintFile(path)
					if err != nil {
						return 0, err
					}
					return ns / 1000, nil
				},
				desc: path,
			}, nil
		}
	}
	return cgroupCPUReader{}, errors.New("未找到可读的 cgroup CPU 统计（v2 cpu.stat / v1 cpuacct.usage）")
}

// cgroupCPUPercent 由 cgroup 累计用量增量计算 0–100 百分比：分母为
// 实际间隔 × 容器可见核数。核数与 system.go 上报值同源（runtime.NumCPU），
// 避免 cpuset 核数与宿主口径使用率互相冲突。
func cgroupCPUPercent(usageDeltaUsec uint64, elapsed time.Duration, cores int) float64 {
	if elapsed <= 0 || cores <= 0 {
		return 0
	}
	window := elapsed.Seconds() * float64(cores) * 1e6
	if window <= 0 {
		return 0
	}
	return math.Min(100, math.Max(0, float64(usageDeltaUsec)/window*100))
}

// cgroupMemoryReader 容器内存读取器
type cgroupMemoryReader struct {
	read func() (MemoryStats, error)
	desc string
}

// newCgroupMemoryReader 探测 cgroup v2（memory.current / memory.max）或
// v1（memory.usage_in_bytes / memory.limit_in_bytes），都不可用时返回原因。
func newCgroupMemoryReader() (cgroupMemoryReader, error) {
	mountinfo := readFileString(procSelfMountinfo)
	if dir := cgroupV2Dir(mountinfo); dir != "" {
		if fileExists(filepath.Join(dir, "memory.current")) && fileExists(filepath.Join(dir, "memory.max")) {
			return cgroupMemoryReader{
				read: func() (MemoryStats, error) {
					hostTotal, hostSwapTotal := hostMemoryTotals()
					return readCgroupV2Memory(dir, hostTotal, hostSwapTotal)
				},
				desc: dir,
			}, nil
		}
	}
	if dir := cgroupV1Dir(mountinfo, "memory"); dir != "" {
		if fileExists(filepath.Join(dir, "memory.usage_in_bytes")) && fileExists(filepath.Join(dir, "memory.limit_in_bytes")) {
			return cgroupMemoryReader{
				read: func() (MemoryStats, error) {
					hostTotal, hostSwapTotal := hostMemoryTotals()
					return readCgroupV1Memory(dir, hostTotal, hostSwapTotal)
				},
				desc: dir,
			}, nil
		}
	}
	return cgroupMemoryReader{}, errors.New("未找到可读的 cgroup 内存统计（v2 memory.current / v1 memory.usage_in_bytes）")
}

// collectCgroupMemory 按 cgroup 口径采集内存 / Swap；失败返回空值 + 原因
func collectCgroupMemory() (MemoryStats, error) {
	reader, err := newCgroupMemoryReader()
	if err != nil {
		return MemoryStats{}, err
	}
	return reader.read()
}

// readCgroupV2Memory 读 cgroup v2 内存：used = memory.current − file cache
// （file − shmem，可回收页缓存不计入实际占用），total = memory.max
// （max 时用宿主机总量）；Swap 取 memory.swap.current / memory.swap.max
// （max 时用宿主机 Swap 总量），文件缺失按 0（旧内核未开启 swap accounting）。
func readCgroupV2Memory(dir string, hostTotal, hostSwapTotal uint64) (MemoryStats, error) {
	usage, err := readUintFile(filepath.Join(dir, "memory.current"))
	if err != nil {
		return MemoryStats{}, err
	}
	limit, unlimited, err := readLimitFile(filepath.Join(dir, "memory.max"))
	if err != nil {
		return MemoryStats{}, err
	}
	stat, err := readCgroupStatValues(filepath.Join(dir, "memory.stat"))
	if err != nil {
		return MemoryStats{}, err
	}
	file, ok := stat["file"]
	if !ok {
		return MemoryStats{}, fmt.Errorf("%s/memory.stat 缺少 file", dir)
	}
	total := normalizeMemoryLimit(limit, unlimited, hostTotal)
	if total == 0 {
		return MemoryStats{}, errors.New("cgroup 内存上限无限制且宿主机内存总量不可读")
	}
	cache := saturatingSub(file, stat["shmem"])
	if cache > usage {
		cache = usage
	}

	swapUsed := uint64(0)
	if current, err := readUintFile(filepath.Join(dir, "memory.swap.current")); err == nil {
		swapUsed = current
	}
	swapTotal := uint64(0)
	if swapMax, swapUnlimited, err := readLimitFile(filepath.Join(dir, "memory.swap.max")); err == nil {
		if swapUnlimited {
			swapTotal = hostSwapTotal
		} else {
			swapTotal = swapMax
		}
	}
	if swapTotal > 0 && swapUsed > swapTotal {
		swapUsed = swapTotal
	}
	return MemoryStats{
		Total:     total,
		Used:      usage - cache,
		Cached:    cache,
		SwapTotal: swapTotal,
		SwapUsed:  swapUsed,
	}, nil
}

// readCgroupV1Memory 读 cgroup v1 内存；Swap 用 memory.memsw.* 减去内存部分，
// 文件缺失（未开启 swap accounting）时 Swap 记 0。
func readCgroupV1Memory(dir string, hostTotal, hostSwapTotal uint64) (MemoryStats, error) {
	usage, err := readUintFile(filepath.Join(dir, "memory.usage_in_bytes"))
	if err != nil {
		return MemoryStats{}, err
	}
	rawLimit, err := readUintFile(filepath.Join(dir, "memory.limit_in_bytes"))
	if err != nil {
		return MemoryStats{}, err
	}
	total := rawLimit
	if isV1Unlimited(rawLimit) {
		total = hostTotal
	}
	if hostTotal > 0 && (total == 0 || hostTotal < total) {
		total = hostTotal
	}
	if total == 0 {
		return MemoryStats{}, errors.New("cgroup 内存上限无限制且宿主机内存总量不可读")
	}
	stat, err := readCgroupStatValues(filepath.Join(dir, "memory.stat"))
	if err != nil {
		return MemoryStats{}, err
	}
	cache, ok := stat["total_cache"]
	if !ok {
		return MemoryStats{}, fmt.Errorf("%s/memory.stat 缺少 total_cache", dir)
	}
	cache = saturatingSub(cache, stat["total_shmem"])
	if cache > usage {
		cache = usage
	}
	stats := MemoryStats{Total: total, Used: usage - cache, Cached: cache}

	memswUsage, errUsage := readUintFile(filepath.Join(dir, "memory.memsw.usage_in_bytes"))
	memswLimit, errLimit := readUintFile(filepath.Join(dir, "memory.memsw.limit_in_bytes"))
	if errUsage == nil && errLimit == nil {
		stats.SwapUsed = saturatingSub(memswUsage, usage)
		if isV1Unlimited(memswLimit) {
			stats.SwapTotal = hostSwapTotal
		} else {
			stats.SwapTotal = saturatingSub(memswLimit, total)
		}
		if stats.SwapTotal > 0 && stats.SwapUsed > stats.SwapTotal {
			stats.SwapUsed = stats.SwapTotal
		}
	}
	return stats, nil
}

// normalizeMemoryLimit 归一化内存上限：无限制或 0 用宿主机总量，超过宿主机
// 总量时按宿主机总量截断（beszel 同款；lxcfs 下 /proc/meminfo 为容器口径）
func normalizeMemoryLimit(limit uint64, unlimited bool, hostTotal uint64) uint64 {
	if unlimited || limit == 0 {
		return hostTotal
	}
	if hostTotal > 0 && hostTotal < limit {
		return hostTotal
	}
	return limit
}

// isV1Unlimited cgroup v1 的两个 LONG_MAX 哨兵值（按页对齐 / 32 位）
func isV1Unlimited(limit uint64) bool {
	return limit == 0 || limit >= v1UnlimitedThreshold || limit == v1Unlimited32Bit
}

// readLimitFile 读 memory.max / memory.swap.max：返回数值与是否为 "max"
func readLimitFile(path string) (uint64, bool, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return 0, false, err
	}
	value := strings.TrimSpace(string(raw))
	if value == "max" {
		return 0, true, nil
	}
	limit, err := strconv.ParseUint(value, 10, 64)
	if err != nil {
		return 0, false, fmt.Errorf("解析 %s 失败：%w", path, err)
	}
	return limit, false, nil
}

// hostMemoryTotals 宿主机 /proc/meminfo 的 MemTotal / SwapTotal：仅用于
// cgroup 上限为「无限制」时给出可对比的总量；读取失败返回 0。
func hostMemoryTotals() (uint64, uint64) {
	data, err := os.ReadFile("/proc/meminfo")
	if err != nil {
		return 0, 0
	}
	mem := parseMemInfo(string(data))
	return mem["MemTotal"], mem["SwapTotal"]
}

// readCgroupStatValues 读取 key value 形式的 cgroup 统计文件
func readCgroupStatValues(path string) (map[string]uint64, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	return parseCgroupStat(string(data)), nil
}

// parseCgroupStat 解析 cgroup v1 / v2 的统计文件（每行两列，第二列为无符号
// 整数）；格式不符的行跳过。
func parseCgroupStat(content string) map[string]uint64 {
	values := make(map[string]uint64)
	for _, line := range strings.Split(content, "\n") {
		fields := strings.Fields(line)
		if len(fields) != 2 {
			continue
		}
		value, err := strconv.ParseUint(fields[1], 10, 64)
		if err == nil {
			values[fields[0]] = value
		}
	}
	return values
}

// readUintFile 读取只含一个无符号整数的文件（cgroup 用量 / quota 等）
func readUintFile(path string) (uint64, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return 0, err
	}
	value, err := strconv.ParseUint(strings.TrimSpace(string(data)), 10, 64)
	if err != nil {
		return 0, fmt.Errorf("解析 %s 失败：%w", path, err)
	}
	return value, nil
}

// readFileString 读取文件内容；失败返回空串（容器检测等软信号使用）
func readFileString(path string) string {
	data, err := os.ReadFile(path)
	if err != nil {
		return ""
	}
	return string(data)
}

// readLinkString 读取符号链接目标；失败返回空串（cgroup namespace 对比）
func readLinkString(path string) string {
	target, err := os.Readlink(path)
	if err != nil {
		return ""
	}
	return target
}

// fileExists 路径存在且不是目录
func fileExists(path string) bool {
	info, err := os.Stat(path)
	return err == nil && !info.IsDir()
}

// dirExists 路径存在且是目录
func dirExists(path string) bool {
	info, err := os.Stat(path)
	return err == nil && info.IsDir()
}
