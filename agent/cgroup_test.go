package main

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestParseCgroupMode(t *testing.T) {
	cases := []struct {
		raw   string
		want  cgroupMode
		valid bool
	}{
		{"", cgroupModeAuto, true},
		{"auto", cgroupModeAuto, true},
		{"AUTO", cgroupModeAuto, true},
		{"true", cgroupModeForce, true},
		{"1", cgroupModeForce, true},
		{"yes", cgroupModeForce, true},
		{"on", cgroupModeForce, true},
		{"false", cgroupModeDisabled, true},
		{"0", cgroupModeDisabled, true},
		{"no", cgroupModeDisabled, true},
		{"off", cgroupModeDisabled, true},
		{"bogus", cgroupModeAuto, false},
	}
	for _, tc := range cases {
		got, valid := parseCgroupMode(tc.raw)
		if got != tc.want || valid != tc.valid {
			t.Fatalf("parseCgroupMode(%q) = (%v, %v)，期望 (%v, %v)", tc.raw, got, valid, tc.want, tc.valid)
		}
	}
}

func TestUseCgroupAccounting(t *testing.T) {
	cases := []struct {
		raw       string
		container bool
		want      bool
		wantNote  bool
	}{
		{"", true, true, false},       // auto + 容器 → cgroup
		{"", false, false, false},     // auto + 宿主 → /proc
		{"auto", true, true, false},   // 显式 auto 同上
		{"true", false, true, false},  // 强制 cgroup（宿主也读 cgroup）
		{"false", true, false, false}, // 强制 /proc
		{"bogus", true, true, true},   // 无法识别 → 按 auto + 警告
		{"bogus", false, false, true},
	}
	for _, tc := range cases {
		got, note := useCgroupAccounting(tc.raw, tc.container)
		if got != tc.want || (note != "") != tc.wantNote {
			t.Fatalf("useCgroupAccounting(%q, %v) = (%v, %q)，期望 use=%v note=%v",
				tc.raw, tc.container, got, note, tc.want, tc.wantNote)
		}
	}
}

func TestContainerFromSignals(t *testing.T) {
	if ok, reason := containerFromSignals(containerSignals{dockerenv: true}); !ok || reason != "/.dockerenv" {
		t.Fatalf("存在 /.dockerenv 应判定为容器，实际 %v %q", ok, reason)
	}
	if ok, reason := containerFromSignals(containerSignals{containerenv: true}); !ok || reason != "/run/.containerenv" {
		t.Fatalf("存在 /run/.containerenv 应判定为容器，实际 %v %q", ok, reason)
	}
	if ok, _ := containerFromSignals(containerSignals{envContainer: "lxc"}); !ok {
		t.Fatal("container 环境变量应判定为容器")
	}
	if ok, _ := containerFromSignals(containerSignals{selfNs: "cgroup:[1]", pid1Ns: "cgroup:[2]"}); !ok {
		t.Fatal("cgroup namespace 与 PID 1 不同应判定为容器")
	}
	if ok, _ := containerFromSignals(containerSignals{selfNs: "cgroup:[1]", pid1Ns: "cgroup:[1]"}); ok {
		t.Fatal("namespace 相同不应判定为容器")
	}
	if ok, _ := containerFromSignals(containerSignals{selfCgroup: "0::/docker/abc123"}); !ok {
		t.Fatal("/proc/self/cgroup 含 docker 路径应判定为容器")
	}
	// 宿主机 systemd 的 cgroup 路径不能被误判
	if ok, _ := containerFromSignals(containerSignals{selfCgroup: "1:name=systemd:/system.slice/sshd.service"}); ok {
		t.Fatal("宿主 systemd cgroup 路径不应判定为容器")
	}
	if ok, _ := containerFromSignals(containerSignals{}); ok {
		t.Fatal("没有任何信号时不应判定为容器")
	}
}

func TestCgroupPathLooksContainer(t *testing.T) {
	cases := map[string]bool{
		"0::/docker/0123456789abcdef":             true,
		"4:memory:/kubepods/burstable/pod123/abc": true,
		"0::/lxc.payload.web":                     true,
		"0::/system.slice/sshd.service":           false,
		"0::/user.slice/user-1000.slice/session":  false,
		"":                                        false,
	}
	for content, want := range cases {
		if got := cgroupPathLooksContainer(content); got != want {
			t.Fatalf("cgroupPathLooksContainer(%q) = %v，期望 %v", content, got, want)
		}
	}
}

func TestParseCgroupStat(t *testing.T) {
	content := `usage_usec 123456
user_usec 100000
system_usec 23456
badline
zero not-a-number

`
	values := parseCgroupStat(content)
	if values["usage_usec"] != 123456 || values["user_usec"] != 100000 {
		t.Fatalf("常规行解析错误：%+v", values)
	}
	if _, ok := values["badline"]; ok {
		t.Fatal("单列行不应进入结果")
	}
	if _, ok := values["zero"]; ok {
		t.Fatal("非数字值不应进入结果")
	}
}

func TestCgroupMountPoint(t *testing.T) {
	mountinfo := `30 25 0:26 / /sys/fs/cgroup rw,nosuid,nodev - cgroup2 cgroup2 rw,nsdelegate
40 25 0:27 / /sys/fs/cgroup/cpu,cpuacct rw,nosuid - cgroup cgroup rw,cpu,cpuacct
41 25 0:28 / /sys/fs/cgroup/memory rw,nosuid - cgroup cgroup rw,memory
`
	cases := []struct {
		fstype     string
		controller string
		want       string
	}{
		{"cgroup2", "", "/sys/fs/cgroup"},
		{"cgroup", "cpuacct", "/sys/fs/cgroup/cpu,cpuacct"},
		{"cgroup", "memory", "/sys/fs/cgroup/memory"},
		{"cgroup", "pids", ""},
	}
	for _, tc := range cases {
		if got := cgroupMountPoint(mountinfo, tc.fstype, tc.controller); got != tc.want {
			t.Fatalf("cgroupMountPoint(%q, %q) = %q，期望 %q", tc.fstype, tc.controller, got, tc.want)
		}
	}
}

func TestCgroupCPUPercent(t *testing.T) {
	// 1 核：10 秒内累计 5,000,000 微秒 → 50%
	if got := cgroupCPUPercent(5_000_000, 10*time.Second, 1); got != 50 {
		t.Fatalf("1 核 10s 用 5s 应为 50%%，实际 %v", got)
	}
	// 2 核：10 秒内累计 10,000,000 微秒 → 50%（分母为间隔 × 核数）
	if got := cgroupCPUPercent(10_000_000, 10*time.Second, 2); got != 50 {
		t.Fatalf("2 核 10s 用 10s 应为 50%%，实际 %v", got)
	}
	// 超出窗口（异常样本）截断到 100
	if got := cgroupCPUPercent(100_000_000, 10*time.Second, 1); got != 100 {
		t.Fatalf("超出窗口应截断 100%%，实际 %v", got)
	}
	// 零 / 负间隔、零核数报 0
	if got := cgroupCPUPercent(5_000_000, 0, 1); got != 0 {
		t.Fatalf("零间隔应报 0，实际 %v", got)
	}
	if got := cgroupCPUPercent(5_000_000, 10*time.Second, 0); got != 0 {
		t.Fatalf("零核数应报 0，实际 %v", got)
	}
}

func TestCPUSamplerCgroup(t *testing.T) {
	samples := []uint64{
		1_000_000,  // 首采样：建基线
		21_000_000, // +20s CPU 时间；2 核 10s 窗口 → 100%
		21_000_000, // 无增量 → 0
		1_000_000,  // 计数器回退 → 0 并重建基线
		11_000_000, // 新基线 +10s CPU 时间 → 50%
	}
	i := 0
	clock := time.Date(2026, 12, 2, 10, 0, 0, 0, time.UTC)
	s := &CPUSampler{
		readCgroupUsage: func() (uint64, error) {
			v := samples[i]
			i++
			return v, nil
		},
		now:   func() time.Time { return clock },
		cores: func() int { return 2 },
	}
	want := []float64{0, 100, 0, 0, 50}
	for n, expect := range want {
		if n > 0 {
			clock = clock.Add(10 * time.Second)
		}
		if got := s.Sample(); got != expect {
			t.Fatalf("第 %d 次 cgroup 采样应为 %v，实际 %v", n+1, expect, got)
		}
	}
}

func TestCgroupCPUReaderUnavailable(t *testing.T) {
	// 不依赖真实 /proc 与 /sys：直接验证探测失败时返回原因
	reader, err := newCgroupCPUReader()
	if err == nil {
		if reader.read == nil {
			t.Fatal("成功返回时 read 不应为 nil")
		}
		return
	}
	if err.Error() == "" {
		t.Fatal("失败时应返回可读原因")
	}
}

func TestNormalizeMemoryLimit(t *testing.T) {
	if got := normalizeMemoryLimit(0, false, 1<<30); got != 1<<30 {
		t.Fatalf("limit=0 应回退宿主总量，实际 %d", got)
	}
	if got := normalizeMemoryLimit(0, true, 1<<30); got != 1<<30 {
		t.Fatalf("无限制应回退宿主总量，实际 %d", got)
	}
	if got := normalizeMemoryLimit(2<<30, false, 1<<30); got != 1<<30 {
		t.Fatalf("超过宿主总量应按宿主总量截断，实际 %d", got)
	}
	if got := normalizeMemoryLimit(512<<20, false, 1<<30); got != 512<<20 {
		t.Fatalf("正常上限应原样返回，实际 %d", got)
	}
}

func TestReadLimitFile(t *testing.T) {
	dir := t.TempDir()
	maxPath := filepath.Join(dir, "max")
	if err := os.WriteFile(maxPath, []byte("max\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, unlimited, err := readLimitFile(maxPath); err != nil || !unlimited {
		t.Fatalf("max 应识别为无限制，实际 unlimited=%v err=%v", unlimited, err)
	}
	valuePath := filepath.Join(dir, "value")
	if err := os.WriteFile(valuePath, []byte("1048576\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if value, unlimited, err := readLimitFile(valuePath); err != nil || unlimited || value != 1048576 {
		t.Fatalf("数值上限解析错误：value=%d unlimited=%v err=%v", value, unlimited, err)
	}
}

func TestReadCgroupV2Memory(t *testing.T) {
	dir := t.TempDir()
	writeFile := func(name, content string) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	writeFile("memory.current", "104857600") // 100MiB
	writeFile("memory.max", "536870912")     // 512MiB
	writeFile("memory.stat", "file 31457280\nshmem 10485760\nother 1\n")
	writeFile("memory.swap.current", "5242880") // 5MiB
	writeFile("memory.swap.max", "104857600")   // 100MiB

	stats, err := readCgroupV2Memory(dir, 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	if stats.Total != 512<<20 || stats.Used != 80<<20 || stats.Cached != 20<<20 {
		t.Fatalf("v2 内存口径错误：%+v", stats)
	}
	if stats.SwapTotal != 100<<20 || stats.SwapUsed != 5<<20 {
		t.Fatalf("v2 Swap 口径错误：%+v", stats)
	}
}

func TestReadCgroupV2MemoryUnlimited(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "memory.current"), []byte("104857600"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "memory.max"), []byte("max"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "memory.stat"), []byte("file 10485760\nshmem 0\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "memory.swap.current"), []byte("1048576"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "memory.swap.max"), []byte("max"), 0o644); err != nil {
		t.Fatal(err)
	}

	stats, err := readCgroupV2Memory(dir, 1<<30, 2<<30)
	if err != nil {
		t.Fatal(err)
	}
	if stats.Total != 1<<30 || stats.SwapTotal != 2<<30 || stats.SwapUsed != 1<<20 {
		t.Fatalf("无限制上限应回退宿主总量：%+v", stats)
	}
}

func TestReadCgroupV1Memory(t *testing.T) {
	dir := t.TempDir()
	writeFile := func(name, content string) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	writeFile("memory.usage_in_bytes", "104857600") // 100MiB
	writeFile("memory.limit_in_bytes", "536870912") // 512MiB
	writeFile("memory.stat", "total_cache 31457280\ntotal_shmem 10485760\n")
	writeFile("memory.memsw.usage_in_bytes", "110100480") // 105MiB
	writeFile("memory.memsw.limit_in_bytes", "641728512") // 612MiB

	stats, err := readCgroupV1Memory(dir, 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	if stats.Total != 512<<20 || stats.Used != 80<<20 || stats.Cached != 20<<20 {
		t.Fatalf("v1 内存口径错误：%+v", stats)
	}
	if stats.SwapTotal != 100<<20 || stats.SwapUsed != 5<<20 {
		t.Fatalf("v1 Swap 口径错误：%+v", stats)
	}
}

func TestIsV1Unlimited(t *testing.T) {
	if !isV1Unlimited(0) || !isV1Unlimited(v1UnlimitedThreshold) || !isV1Unlimited(v1Unlimited32Bit) {
		t.Fatal("v1 无限制哨兵值应被识别")
	}
	if isV1Unlimited(512 << 20) {
		t.Fatal("正常上限不应被识别为无限制")
	}
}
