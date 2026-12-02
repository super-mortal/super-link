import { SidebarProvider } from '@/components/ui/sidebar.tsx';
import React, { useContext } from 'react';
import { observer } from 'mobx-react-lite';
import { StoreContext } from '@/store/storeContext.ts';
import { AppSidebar } from '@/components/Sidebar/AppSidebar.tsx';
import { SettingsDialog } from '../components/Settings/SettingsDialog.tsx';
import { EditItemDialog } from '@/components/EditItem/EditItemDialog.tsx';
import { ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { useDefaultLayout, usePanelCallbackRef, type Layout } from 'react-resizable-panels';
import { useIsMobile } from '@/hooks/use-mobile.ts';
import { SidebarPanelContext } from '@/contexts/SidebarPanelContext.ts';
import { useLocation, useNavigate, Outlet } from 'react-router-dom';
import { readActiveModule } from '@/lib/utils.ts';
import { LIST_URL_PARAMS_RESET, useUrlState } from '@/hooks/useUrlState.ts';

/**
 * 首帧恢复上次停留的板块（refinements-v0.1.3 R16）。
 * Dashboard 已提升为路由 layout（R20）：带侧栏的页面共用同一个 Dashboard 实例，
 * 跨路由不再重挂载；模块级标记 `restoredOnce` 保证「每次页面加载只恢复一次」，
 * 也顺带抵挡 StrictMode 的 effect 双执行。
 */
let restoredOnce = false;

/**
 * 带侧栏页面的统一布局（侧边栏 + 可拖拽主内容区）。
 * 作为路由 layout 使用时由 `<Outlet />` 承载子路由；也支持显式传入 `children`
 * （便于局部复用），两者缺一不可时优先 children。
 */
export const Dashboard = observer(({ children }: { children?: React.ReactNode }) => {
  const store = useContext(StoreContext);
  const navigate = useNavigate();
  const location = useLocation();
  const { searchParams, setUrlState } = useUrlState();

  React.useEffect(() => {
    // 只恢复一次，避免路由切换 / StrictMode 双执行时重复跳转
    if (restoredOnce) {
      return;
    }
    restoredOnce = true;

    // 只从列表页（/）恢复：详情页与全屏页是用户打开的深链接，刷新时不能被强制跳走
    if (location.pathname !== '/') {
      return;
    }

    const active = readActiveModule();
    if (active === null) {
      // 无记录 / 非法值：保持默认书签（现有默认行为）
      return;
    }

    // 独立路由直接跳转，切换路径后 URL 里的列表参数自然丢弃
    if (active === 'accounts' || active === 'servers') {
      navigate(`/${active}`, { replace: true });
      return;
    }

    // 恢复前先清掉旧模块的列表参数（与 R11 同口径），避免刷新时把 page / search / sort 带进恢复后的板块
    if (['page', 'search', 'sort', 'order', 'tag'].some((key) => searchParams.has(key))) {
      setUrlState(LIST_URL_PARAMS_RESET, { replace: true });
    }
    store.setModule(active);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isMobile = useIsMobile();
  const { defaultLayout, onLayoutChanged } = useDefaultLayout({
    id: 'dashboard-layout',
  });
  const [panelRef, setPanelRef] = usePanelCallbackRef();

  // O-3 桌面端侧栏折叠/展开动效：react-resizable-panels 以内联 flex-grow 表达面板宽度，
  // 过渡窗口只在「折叠状态发生变化」时开启，具体过渡规则见 index.css 的 data-sidebar-animating。
  // 窗口缩放同样会重算各面板 flex-grow，但不改变折叠状态，不进窗口，避免布局跟随出现拖影
  const [sidebarAnimating, setSidebarAnimating] = React.useState(false);
  const sidebarAnimTimer = React.useRef(0);
  const wasSidebarCollapsed = React.useRef(false);

  // 卸载时清掉未触发的定时器，避免对已卸载组件 setState
  React.useEffect(() => () => window.clearTimeout(sidebarAnimTimer.current), []);

  const handleLayoutChanged = (layout: Layout) => {
    onLayoutChanged(layout);

    // panelRef 在面板挂载后才可用；isCollapsed() 读取的是库的实时布局状态
    const collapsed = panelRef?.isCollapsed() ?? false;
    if (collapsed !== wasSidebarCollapsed.current) {
      wasSidebarCollapsed.current = collapsed;
      // 每次切换重启 250ms 窗口（略长于 200ms 过渡）：连续快速点击时窗口不会提前关闭，
      // 最后一次过渡结束后才移除过渡属性，避免动画中途被切断导致跳变
      window.clearTimeout(sidebarAnimTimer.current);
      sidebarAnimTimer.current = window.setTimeout(() => setSidebarAnimating(false), 250);
      setSidebarAnimating(true);
    }
  };

  const contextValue = React.useMemo(() => ({ panelRef }), [panelRef]);

  return (
    <>
      <SidebarPanelContext.Provider value={contextValue}>
        <SidebarProvider
          style={
            {
              '--sidebar-width': '100%',
            } as React.CSSProperties
          }
        >
          <ResizablePanelGroup
            orientation="horizontal"
            className="fixed inset-0"
            defaultLayout={defaultLayout}
            onLayoutChanged={handleLayoutChanged}
            data-sidebar-animating={sidebarAnimating}
          >
            {isMobile ? (
              <AppSidebar />
            ) : (
              <ResizablePanel
                minSize="280px"
                maxSize="40%"
                defaultSize="340px"
                collapsible={true}
                groupResizeBehavior="preserve-pixel-size"
                panelRef={setPanelRef}
              >
                <AppSidebar />
              </ResizablePanel>
            )}
            <ResizablePanel>
              {/* 内容区高度固定为面板高度，滚动由各页面自己的滚动容器负责（R75）：
                  这里显式隐藏溢出，避免子页面用 min-h-screen 撑出外层整页滚动 */}
              <main className="no-scrollbar @container/main h-full overflow-hidden">{children ?? <Outlet />}</main>
            </ResizablePanel>
          </ResizablePanelGroup>
        </SidebarProvider>
        {store.isItemModalOpen && <EditItemDialog />}
        {store.isSettingsModalOpen && <SettingsDialog />}
      </SidebarPanelContext.Provider>
    </>
  );
});
