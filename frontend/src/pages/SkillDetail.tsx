import { type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  File as FileIcon,
  FileQuestion,
  FileText,
  Folder,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  RotateCw,
  Trash2,
  X,
} from 'lucide-react';
import { StoreContext } from '@/store/storeContext.ts';
import { Dashboard } from '@/layouts/Dashboard.tsx';
import { Button } from '@/components/ui/button.tsx';
import { Badge } from '@/components/ui/badge.tsx';
import { Skeleton } from '@/components/ui/skeleton.tsx';
import { Spinner } from '@/components/ui/spinner.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover.tsx';
import { Separator } from '@/components/ui/separator.tsx';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip.tsx';
import { DeleteDialog } from '@/components/Table/Controls/DeleteDialog.tsx';
import { SourceBadge, UpdateBadge } from '@/components/Table/Fields/SourceBadge.tsx';
import { normalizedSourceURL } from '@/components/Table/Fields/moduleItem.ts';
import { TagPath } from '@/components/EditItem/TagPath.tsx';
import { SidebarToggler } from '@/components/Sidebar/SidebarToggler.tsx';
import { SkillMarkdown } from '@/components/Skill/SkillMarkdown.tsx';
import { SkillToc } from '@/components/Skill/SkillToc.tsx';
import { copyText } from '@/lib/copyText.ts';
import { parseFrontmatter, parseSkillHeadings } from '@/lib/skillMarkdown.ts';
import { cn, getColorClass, normalizeQuery } from '@/lib/utils.ts';
import type { SkillDetailType } from '@/lib/types.ts';

/** 本机最近一次检查时间按 Skill 记录，仅存 sessionStorage（刷新页面仍可见，关浏览器即清） */
const LAST_CHECK_STORAGE_PREFIX = 'sl-skill-last-check-';

/** 最近一次检查结果（R14）：latest = 已是最新，available = 有新版本；同样只存 sessionStorage */
const CHECK_STATE_STORAGE_PREFIX = 'sl-skill-check-state-';

type CheckStateType = 'latest' | 'available';

/** 新建标签后随机换色只用后端支持的色板 key（与 utils.colorMap 一致） */
const RANDOM_TAG_COLORS = ['gray', 'green', 'red', 'yellow', 'aqua', 'black'] as const;

type PendingActionType = 'check' | 'update' | 'export' | 'delete' | null;

/** SKILL.md 展示模式：以 Markdown 渲染或直接看原文 */
type MarkdownViewType = 'rendered' | 'raw';

/** scroll spy 阈值：标题越过滚动容器顶部 120px 视为「当前章节」（与原型一致） */
const SCROLL_SPY_OFFSET = 120;

const pad = (value: number) => String(value).padStart(2, '0');

const formatNow = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
};

const readLastCheck = (skillID: number): string | null => {
  try {
    return window.sessionStorage.getItem(`${LAST_CHECK_STORAGE_PREFIX}${skillID}`);
  } catch {
    return null;
  }
};

const writeLastCheck = (skillID: number, value: string): void => {
  try {
    window.sessionStorage.setItem(`${LAST_CHECK_STORAGE_PREFIX}${skillID}`, value);
  } catch {
    // 隐私模式下 sessionStorage 可能不可写，最近检查时间降级为不展示
  }
};

const readCheckState = (skillID: number): CheckStateType | null => {
  try {
    const value = window.sessionStorage.getItem(`${CHECK_STATE_STORAGE_PREFIX}${skillID}`);
    return value === 'latest' || value === 'available' ? value : null;
  } catch {
    return null;
  }
};

const writeCheckState = (skillID: number, value: CheckStateType): void => {
  try {
    window.sessionStorage.setItem(`${CHECK_STATE_STORAGE_PREFIX}${skillID}`, value);
  } catch {
    // 与最近检查时间同口径：存储不可用时降级为当前页面内有效
  }
};

/** 右栏基本信息的一行：标签左，值右（值可省略号截断或换行） */
const InfoRow = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex justify-between gap-3">
    <span className="text-muted-foreground shrink-0">{label}</span>
    <span className="min-w-0 text-right">{children}</span>
  </div>
);

const NO_UPSTREAM_HINT = '上传来源无上游更新';
const LATEST_HINT = '已是最新版本，无需更新';

/**
 * 被前置禁用的按钮（上传来源 / 已是最新）不产生 pointer 事件，
 * 包一层 span 才能触发悬浮提示；hint 为 null 时原样渲染。
 */
const DisabledHint = ({ hint, children }: { hint: string | null; children: ReactNode }) => {
  if (hint === null) {
    return <>{children}</>;
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={0} className="inline-flex cursor-not-allowed" title={hint}>
          {children}
        </span>
      </TooltipTrigger>
      <TooltipContent>{hint}</TooltipContent>
    </Tooltip>
  );
};

/** 添加标签弹窗：输入框回车即建/复用，下方列出全部现有标签可点选 */
const AddTagPopover = observer(
  ({
    selectedTagIDs,
    onChange,
    disabled,
  }: {
    selectedTagIDs: number[];
    onChange: (nextTagIDs: number[]) => void | Promise<void>;
    disabled: boolean;
  }) => {
    const store = useContext(StoreContext);
    const [isOpen, setIsOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [isCreating, setIsCreating] = useState(false);

    const toggleTag = (tagID: number) => {
      const next = selectedTagIDs.includes(tagID)
        ? selectedTagIDs.filter((id) => id !== tagID)
        : [...selectedTagIDs, tagID];

      void onChange(next);
    };

    const submitQuery = async () => {
      const normalized = normalizeQuery(query);
      if (normalized === '' || isCreating) {
        return;
      }

      // 同名标签（含层级路径）直接复用，不重复创建
      const existing = store.tagsArray.find((tag) => tag.fullPath.toLowerCase() === normalized.toLowerCase());
      if (existing) {
        if (!selectedTagIDs.includes(existing.id)) {
          await onChange([...selectedTagIDs, existing.id]);
        }
        setQuery('');
        return;
      }

      setIsCreating(true);
      try {
        const createdID = await store.createTag(normalized);
        if (createdID === null) {
          return;
        }
        // 新建标签默认是灰色，随机换一个色板让标签树保持区分度（复用现有改色动作）
        const color = RANDOM_TAG_COLORS[Math.floor(Math.random() * RANDOM_TAG_COLORS.length)];
        await store.onChangeTagColor(createdID, color);
        await onChange([...selectedTagIDs, createdID]);
        setQuery('');
      } finally {
        setIsCreating(false);
      }
    };

    return (
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            className="text-muted-foreground hover:bg-accent hover:text-foreground inline-flex items-center gap-1 rounded-md border border-dashed px-2 py-1 text-xs disabled:pointer-events-none disabled:opacity-50"
          >
            <Plus className="size-3" />
            添加标签
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-60 p-2">
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void submitQuery();
              }
            }}
            placeholder="输入标签名，回车添加"
            className="h-8 text-xs"
            disabled={isCreating}
            autoComplete="off"
          />
          <Separator className="my-2" />
          <div className="no-scrollbar flex max-h-56 flex-col gap-0.5 overflow-y-auto">
            {store.tagsArray.length === 0 ? (
              <p className="text-muted-foreground px-2 py-1.5 text-xs">暂无标签</p>
            ) : (
              store.tagsArray.map((tag) => {
                const isSelected = selectedTagIDs.includes(tag.id);

                return (
                  <button
                    key={tag.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => toggleTag(tag.id)}
                    className="hover:bg-accent flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs transition-colors"
                  >
                    <TagPath tag={{ label: tag.fullPath, color: tag.color }} />
                    {isSelected && <Check className="text-primary ml-auto size-3.5 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </PopoverContent>
      </Popover>
    );
  }
);

const DetailSkeleton = () => (
  <Dashboard>
    <div className="no-scrollbar h-full overflow-y-auto p-5">
      <Skeleton className="mb-4 h-4 w-32" />
      <div className="rounded-lg border p-5">
        <Skeleton className="h-5 w-52" />
        <Skeleton className="mt-3 h-3.5 w-full max-w-xl" />
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Skeleton className="h-[520px] lg:col-span-2" />
        <div className="flex flex-col gap-4">
          <Skeleton className="h-40" />
          <Skeleton className="h-32" />
          <Skeleton className="h-48" />
        </div>
      </div>
    </div>
  </Dashboard>
);

export const SkillDetail = observer(() => {
  const store = useContext(StoreContext);
  const params = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const skillID = Number(params.skillID);

  const [detail, setDetail] = useState<SkillDetailType | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [pendingAction, setPendingAction] = useState<PendingActionType>(null);
  const [lastCheckAt, setLastCheckAt] = useState<string | null>(null);
  /** 最近一次检查结果：latest 时「更新到最新」禁用（R14） */
  const [checkState, setCheckState] = useState<CheckStateType | null>(null);
  const [markdownView, setMarkdownView] = useState<MarkdownViewType>('rendered');
  const [isDescriptionExpanded, setIsDescriptionExpanded] = useState(false);
  const [hasDescriptionOverflow, setHasDescriptionOverflow] = useState(false);
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [activeHeadingId, setActiveHeadingId] = useState<string | null>(null);
  const descriptionRef = useRef<HTMLParagraphElement | null>(null);
  // 页面（SKILL.md 所在）滚动容器：目录 sticky / scroll spy 都相对它计算
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const loadDetail = useCallback(
    async (silent = false) => {
      if (!silent) {
        setIsLoading(true);
      }

      const result = await store.fetchSkillDetail(skillID);

      if (result !== null) {
        setDetail(result);
      } else if (!silent) {
        setDetail(null);
      }

      if (!silent) {
        setIsLoading(false);
      }
    },
    [store, skillID]
  );

  useEffect(() => {
    if (store.module !== 'skills') {
      store.setModule('skills');
    }
  }, [store, store.module]);

  useEffect(() => {
    void store.fetchTags();
    setLastCheckAt(readLastCheck(skillID));
    setCheckState(readCheckState(skillID));
  }, [store, skillID]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  // 切换 Skill 时复位描述展开态 / 专注阅读，避免上一页状态带到下一页
  useEffect(() => {
    setIsDescriptionExpanded(false);
    setIsFocusMode(false);
    setActiveHeadingId(null);
  }, [skillID]);

  // 描述默认 2 行截断（R13）：只有真正溢出时才显示「展开 / 收起」，短描述不占额外高度。
  // 展开态下元素不再截断、无法比较高度，此时保留上一次结论，保证「收起」入口还在。
  useEffect(() => {
    if (isLoading || isDescriptionExpanded || detail === null) {
      return;
    }

    const element = descriptionRef.current;

    if (element === null) {
      return;
    }

    const measure = () => setHasDescriptionOverflow(element.scrollHeight > element.clientHeight + 1);

    measure();
    // 侧栏拖拽 / 窗口缩放会改变换行位置，宽度变化后需要重新判断是否还需要「展开」
    const observer = new ResizeObserver(measure);
    observer.observe(element);

    return () => observer.disconnect();
  }, [isLoading, isDescriptionExpanded, detail]);

  // 目录数据来自正文（frontmatter 已剥离），与 SkillMarkdown 渲染的锚点 id 同源（R13）
  const markdownBody = useMemo(() => parseFrontmatter(detail?.content ?? '').body, [detail]);
  const tocItems = useMemo(() => parseSkillHeadings(markdownBody), [markdownBody]);
  const showToc = markdownView === 'rendered' && tocItems.length >= 2;

  // scroll spy：监听页面滚动容器，按标题相对容器顶部的位置高亮当前章节（R13）。
  // 用 rAF 节流，避免每个 scroll 事件都强制同步布局；滚动到底部强制高亮最后一节。
  useEffect(() => {
    const container = scrollContainerRef.current;

    if (container === null || !showToc) {
      return;
    }

    let frame = 0;

    const syncActive = () => {
      frame = 0;
      const containerTop = container.getBoundingClientRect().top;
      let currentId: string | null = null;

      for (const item of tocItems) {
        const heading = container.querySelector<HTMLElement>(`[data-skill-heading="${item.id}"]`);
        if (heading === null) {
          continue;
        }
        if (heading.getBoundingClientRect().top - containerTop <= SCROLL_SPY_OFFSET) {
          currentId = item.id;
        } else {
          break;
        }
      }

      // 末尾内容不满一屏时最后一个标题到不了阈值线，到底部直接高亮最后一节
      if (container.scrollTop + container.clientHeight >= container.scrollHeight - 8) {
        currentId = tocItems[tocItems.length - 1]?.id ?? currentId;
      }

      setActiveHeadingId(currentId);
    };

    const onScroll = () => {
      if (frame === 0) {
        frame = window.requestAnimationFrame(syncActive);
      }
    };

    container.addEventListener('scroll', onScroll, { passive: true });
    // 切换渲染 / 原文 / 专注模式后布局变化，先同步一次当前章节
    syncActive();

    return () => {
      container.removeEventListener('scroll', onScroll);
      if (frame !== 0) {
        window.cancelAnimationFrame(frame);
      }
    };
  }, [showToc, tocItems, isFocusMode]);

  // 直接进入详情（非列表跳转）时没有历史记录，退回列表页
  const goBack = () => {
    if (location.key === 'default') {
      navigate('/');
      return;
    }
    navigate(-1);
  };

  const goToList = () => navigate('/');

  const listSkill = store.skills.find((item) => item.id === skillID);
  const isBusy = pendingAction !== null;
  // 最近一次检查结果：本页检查优先，其次沿用列表卡片检查写入的 hasUpdate 标记（R14）。
  // hasUpdate 只有「检查过」才会是布尔值，后端列表不返回该字段，undefined 表示从未检查。
  const isLatest = checkState === 'latest' || (checkState === null && listSkill?.hasUpdate === false);

  const checkUpdates = async () => {
    if (isBusy) {
      return;
    }

    setPendingAction('check');
    try {
      // 只检查当前的这一个 Skill，避免顺带刷新其它行的 hasUpdate
      const updates = await store.checkSkillUpdates([skillID]);
      if (updates === null) {
        return;
      }

      const nextState: CheckStateType = updates.some((update) => update.id === skillID) ? 'available' : 'latest';
      setCheckState(nextState);
      writeCheckState(skillID, nextState);

      const stamp = formatNow();
      writeLastCheck(skillID, stamp);
      setLastCheckAt(stamp);

      toast(nextState === 'latest' ? '该 Skill 已是最新版本' : '该 Skill 有新版本可用', {
        position: 'top-center',
      });
    } finally {
      setPendingAction(null);
    }
  };

  const updateToLatest = async () => {
    // 兜底：按钮已禁用，但程序触发时仍然拦掉，保证「已是最新」不产生网络请求（R14）
    if (isLatest) {
      toast.info(LATEST_HINT, { position: 'top-center' });
      return;
    }

    if (isBusy) {
      return;
    }

    setPendingAction('update');
    try {
      const result = await store.updateSkill(skillID);
      // 失败提示已由 store 按结构化结果统一给出（网络归类 / 后端原文），这里不重复弹 toast
      if (!result.ok) {
        return;
      }

      const stamp = formatNow();
      setCheckState('latest');
      writeCheckState(skillID, 'latest');
      writeLastCheck(skillID, stamp);
      setLastCheckAt(stamp);

      if (result.updated) {
        // 列表已由 store.updateSkill 内部刷新（hasUpdate 随之后消失），这里只重载详情的内容与指纹
        await loadDetail(true);
      }
    } finally {
      setPendingAction(null);
    }
  };

  const exportSkill = async () => {
    setPendingAction('export');
    try {
      await store.exportSkill(skillID);
    } finally {
      setPendingAction(null);
    }
  };

  const handleDelete = async () => {
    setPendingAction('delete');
    try {
      const deleted = await store.deleteSkills([skillID]);
      if (deleted) {
        goToList();
      }
    } finally {
      setPendingAction(null);
    }
  };

  const applyTags = async (nextTagIDs: number[]) => {
    if (!detail) {
      return;
    }

    const updated = await store.updateSkillTags([detail.skill.id], nextTagIDs);
    if (!updated) {
      return;
    }

    setDetail({ ...detail, skill: { ...detail.skill, tags: nextTagIDs } });
  };

  if (isLoading) {
    return <DetailSkeleton />;
  }

  if (!detail) {
    return (
      <Dashboard>
        <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
          <FileQuestion className="text-muted-foreground size-10" />
          <h1 className="text-lg font-semibold">Skill 不存在</h1>
          <p className="text-muted-foreground text-sm">该 Skill 可能已被删除，或链接有误。</p>
          <Button variant="outline" onClick={goToList} className="mt-2">
            <ArrowLeft />
            返回 Skill 列表
          </Button>
        </div>
      </Dashboard>
    );
  }

  const { skill, content, files } = detail;
  const tagIDs = skill.tags ?? [];
  const hasUpdate = Boolean(listSkill?.hasUpdate ?? skill.hasUpdate);
  const isUpload = skill.source_type !== 'github';
  // 上传来源 / 已是最新两种前置禁用提示：检查按钮只有前者，更新按钮两者都要（R14）
  const checkHint = isUpload ? NO_UPSTREAM_HINT : null;
  const updateHint = isUpload ? NO_UPSTREAM_HINT : isLatest ? LATEST_HINT : null;

  // 复制完整 SKILL.md（含 frontmatter），toast 只说「已复制」，不把正文带进通知
  const copyMarkdown = async () => {
    await copyText(content);
  };

  // 目录点击只在页面滚动容器内滚动到对应标题，不改路由；同步高亮避免等待 scroll 事件
  const scrollToHeading = (id: string) => {
    const container = scrollContainerRef.current;
    const heading = container?.querySelector<HTMLElement>(`[data-skill-heading="${id}"]`);

    if (container === null || container === undefined || heading === null || heading === undefined) {
      return;
    }

    const offset =
      heading.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop - 8;
    container.scrollTo({ top: offset, behavior: 'smooth' });
    setActiveHeadingId(id);
  };

  return (
    <Dashboard>
      <div ref={scrollContainerRef} className="no-scrollbar h-full overflow-y-auto">
        <div className="mx-auto w-full max-w-[1600px] p-5">
          <div className="mb-4 flex items-center gap-2">
            <SidebarToggler />
            <button
              type="button"
              onClick={goBack}
              className="text-muted-foreground hover:text-foreground flex items-center gap-1.5 text-[13px] transition-colors"
            >
              <ArrowLeft className="size-3.5" />
              返回 Skill 列表
            </button>
          </div>

          <div className="bg-card rounded-lg border p-5">
            {/* 左侧弹性、右侧固定：长描述只在左列内部截断，不再把操作区顶到下一行；<900px 才整体换行（R13） */}
            <div className="flex flex-col gap-4 min-[900px]:flex-row min-[900px]:items-start min-[900px]:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg font-semibold break-all">{skill.name}</h1>
                  <SourceBadge sourceType={skill.source_type} />
                  {hasUpdate && <UpdateBadge />}
                </div>
                <p
                  ref={descriptionRef}
                  className={cn(
                    'text-muted-foreground mt-2 max-w-2xl text-[13px] leading-relaxed break-words',
                    !isDescriptionExpanded && 'line-clamp-2'
                  )}
                >
                  {skill.description || '暂无描述'}
                </p>
                {hasDescriptionOverflow && (
                  <button
                    type="button"
                    onClick={() => setIsDescriptionExpanded((previous) => !previous)}
                    className="text-primary mt-1 text-[12px] hover:underline"
                  >
                    {isDescriptionExpanded ? '收起' : '展开'}
                  </button>
                )}
              </div>

              <div className="flex flex-none flex-wrap items-center gap-2">
                <DisabledHint hint={checkHint}>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={checkUpdates}
                    disabled={isBusy || isUpload}
                    title={isUpload ? NO_UPSTREAM_HINT : undefined}
                  >
                    {pendingAction === 'check' ? <Spinner /> : <RefreshCw />}
                    检查更新
                  </Button>
                </DisabledHint>
                <DisabledHint hint={updateHint}>
                  <Button
                    size="sm"
                    onClick={updateToLatest}
                    disabled={isBusy || isUpload || isLatest}
                    title={updateHint ?? undefined}
                  >
                    {pendingAction === 'update' ? <Spinner /> : <RotateCw />}
                    更新到最新
                  </Button>
                </DisabledHint>
                <Button variant="outline" size="sm" onClick={exportSkill} disabled={isBusy}>
                  {pendingAction === 'export' ? <Spinner /> : <Download />}
                  导出
                </Button>
                <DeleteDialog onConfirm={handleDelete} itemsCount={1} noun="Skill">
                  <Button variant="destructive" size="sm" disabled={isBusy}>
                    {pendingAction === 'delete' ? <Spinner /> : <Trash2 />}
                    删除
                  </Button>
                </DeleteDialog>
              </div>
            </div>
          </div>

          <div className={cn('mt-4 grid grid-cols-1 gap-4', !isFocusMode && 'lg:grid-cols-3')}>
            <div className={cn('bg-card rounded-lg border p-5', !isFocusMode && 'lg:col-span-2')}>
              <div className="mb-3 flex flex-wrap items-center gap-2 border-b pb-3">
                <FileText className="text-muted-foreground size-4" />
                <span className="text-[13px] font-medium">SKILL.md</span>
                <span className="bg-muted text-muted-foreground rounded px-1.5 py-0.5 text-[11px]">只读预览</span>
                <div className="ml-auto flex items-center gap-1.5">
                  <ToggleGroup
                    variant="outline"
                    size="sm"
                    type="single"
                    value={markdownView}
                    onValueChange={(value: MarkdownViewType) => {
                      // Radix 单选组再次点击已选项会回调空串：展示模式没有「取消」语义，忽略
                      if (value) {
                        setMarkdownView(value);
                      }
                    }}
                  >
                    <ToggleGroupItem value="rendered" className="px-2 text-[12px]">
                      渲染
                    </ToggleGroupItem>
                    <ToggleGroupItem value="raw" className="px-2 text-[12px]">
                      原文
                    </ToggleGroupItem>
                  </ToggleGroup>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => setIsFocusMode((previous) => !previous)}
                    className={cn(isFocusMode && 'bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary')}
                    title={isFocusMode ? '退出专注阅读' : '专注阅读（隐藏右侧信息栏）'}
                    aria-label={isFocusMode ? '退出专注阅读' : '专注阅读'}
                    aria-pressed={isFocusMode}
                  >
                    {isFocusMode ? <Minimize2 /> : <Maximize2 />}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={copyMarkdown}
                    title="复制 SKILL.md"
                    aria-label="复制 SKILL.md"
                  >
                    <Copy />
                  </Button>
                </div>
              </div>
              {isFocusMode && showToc && (
                // 专注阅读隐藏了右侧信息栏，目录回到正文顶部，默认收起（R13）
                <details className="bg-muted/30 mb-3 rounded-md border">
                  <summary className="text-muted-foreground cursor-pointer px-3 py-2 text-[12px] select-none">
                    目录
                  </summary>
                  <div className="border-t px-1 py-1">
                    <SkillToc
                      items={tocItems}
                      activeId={activeHeadingId}
                      onSelect={scrollToHeading}
                      className="max-h-64"
                    />
                  </div>
                </details>
              )}
              {content.trim() === '' ? (
                <p className="text-muted-foreground text-[13px]">暂无 SKILL.md 内容</p>
              ) : markdownView === 'raw' ? (
                // 原文视图保留完整文件内容（含 frontmatter），等宽 + 内部滚动，不撑高页面
                <pre className="no-scrollbar bg-muted/30 max-h-[60vh] overflow-auto rounded-md border p-3 font-mono text-[12px] leading-relaxed break-words whitespace-pre-wrap">
                  {content}
                </pre>
              ) : (
                <SkillMarkdown content={content} />
              )}
            </div>

            {!isFocusMode && (
              <div className="flex flex-col gap-4">
                <div className="bg-card rounded-lg border p-4">
                  <div className="mb-3 text-[13px] font-medium">基本信息</div>
                  <div className="flex flex-col gap-2.5 text-[13px]">
                    <InfoRow label="来源">
                      {skill.source_type === 'github' && skill.source_url ? (
                        <a
                          href={normalizedSourceURL(skill.source_url)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:text-foreground font-mono text-[12px] break-all underline underline-offset-2"
                        >
                          {skill.source_url}
                        </a>
                      ) : (
                        <span className="text-[12px]">本地上传</span>
                      )}
                    </InfoRow>
                    <InfoRow label="指纹">
                      <span className="font-mono text-[12px] break-all">{skill.fingerprint || '—'}</span>
                    </InfoRow>
                    <InfoRow label="安装时间">
                      <span className="text-[12px]">{skill.installed_at || '—'}</span>
                    </InfoRow>
                    <InfoRow label="最近检查">
                      <span className="text-[12px]">{lastCheckAt ?? '未检查'}</span>
                    </InfoRow>
                  </div>
                </div>

                <div className="bg-card rounded-lg border p-4">
                  <div className="mb-3 text-[13px] font-medium">标签</div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {tagIDs.map((tagID) => {
                      const tag = store.tags[tagID];
                      if (!tag) {
                        return null;
                      }

                      return (
                        <Badge
                          key={tagID}
                          variant="outline"
                          className="gap-1.5 py-0.5 pr-1 pl-2 text-[11.5px] font-medium"
                        >
                          <span className={cn('size-2 shrink-0 rounded-full', getColorClass(tag.color))} />
                          <span className="max-w-40 truncate" title={tag.fullPath.replaceAll('\\/', '/')}>
                            {tag.fullPath.replaceAll('\\/', '/')}
                          </span>
                          <button
                            type="button"
                            aria-label={`移除标签 ${tag.title}`}
                            onClick={() => void applyTags(tagIDs.filter((id) => id !== tagID))}
                            className="hover:text-foreground opacity-60 transition-opacity hover:opacity-100"
                          >
                            <X className="size-3" />
                          </button>
                        </Badge>
                      );
                    })}
                    <AddTagPopover selectedTagIDs={tagIDs} onChange={applyTags} disabled={isBusy} />
                  </div>
                </div>

                <div className="bg-card rounded-lg border p-4">
                  <div className="mb-3 text-[13px] font-medium">文件</div>
                  <div className="flex flex-col gap-1 text-[13px]">
                    {files.length === 0 ? (
                      <p className="text-muted-foreground px-2 text-xs">暂无文件</p>
                    ) : (
                      files.map((file) => (
                        <button
                          key={file.name}
                          type="button"
                          onClick={() =>
                            toast.info(`暂不支持在线预览 ${file.name.replace(/\/$/, '')}`, { position: 'top-center' })
                          }
                          className="hover:bg-accent flex items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors"
                        >
                          {file.type === 'dir' ? (
                            <Folder className="text-muted-foreground size-3.5 shrink-0" />
                          ) : (
                            <FileIcon className="text-muted-foreground size-3.5 shrink-0" />
                          )}
                          <span className="min-w-0 truncate font-mono text-[12px]">{file.name}</span>
                          {typeof file.count === 'number' && (
                            <span className="text-muted-foreground ml-auto shrink-0 text-[11px]">
                              {file.count} 个文件
                            </span>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                </div>

                {showToc && (
                  // 目录放在「文件」卡片下方；≥1024px 时 sticky 跟随滚动（R13）
                  <div className="bg-card rounded-lg border p-4 lg:sticky lg:top-4">
                    <div className="mb-3 text-[13px] font-medium">目录</div>
                    <SkillToc items={tocItems} activeId={activeHeadingId} onSelect={scrollToHeading} />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </Dashboard>
  );
});
