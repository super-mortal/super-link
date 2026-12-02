// CPU 采集器（口径：PRD docs/prd/server.md §5.3「CPU 使用率」；R93）
//
// 宿主机（USE_CGROUP=false / auto 未检测到容器）：数据源 /proc/stat 首行
// （cpu 聚合行，单位 jiffies、开机以来累计），两次采样取增量：total 剔除
// guest / guest_nice（二者已分别计入 user / nice，不剔除会双算——beszel
// getAllBusy 的 Linux 分支同款处理），busy = total − idle − iowait（CPU 等
// I/O 时没有计算负载，算空闲），使用率 = busy 增量 ÷ total 增量。
// 语义：首采样报 0（只建立基线，PRD §5.3 明确要求）；计数器重置（本次 total ≤
// 上次 total，内核计数器跳变 / 热插拔）重建基线并报 0；结果截断到 0–100。
//
// 容器（USE_CGROUP=auto 检测到容器，或 true 强制）：数据源改为 cgroup 累计
// CPU 时间（v2 cpu.stat usage_usec / v1 cpuacct.usage），除以「实际间隔 ×
// 容器可见核数」得 0–100 百分比，见 cgroup.go。核数分母与 system.go 上报的
// 核数同源（runtime.NumCPU，容器内即 cpuset / 亲和性可见核数），避免核数与
// 使用率一支按容器、一支按宿主；配额小于可见核数时百分比按 0–100 截断。
// cgroup 读不到时本次报 0 并记录原因，不回退宿主 /proc（避免假数据）。
//
// 跨平台取舍：不写 //go:build linux——/proc 与 cgroup 文件都经 os.ReadFile
// 读取，Windows 上编译、go vet、单测全部可过（纯函数测试不碰真实文件），
// 运行期数据源缺失时按降级策略报 0 + 日志；agent 按决策 D8 只部署在 Linux，
// 无需平台分叉。

package main

import (
	"errors"
	"log/slog"
	"math"
	"os"
	"runtime"
	"strconv"
	"strings"
	"time"
)

// cpuTimes /proc/stat 聚合行的计数器（jiffies，开机以来累计）。
// 只存 total 口径需要的 8 项：guest / guest_nice 按口径从 total 剔除，无需解析。
type cpuTimes struct {
	user    uint64
	nice    uint64
	system  uint64
	idle    uint64
	iowait  uint64
	irq     uint64
	softirq uint64
	steal   uint64
}

// parseCPUStatLine 解析 /proc/stat 的一行；仅接受聚合行（首字段恰为 "cpu"，
// 不匹配 cpu0 等每核行）。字段顺序 user nice system idle iowait irq softirq
// steal [guest [guest_nice]]：尾部项按内核版本可能缺失，缺省 0；user..idle
// 是 2.6 以后内核的底线，不足即拒绝该行。
func parseCPUStatLine(line string) (cpuTimes, bool) {
	fields := strings.Fields(line)
	if len(fields) < 5 || fields[0] != "cpu" {
		return cpuTimes{}, false
	}
	vals := make([]uint64, 8)
	for i := 1; i <= 8 && i < len(fields); i++ {
		v, err := strconv.ParseUint(fields[i], 10, 64)
		if err != nil {
			return cpuTimes{}, false
		}
		vals[i-1] = v
	}
	return cpuTimes{
		user:    vals[0],
		nice:    vals[1],
		system:  vals[2],
		idle:    vals[3],
		iowait:  vals[4],
		irq:     vals[5],
		softirq: vals[6],
		steal:   vals[7],
	}, true
}

// total 总 CPU 时间：剔除 guest / guest_nice（PRD §5.3，beszel 同款）
func (t cpuTimes) total() uint64 {
	return t.user + t.nice + t.system + t.idle + t.iowait + t.irq + t.softirq + t.steal
}

// busy 繁忙时间 = total − idle − iowait（iowait 计空闲，PRD §5.3）
func (t cpuTimes) busy() uint64 {
	return t.total() - t.idle - t.iowait
}

// cpuUsagePercent 两次采样间的 CPU 使用率（0–100，百分比）
//
// 无有效增量时返回 0：首采样（无上次基线）或计数器重置 / 回绕（cur.total ≤
// prev.total）。busy 单独跳变（理论罕见）时增量按 0，避免负数百分比。
func cpuUsagePercent(prev, cur cpuTimes) float64 {
	prevTotal, curTotal := prev.total(), cur.total()
	if curTotal <= prevTotal {
		return 0
	}
	busyDelta := uint64(0)
	if cur.busy() > prev.busy() {
		busyDelta = cur.busy() - prev.busy()
	}
	pct := float64(busyDelta) / float64(curTotal-prevTotal) * 100
	return math.Min(100, math.Max(0, pct))
}

// readProcCPUTimes 读 /proc/stat 并取聚合行
func readProcCPUTimes() (cpuTimes, error) {
	data, err := os.ReadFile("/proc/stat")
	if err != nil {
		return cpuTimes{}, err
	}
	for _, line := range strings.Split(string(data), "\n") {
		if t, ok := parseCPUStatLine(line); ok {
			return t, nil
		}
	}
	return cpuTimes{}, errors.New("/proc/stat 中未找到 cpu 聚合行")
}

// CPUSampler CPU 使用率采样器（两次采样增量）。
// 非并发安全：采集由 Hub 的 collect 指令串行触发，单 goroutine 使用。
type CPUSampler struct {
	// readTimes 数据源注入点：默认读 /proc/stat，测试替换为 fixture 序列
	readTimes func() (cpuTimes, error)
	last      cpuTimes
	hasLast   bool

	// cgroup 口径（非 nil 时优先于 /proc）：readCgroupUsage 返回累计微秒，
	// now / cores 为可注入的时钟与分母核数（默认 time.Now / runtime.NumCPU）
	readCgroupUsage func() (uint64, error)
	now             func() time.Time
	cores           func() int
	cgLastUsage     uint64
	cgLastAt        time.Time
	cgHasLast       bool
}

// NewCPUSampler 构造采样器：首采样报 0 并建立基线（PRD §5.3）。
// USE_CGROUP 生效时改用 cgroup 累计用量；cgroup 读不到时保留采样器但每次
// 报 0 并记录原因（不回退宿主 /proc，避免把宿主数据当成容器数据）。
func NewCPUSampler() *CPUSampler {
	settings := agentMetrics()
	if settings.useCgroup {
		reader, err := newCgroupCPUReader()
		if err != nil {
			slog.Warn("cgroup CPU 统计不可读，CPU 指标本次留空", "reason", err)
			return &CPUSampler{
				readCgroupUsage: func() (uint64, error) { return 0, err },
				now:             time.Now,
				cores:           runtime.NumCPU,
			}
		}
		slog.Info("CPU 采集使用 cgroup 口径", "source", reader.desc)
		return &CPUSampler{readCgroupUsage: reader.read, now: time.Now, cores: runtime.NumCPU}
	}
	return &CPUSampler{readTimes: readProcCPUTimes}
}

// Sample 采一次样，返回距上次成功采样的使用率（0–100）
//
// 降级（各采集器统一约定，见 snapshot.go）：读取 / 解析失败返回 0 并记日志，
// 基线不动——下次成功样本按实际经过时间计算，口径不失真，单点失败不影响
// 快照其余字段。
func (s *CPUSampler) Sample() float64 {
	if s.readCgroupUsage != nil {
		return s.sampleCgroup()
	}
	cur, err := s.readTimes()
	if err != nil {
		slog.Warn("CPU 采集失败，本次报 0", "error", err)
		return 0
	}
	if !s.hasLast {
		s.hasLast = true
		s.last = cur
		return 0
	}
	usage := cpuUsagePercent(s.last, cur)
	// 先算后更新基线：计数器重置时本次报 0，同时基线换成新值，下次采样恢复正常
	s.last = cur
	return usage
}

// sampleCgroup 按 cgroup 累计用量增量计算使用率。首采样 / 计数器回退 /
// 零间隔报 0 并更新基线，与 /proc 路径同语义。
func (s *CPUSampler) sampleCgroup() float64 {
	cur, err := s.readCgroupUsage()
	if err != nil {
		slog.Warn("cgroup CPU 采集失败，本次报 0", "error", err)
		return 0
	}
	now := time.Now
	if s.now != nil {
		now = s.now
	}
	cores := runtime.NumCPU()
	if s.cores != nil {
		cores = s.cores()
	}
	if cores <= 0 {
		cores = 1
	}

	at := now()
	if !s.cgHasLast {
		s.cgHasLast = true
		s.cgLastUsage = cur
		s.cgLastAt = at
		return 0
	}
	elapsed := at.Sub(s.cgLastAt)
	usageDelta := uint64(0)
	if cur >= s.cgLastUsage {
		usageDelta = cur - s.cgLastUsage
	}
	// 先算后更新基线：计数器重置时本次报 0，基线换成新值，下次恢复正常
	s.cgLastUsage = cur
	s.cgLastAt = at
	return cgroupCPUPercent(usageDelta, elapsed, cores)
}
