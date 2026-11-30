import { Skeleton } from '@/components/ui/skeleton.tsx';

/**
 * 主内容区加载骨架（refinements-v0.1.3 R20）。
 *
 * R20 起侧栏由 Dashboard 路由 layout 统一提供且跨路由常驻，页面内的加载态**只占主内容区**，
 * 不能再渲染带侧栏的整页骨架（否则会叠出两条侧栏、并造成整页闪一下）。
 * 骨架高度与列表页内容对齐（56px 工具栏 + 若干行），避免骨架与内容切换时跳变。
 */
export default function Loading() {
  return (
    <div className="flex h-full flex-col">
      {/* 工具栏占位：与列表页 header 同高 */}
      <div className="bg-background flex h-14 w-full items-center gap-2 border-b px-4">
        <Skeleton className="h-8 w-8" />
        <Skeleton className="h-8 w-24" />
        <Skeleton className="h-8 flex-1" />
        <Skeleton className="h-8 w-20" />
      </div>

      <div className="flex flex-1 flex-col gap-2 p-4">
        {Array.from({ length: 8 }).map((_, index) => (
          <div key={index} className="flex items-center gap-3">
            <Skeleton className="h-4 w-4 shrink-0" />
            <div className="flex flex-1 flex-col gap-1">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-3 w-3/4 opacity-70" />
            </div>
            <Skeleton className="h-5 w-16 shrink-0 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}
