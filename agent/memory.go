// 内存 / Swap 采集器（口径：PRD docs/prd/server.md §5.3「内存 / Swap」；R93）
//
// 宿主机（USE_CGROUP=false / auto 未检测到容器）：数据源 /proc/meminfo
// （单位 kB，换算字节）：
//   - Used = MemTotal − MemAvailable：PRD §5.3 明确的 gopsutil Used 口径
//     （近似 Total − Available）。MemAvailable 已扣除不可回收页，故 Used
//     含 shmem；仅在异常（Available > Total）时饱和减法兜底为 0；
//   - buff/cache = Cached + SReclaimable + Buffers − Shmem：beszel
//     calculateHostMemoryUsage 口径（gopsutil 的 Cached 已含 SReclaimable；
//     shmem 计入 Cached 但不可回收，扣除避免虚高）；
//   - Swap used = SwapTotal − SwapFree。
//
// 容器（USE_CGROUP=auto 检测到容器，或 true 强制）：改读 cgroup v2
// （memory.current / memory.max / memory.stat / memory.swap.*）或 v1
// （memory.* / memory.memsw.*），见 cgroup.go；上限无限制时用宿主机总量做
// 对比基准。cgroup 读不到时本次上报空值（全 0）并记录原因，不回退宿主
// /proc，避免假数据。
//
// 跨平台取舍同 cpu.go：不写构建标签，非 Linux 运行期降级为全 0 + 日志。

package main

import (
	"log/slog"
	"os"
	"strconv"
	"strings"
)

// MemoryStats 内存与 Swap 用量（字节）
type MemoryStats struct {
	Total     uint64
	Used      uint64
	Cached    uint64
	SwapTotal uint64
	SwapUsed  uint64
}

// parseMemInfo 解析 /proc/meminfo（"Key:  <value> kB" 行）为字节数。
// 非数字行（个别内核字段无单位）跳过；meminfo 约定单位为 kB。
func parseMemInfo(content string) map[string]uint64 {
	m := make(map[string]uint64)
	for _, line := range strings.Split(content, "\n") {
		key, value, ok := strings.Cut(line, ":")
		if !ok {
			continue
		}
		fields := strings.Fields(strings.TrimSpace(value))
		if len(fields) == 0 {
			continue
		}
		kb, err := strconv.ParseUint(fields[0], 10, 64)
		if err != nil {
			continue
		}
		m[strings.TrimSpace(key)] = kb * 1024
	}
	return m
}

// memoryStatsFrom 由 meminfo 派生指标（口径集中在此，便于测试）
func memoryStatsFrom(m map[string]uint64) MemoryStats {
	total := m["MemTotal"]
	cached := m["Cached"] + m["SReclaimable"] + m["Buffers"]
	return MemoryStats{
		Total: total,
		// gopsutil Used 口径：Total − Available（含 shmem，PRD §5.3）。
		// MemAvailable 自内核 3.14（2014）起存在，被监控机不可能缺该字段；
		// 缺失时 Available=0、Used=Total，Hub 侧另有 mem_used ≤ mem_total
		// 截断兜底（AgentReportController::parseMetrics）
		Used:      saturatingSub(total, m["MemAvailable"]),
		Cached:    saturatingSub(cached, m["Shmem"]),
		SwapTotal: m["SwapTotal"],
		SwapUsed:  saturatingSub(m["SwapTotal"], m["SwapFree"]),
	}
}

// collectMemory 采集内存 / Swap（cgroup 口径失败或 /proc 读取失败返回全 0 + 日志）
func collectMemory() MemoryStats {
	if agentMetrics().useCgroup {
		stats, err := collectCgroupMemory()
		if err != nil {
			slog.Warn("cgroup 内存 / Swap 采集失败，本次留空", "reason", err)
			return MemoryStats{}
		}
		return stats
	}
	data, err := os.ReadFile("/proc/meminfo")
	if err != nil {
		slog.Warn("内存采集失败，本次报 0", "error", err)
		return MemoryStats{}
	}
	return memoryStatsFrom(parseMemInfo(string(data)))
}

// saturatingSub 逐个扣除，任一被减数大于当前值时结果饱和为 0（防 uint64
// 下溢回绕；beszel agent/system.go 同款工具函数）
func saturatingSub(value uint64, subtrahends ...uint64) uint64 {
	for _, s := range subtrahends {
		if s > value {
			return 0
		}
		value -= s
	}
	return value
}
