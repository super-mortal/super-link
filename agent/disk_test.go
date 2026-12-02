package main

import "testing"

// df -P -k 输出 fixture（覆盖：根盘 / 非根真实块设备 / bind mount / tmpfs /
// udev / squashfs / proc / 零块设备 / 挂载点含空格）
const dfFixture = `Filesystem     1024-blocks      Used Available Capacity Mounted on
/dev/sda1        41251136  12345678  26884320      32% /
/dev/sdb1        41251136  12345678  26884320      32% /data
/dev/sdb1        41251136  12345678  26884320      32% /bind-of-data
tmpfs               999988         0    999988       0% /dev/shm
udev               16305712         0  16305712       0% /dev
squashfs            100000     50000     50000      50% /snap/core
proc                      0         0         0        - /proc
/dev/sdc1                0         0         0        - /mnt/empty
/dev/sdd1           100000     40000     60000      40% /mnt/my disk
`

// /proc/self/mountinfo fixture：fstype + 八进制转义挂载点
const mountinfoFixture = `25 30 0:22 / / rw,relatime - ext4 /dev/sda1 rw
26 30 0:23 / /data rw,relatime - ext4 /dev/sdb1 rw
27 30 0:23 / /bind-of-data rw,relatime - ext4 /dev/sdb1 rw
29 25 0:5 / /dev/shm rw,nosuid,nodev - tmpfs tmpfs rw
30 25 0:1 / /proc rw,nosuid,nodev - proc proc rw
31 25 0:24 / /mnt/empty rw,relatime - ext4 /dev/sdc1 rw
32 25 8:1 / /mnt/my\040disk rw,relatime shared:7 master:1 - ext4 /dev/sdd1 rw
`

// dfRootOverlayFixture 容器根盘为 overlay（overlay 根文件系统应照常上报）
const dfRootOverlayFixture = `Filesystem     1024-blocks      Used Available Capacity Mounted on
overlay           100000     40000     60000      40% /
`

const mountinfoRootOverlayFixture = `25 30 0:22 / / rw,relatime - overlay overlay rw
`

// dfRootZeroFixture 根盘 total 为 0（伪文件系统）
const dfRootZeroFixture = `Filesystem     1024-blocks      Used Available Capacity Mounted on
/dev/sda1                0         0         0        - /
`

// dfSysrootFixture immutable 系统：没有 "/" 挂载行，只有 /sysroot
const dfSysrootFixture = `Filesystem     1024-blocks      Used Available Capacity Mounted on
/dev/sda3        41251136  12345678  26884320      32% /sysroot
/dev/sdb1        41251136  12345678  26884320      32% /data
`

const mountinfoSysrootFixture = `20 30 0:21 / /sysroot rw,relatime - ext4 /dev/sda3 rw
26 30 0:23 / /data rw,relatime - ext4 /dev/sdb1 rw
`

// dfNoRootFixture 只有非根挂载点
const dfNoRootFixture = `Filesystem     1024-blocks      Used Available Capacity Mounted on
/dev/sdb1        41251136  12345678  26884320      32% /data
/dev/sdd1        41251136  12345678  26884320      32% /mnt/my disk
`

func TestParseDfOutput(t *testing.T) {
	entries := parseDfOutput(dfFixture)
	// 表头第二列非数字，被自然跳过；共 9 行数据
	if len(entries) != 9 {
		t.Fatalf("应解析出 9 行（表头被跳过），实际 %d", len(entries))
	}
	first := entries[0]
	if first.source != "/dev/sda1" || first.mount != "/" {
		t.Fatalf("首行解析错误：%+v", first)
	}
	// -k 单位：1024 块 × 1024 字节
	if first.total != 41251136*1024 || first.used != 12345678*1024 {
		t.Fatalf("块数换算错误：%+v", first)
	}
	// 挂载点含空格：第 6 列起整体作为挂载点
	last := entries[len(entries)-1]
	if last.mount != "/mnt/my disk" {
		t.Fatalf("含空格挂载点解析错误：%q", last.mount)
	}
}

func TestParseMountinfo(t *testing.T) {
	mounts := parseMountinfoContent(mountinfoFixture)
	if len(mounts) != 7 {
		t.Fatalf("应解析出 7 个挂载点，实际 %d", len(mounts))
	}
	if root := mounts["/"]; root.fsType != "ext4" {
		t.Fatalf("根挂载点解析错误：%+v", root)
	}
	// 可选字段（shared:7 master:1）不影响定位；挂载点转义应还原
	if my := mounts["/mnt/my disk"]; my.fsType != "ext4" {
		t.Fatalf("带可选字段与转义挂载点的行解析错误：%+v", my)
	}
}

func TestFilterDiskEntriesKeepsRootOnly(t *testing.T) {
	mounts := parseMountinfoContent(mountinfoFixture)
	disks := filterDiskEntries(parseDfOutput(dfFixture), mounts, "/")

	// 只剩根盘：/data、/bind-of-data（真实块设备）、/dev/shm（tmpfs）、
	// /dev（udev）、/snap/core（squashfs）、/proc、/mnt/empty（零块）、
	// /mnt/my disk 全部因非根挂载点被排除
	if len(disks) != 1 {
		t.Fatalf("应只剩 1 个根文件系统，实际 %d：%+v", len(disks), disks)
	}
	if disks[0].Mount != "/" || disks[0].Total != 41251136*1024 || disks[0].Used != 12345678*1024 {
		t.Fatalf("根分区结果错误：%+v", disks[0])
	}
}

func TestFilterDiskEntriesExcludesNonRoot(t *testing.T) {
	// 只有非根挂载点时不上报任何磁盘
	disks := filterDiskEntries(parseDfOutput(dfNoRootFixture), nil, "/")
	if len(disks) != 0 {
		t.Fatalf("非根挂载点应全部排除，实际 %+v", disks)
	}
}

func TestFilterDiskEntriesRootZeroBlocks(t *testing.T) {
	// 根盘 total=0（伪文件系统）返回空列表，不影响调用方
	disks := filterDiskEntries(parseDfOutput(dfRootZeroFixture), nil, "/")
	if len(disks) != 0 {
		t.Fatalf("零块设备根盘应返回空列表，实际 %+v", disks)
	}
}

func TestFilterDiskEntriesRootOverlay(t *testing.T) {
	// 容器根盘 overlay 不是噪声：按真实根盘上报一条 "/"（R78）
	mounts := parseMountinfoContent(mountinfoRootOverlayFixture)
	disks := filterDiskEntries(parseDfOutput(dfRootOverlayFixture), mounts, "/")
	if len(disks) != 1 {
		t.Fatalf("overlay 根盘应上报一条，实际 %+v", disks)
	}
	if disks[0].Mount != "/" || disks[0].Total != 100000*1024 || disks[0].Used != 40000*1024 {
		t.Fatalf("overlay 根盘结果错误：%+v", disks[0])
	}
}

func TestFilterDiskEntriesRootOverlayWithoutMountinfo(t *testing.T) {
	// mountinfo 缺失时按 df 源列名兜底：源名 overlay 同样不再排除
	disks := filterDiskEntries(parseDfOutput(dfRootOverlayFixture), nil, "/")
	if len(disks) != 1 || disks[0].Mount != "/" {
		t.Fatalf("源名为 overlay 的根盘应保留，实际 %+v", disks)
	}
}

func TestFilterDiskEntriesSysrootFallback(t *testing.T) {
	mounts := parseMountinfoContent(mountinfoSysrootFixture)
	// 根挂载点为 "/" 但 df 没有该行时，回退 immutable 系统的 /sysroot
	disks := filterDiskEntries(parseDfOutput(dfSysrootFixture), mounts, "/")
	if len(disks) != 1 || disks[0].Mount != "/sysroot" || disks[0].Total != 41251136*1024 {
		t.Fatalf("应回退到 /sysroot 根盘，实际 %+v", disks)
	}

	// rootMountPoint 已判定为 /sysroot 时直接命中
	disks = filterDiskEntries(parseDfOutput(dfSysrootFixture), mounts, diskRootFallback)
	if len(disks) != 1 || disks[0].Mount != "/sysroot" {
		t.Fatalf("rootMount 为 /sysroot 时应直接命中，实际 %+v", disks)
	}
}

func TestFilterDiskEntriesRootWithoutMountinfo(t *testing.T) {
	// mountinfo 读不到时根盘仍保留（源名 /dev/sda1 不在排除清单）
	disks := filterDiskEntries(parseDfOutput(dfFixture), nil, "/")
	if len(disks) != 1 || disks[0].Mount != "/" {
		t.Fatalf("无 mountinfo 时应保留根盘，实际 %+v", disks)
	}
}

func TestUnescapeMountPath(t *testing.T) {
	cases := map[string]string{
		`/mnt/my\040disk`: "/mnt/my disk",
		`/a\011b`:         "/a\tb",
		`/a\012b`:         "/a\nb",
		`/a\134b`:         `/a\b`,
		"/plain":          "/plain",
	}
	for in, want := range cases {
		if got := unescapeMountPath(in); got != want {
			t.Fatalf("unescapeMountPath(%q) 应为 %q，实际 %q", in, want, got)
		}
	}
}
