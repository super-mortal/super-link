import type { KeyboardEvent } from 'react';
import { ArrowDownUp, Check, LayoutGrid, LayoutList, PlusIcon, SearchIcon, Server, X } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group.tsx';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu.tsx';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group.tsx';
import { Kbd } from '@/components/ui/kbd.tsx';
import { SidebarToggler } from '@/components/Sidebar/SidebarToggler.tsx';
import { SERVER_SORTS } from '@/lib/serverFormat.ts';
import { cn } from '@/lib/utils.ts';

/**
 * 列表视图档位（refinements-v0.1.3 R9，取代 D13 的「不记忆」）：卡片 / 列表两档，默认卡片。
 * 视图由页面 state 持有并写入 localStorage `layout-servers`，刷新后保持上次选择；不写 URL。
 */
export type ServerListViewType = 'cards' | 'list';

type ServerToolbarProps = {
  search: string;
  onSearchChange: (value: string) => void;
  /** 「字段-方向」合一写法（SERVER_SORTS 的 value），拆分见 parseServerSort */
  sortKey: string;
  onSortChange: (value: string) => void;
  view: ServerListViewType;
  onViewChange: (view: ServerListViewType) => void;
  onAdd: () => void;
};

/**
 * 服务器列表工具栏（PRD §5.5，原型 serverToolbarHtml）。
 *
 * 搜索在已加载的全量数据上即时过滤（store.filterServers，名称 / 备注 / IP），
 * 不必每敲一个字都发一次请求；Esc 清空是明确修复点——早期实现只清了输入框、
 * 没清筛选条件，出现「框是空的、列表仍处于过滤中」的观感。
 */
export const ServerToolbar = ({
  search,
  onSearchChange,
  sortKey,
  onSortChange,
  view,
  onViewChange,
  onAdd,
}: ServerToolbarProps) => {
  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      onSearchChange('');
    }
  };

  return (
    <header className="bg-background sticky top-0 z-50 flex h-14 w-full items-center gap-1.5 border-b px-4">
      <SidebarToggler />
      <Server className="h-4 w-4" />
      <span className="text-sm font-medium">服务器</span>

      <InputGroup className="ml-1 max-w-72 min-w-0 flex-1">
        <InputGroupInput
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          onKeyDown={handleSearchKeyDown}
          name="server-search"
          placeholder="搜索名称、备注或 IP..."
          className="h-9 pl-6"
        />
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
        {search.length > 0 && (
          <InputGroupAddon align="inline-end" onClick={() => onSearchChange('')}>
            <InputGroupButton>
              <X className="mt-[1px]" /> <Kbd className="pointer-coarse:hidden">Esc</Kbd>
            </InputGroupButton>
          </InputGroupAddon>
        )}
      </InputGroup>

      <div className="ml-auto flex items-center gap-1.5">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline">
              <ArrowDownUp />
              <span className="hidden @xl/main:inline-block">排序</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="bottom" align="end" className="min-w-40">
            <DropdownMenuLabel>排序</DropdownMenuLabel>
            {SERVER_SORTS.map((option) => (
              <DropdownMenuItem
                key={option.value}
                onSelect={() => onSortChange(option.value)}
                className={cn('flex justify-between', option.value === sortKey && 'bg-accent')}
              >
                <span>{option.label}</span>
                {option.value === sortKey && <Check className="text-primary" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* 视图切换（决策 D13）：卡片 / 列表，与排序同在右侧、添加按钮之前 */}
        <ToggleGroup
          variant="outline"
          type="single"
          value={view}
          onValueChange={(value: ServerListViewType) => value && onViewChange(value)}
        >
          <ToggleGroupItem value="cards" title="卡片视图" aria-label="卡片视图">
            <LayoutGrid />
          </ToggleGroupItem>
          <ToggleGroupItem value="list" title="列表视图" aria-label="列表视图">
            <LayoutList />
          </ToggleGroupItem>
        </ToggleGroup>

        {/* onAdd 打开 ServerFormDialog（task15）：新建成功后同窗展示 Token 明文与安装命令（仅此一次） */}
        <Button variant="default" onClick={onAdd}>
          <PlusIcon />
          <span className="hidden @xl/main:inline-block">添加服务器</span>
        </Button>
      </div>
    </header>
  );
};
