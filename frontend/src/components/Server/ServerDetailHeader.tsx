import { Clock, Pause, Pencil, Play, RotateCw, Server, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { ServerStatusBadge } from '@/components/Server/ServerStatusBadge.tsx';
import {
  formatServerCapacity,
  formatServerCapacityParts,
  formatServerLastReport,
  formatServerUptime,
} from '@/lib/serverFormat.ts';
import type { ServerMetricsPointType, ServerWithStatusType } from '@/lib/types.ts';

type ServerDetailHeaderProps = {
  server: ServerWithStatusType;
  /**
   * 开机时长 / 当前负载的数据源：detail 接口不含指标快照（ServersDetailController 只回
   * server + docker），由页面拉取当前 range 的指标序列后取最新点传入；非在线态或未回传时
   * 为 null，头部不渲染这两项（PRD §5.5「在线时展示」）。
   */
  snapshot: ServerMetricsPointType | null;
  /**
   * 内存总量（指标序列最新点的 mem_total，R65 / D3）：规格属静态信息，不受在线态门控，
   * 离线时保留最后回传值；null（从未回传 / 无快照）时显示「内存 —」。
   */
  memTotal: number | null;
  /** 磁盘总量（根盘 bytes，与详情页磁盘区同源）：供标题行规格徽章展示 */
  diskTotal: number | null;
  /** 四个操作：编辑 / 重置 Token / 删除打开对应弹窗，暂停 / 恢复是直接动作（task15 接线到 store） */
  onEdit: () => void;
  onTogglePause: () => void;
  onResetToken: () => void;
  onDelete: () => void;
};

/**
 * 系统信息行：发行版 · CPU 核数 · 内存总量 · IP，原型 acc-detail-id 第一行。
 * 开机时长不放这一行（refinements §3）：长 IP / 长主机名换行时会把时长挤到独立一行，
 * 与下方负载 / 最后回传错位；统一收进第二行由 flex-wrap 按序换行。
 */
const ServerSystemLine = ({ server, memTotal }: { server: ServerWithStatusType; memTotal: number | null }) => (
  <p className="text-muted-foreground mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
    <span className="break-all">{server.os_name}</span>
    <span aria-hidden="true">·</span>
    <span>{server.cpu_cores ? `${server.cpu_cores} 核` : '—'}</span>
    <span aria-hidden="true">·</span>
    <span className="whitespace-nowrap">内存 {formatServerCapacity(memTotal)}</span>
    <span aria-hidden="true">·</span>
    <span className="font-mono break-all">{server.ip_address}</span>
  </p>
);

/**
 * 详情页头部（PRD §5.5，原型 detail-headcard / acc-detail-head）：
 * 头像 + 名称 + 分组徽章 + 四态状态徽章；两行元信息（系统信息 / 运行时长 · 负载 · 最后回传）；
 * 右侧操作区（编辑 / 暂停恢复 / 重置 Token / 删除）+ 按钮行下方备注文字（R71）。
 * <640px 操作按钮只留图标（原型 .detail-actions .acc-btn-label 的隐藏断点）；
 * <900px 信息区与操作区纵向排列，备注行占满整行。
 */
export const ServerDetailHeader = ({
  server,
  snapshot,
  memTotal,
  diskTotal,
  onEdit,
  onTogglePause,
  onResetToken,
  onDelete,
}: ServerDetailHeaderProps) => {
  const online = server.status === 'online';
  const paused = server.paused;
  const note = server.note.trim();
  const specMem = formatServerCapacityParts(memTotal);
  const specDisk = formatServerCapacityParts(diskTotal);

  return (
    <div className="bg-card flex flex-wrap items-start justify-between gap-4 rounded-xl border p-5 max-[900px]:flex-col max-[900px]:items-stretch">
      <div className="flex min-w-0 items-start gap-3.5">
        <div className="bg-secondary flex size-12 shrink-0 items-center justify-center rounded-lg">
          <Server className="size-6" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-semibold break-all">{server.name}</h1>
            {server.group ? (
              <span className="text-muted-foreground shrink-0 rounded border px-1.5 text-[11px]">{server.group}</span>
            ) : null}
            <ServerStatusBadge status={server.status} size="lg" />
            {/* 规格大徽章：核数 / 内存 / 磁盘，数字加粗突出、单位弱化 */}
            <span className="bg-secondary inline-flex shrink-0 items-center gap-2 rounded-md border px-2.5 py-0.5 whitespace-nowrap">
              <span className="inline-flex items-baseline gap-0.5">
                <b className="text-[15px] font-semibold tabular-nums">{server.cpu_cores || '—'}</b>
                <span className="text-muted-foreground text-[11px]">核</span>
              </span>
              <span className="bg-border h-3 w-px" aria-hidden="true" />
              <span className="inline-flex items-baseline gap-0.5">
                <b className="text-[15px] font-semibold tabular-nums">{specMem.value}</b>
                <span className="text-muted-foreground text-[11px]">{specMem.unit}</span>
              </span>
              <span className="bg-border h-3 w-px" aria-hidden="true" />
              <span className="inline-flex items-baseline gap-0.5">
                <b className="text-[15px] font-semibold tabular-nums">{specDisk.value}</b>
                <span className="text-muted-foreground text-[11px]">{specDisk.unit}</span>
              </span>
            </span>
          </div>

          <ServerSystemLine server={server} memTotal={memTotal} />

          {/* 第二行元信息：运行时长 · 负载 · 最后回传（refinements §3 同排对齐）。
              运行时长用 whitespace-nowrap 保持图标与文字不被拆开；整行 flex-wrap 保证
              窄屏按上述顺序换行、各项不互相挤压（长 IP 已在上一行独立成块）。 */}
          <p className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
            {online && snapshot ? (
              <>
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <Clock className="size-3.5" aria-hidden="true" />
                  运行 {formatServerUptime(snapshot.uptime)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  负载 {snapshot.load1.toFixed(2)} / {snapshot.load5.toFixed(2)} / {snapshot.load15.toFixed(2)}
                </span>
                <span aria-hidden="true">·</span>
              </>
            ) : null}
            <span>
              最后回传{' '}
              {server.last_report_at
                ? `${server.last_report_at}（${formatServerLastReport(server.last_report_at)}）`
                : '尚未回传'}
            </span>
          </p>
        </div>
      </div>

      {/* 右侧操作区 + 备注行（R71 / R81）：备注与按钮行同宽、左边缘对齐（w-0 min-w-full 不参与
          列宽计算，列宽由按钮行决定），与按钮行留出上间距，最多展示两行、超出省略、title 悬浮全文；
          不显示标签与独立编辑按钮，编辑统一走上方「编辑」弹窗。 */}
      <div className="flex min-w-0 flex-col items-end gap-2 max-[900px]:w-full">
        <div className="flex flex-nowrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={onEdit}>
            <Pencil />
            <span className="hidden sm:inline">编辑</span>
          </Button>
          <Button variant="outline" size="sm" onClick={onTogglePause}>
            {paused ? <Play /> : <Pause />}
            <span className="hidden sm:inline">{paused ? '恢复监控' : '暂停监控'}</span>
          </Button>
          <Button variant="outline" size="sm" onClick={onResetToken}>
            <RotateCw />
            <span className="hidden sm:inline">重置 Token</span>
          </Button>
          {/* 删除用描边 +  destructive 文字色（与账号库详情头部同款，不用实心红，避免头部过重） */}
          <Button
            variant="outline"
            size="sm"
            onClick={onDelete}
            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
          >
            <Trash2 />
            <span className="hidden sm:inline">删除</span>
          </Button>
        </div>
        {/* 备注最多两行，超出省略；两行高度与左侧信息块对齐，title 悬浮全文 */}
        <p
          className="text-muted-foreground mt-1 line-clamp-2 min-h-[2.25rem] w-0 min-w-full text-left text-[13px] leading-[1.5] break-all"
          title={note || undefined}
        >
          {note || '暂无备注'}
        </p>
      </div>
    </div>
  );
};
