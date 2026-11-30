import { useEffect, useState } from 'react';
import type { ComponentType } from 'react';
import { LayoutGrid, LayoutList, SearchIcon, X } from 'lucide-react';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group.tsx';
import { Kbd } from '@/components/ui/kbd.tsx';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group.tsx';
import { SidebarToggler } from '@/components/Sidebar/SidebarToggler.tsx';
import { MODULES } from '@/lib/modules.ts';
import { LayoutType, TodoPaneType } from '@/lib/types.ts';
import { useUrlState } from '@/hooks/useUrlState.ts';

/** 待办 / 记事都只支持列表 / 卡片两种布局（PRD §5.1 / T3），这里按 key 取图标与无障碍文案 */
const LAYOUT_META: Partial<Record<LayoutType, { label: string; icon: ComponentType<{ className?: string }> }>> = {
  list: { label: '列表', icon: LayoutList },
  cards: { label: '卡片', icon: LayoutGrid },
};

/** 页签文案与搜索占位：标题随 pane 变化（refinements-v0.1.3 R8） */
const PANE_META: Record<TodoPaneType, { label: string; searchPlaceholder: string }> = {
  todos: { label: '待办', searchPlaceholder: '搜索待办...' },
  notes: { label: '随手记', searchPlaceholder: '搜索随手记...' },
};

type TodoToolbarProps = {
  /** 当前页签：待办 / 随手记（状态在 store.todoPane，由外壳传入） */
  pane: TodoPaneType;
  onPaneChange: (pane: TodoPaneType) => void;
  /** 当前页签对应的布局（待办 layout-todos / 记事 layout-notes，各自记忆） */
  layout: LayoutType;
  onLayoutChange: (layout: LayoutType) => void;
  /**
   * 搜索关键词实时变化：外壳据此隐藏快速录入（PRD §5.2）。
   * 关键词本身写 URL 有 300ms 去抖，这里同步回调让显隐立即生效。
   */
  onSearchChange?: (value: string) => void;
};

/**
 * 记事工具栏（PRD §5.1 / §5.7；refinements-v0.1.3 R8）。
 *
 * 结构：侧栏开关 + 「待办 / 随手记」页签 + 搜索框 + 列表 / 卡片切换。
 * 页签切换不写 URL（R8 未要求 URL 同步），搜索关键词两个页签共用 URL 的 `search` 参数，
 * 与书签 / Skill 的同步方式一致（URL → 输入框、输入框 → URL 300ms 去抖）。
 */
export const TodoToolbar = ({ pane, onPaneChange, layout, onLayoutChange, onSearchChange }: TodoToolbarProps) => {
  const layouts = MODULES.todos.layouts ?? [];
  const { searchParams, setUrlState } = useUrlState();
  const searchKeywordParam = searchParams.get('search') ?? '';
  const [search, setSearch] = useState(searchKeywordParam);

  // URL → 输入框：进入记事模块时上层会清掉旧模块的列表参数，这里跟随 URL 回填
  useEffect(() => {
    if (search === searchKeywordParam) {
      return;
    }
    setSearch(searchKeywordParam);
    onSearchChange?.(searchKeywordParam);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchKeywordParam]);

  // 输入框 → URL（300ms 去抖）：记事只写 search，不写 page / tag 等参数
  useEffect(() => {
    if (search === searchKeywordParam) {
      return;
    }

    const timeoutId = setTimeout(() => {
      setUrlState({ search });
    }, 300);

    return () => clearTimeout(timeoutId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const handleSearchChange = (value: string) => {
    setSearch(value);
    onSearchChange?.(value);
  };

  return (
    <header className="bg-background sticky top-0 z-50 flex h-14 w-full items-center gap-1.5 border-b px-4">
      <SidebarToggler />

      {/* 页签即工具栏标题：切换后搜索占位与下方内容一起变化 */}
      <ToggleGroup
        variant="outline"
        type="single"
        value={pane}
        onValueChange={(value: TodoPaneType) => value && onPaneChange(value)}
        className="shrink-0"
      >
        {(Object.keys(PANE_META) as TodoPaneType[]).map((key) => (
          <ToggleGroupItem key={key} value={key} aria-label={PANE_META[key].label}>
            {PANE_META[key].label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      <InputGroup className="ml-1 min-w-0 flex-1">
        <InputGroupInput
          value={search}
          onChange={(event) => handleSearchChange(event.target.value)}
          onKeyDown={(event) => {
            // Esc 清空搜索：与清除按钮同一路径，恢复完整列表并同步清理 URL
            if (event.key === 'Escape') {
              handleSearchChange('');
            }
          }}
          name={pane === 'notes' ? 'note-search' : 'todo-search'}
          className="h-9 pl-6"
          placeholder={PANE_META[pane].searchPlaceholder}
        />
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
        {search.length > 0 && (
          <InputGroupAddon align="inline-end" onClick={() => handleSearchChange('')}>
            <InputGroupButton aria-label="清除搜索">
              <X className="mt-[1px]" /> <Kbd className="pointer-coarse:hidden">Esc</Kbd>
            </InputGroupButton>
          </InputGroupAddon>
        )}
      </InputGroup>

      <div className="ml-auto flex items-center gap-1.5">
        <ToggleGroup
          variant="outline"
          type="single"
          value={layout}
          onValueChange={(value: LayoutType) => value && onLayoutChange(value)}
        >
          {layouts.map((key) => {
            const meta = LAYOUT_META[key];
            if (!meta) {
              return null;
            }
            const Icon = meta.icon;

            return (
              <ToggleGroupItem key={key} value={key} aria-label={meta.label}>
                <Icon />
                <span className="hidden @xl/main:inline-block">{meta.label}</span>
              </ToggleGroupItem>
            );
          })}
        </ToggleGroup>
      </div>
    </header>
  );
};
