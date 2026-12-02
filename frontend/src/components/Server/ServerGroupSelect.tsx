import { useContext, useState } from 'react';
import { toast } from 'sonner';
import { Check, ChevronsUpDown, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover.tsx';
import { getServerGroupDotClass } from '@/lib/serverFormat.ts';
import { cn } from '@/lib/utils.ts';
import { StoreContext } from '@/store/storeContext.ts';

/**
 * 服务器分组下拉（refinements-v0.1.3-2 R35 / R53 / R59）。
 *
 * 分组字段从「Select + 独立新建入口」收敛为单控件：
 * - 触发器显示「色点 + 当前分组名 + 上下箭头」；
 * - 菜单首项固定「未分组」（空串值，refinements-v0.1.4-1 R74 / D4），其后列出全部分组、
 *   当前项打勾，点击即选中并收起；
 * - 菜单底部「＋ 新建分组」在菜单内展开名称输入（取消 / 创建，回车等于创建），
 *   创建成功后自动选中新分组并收起；展开输入时底部入口隐藏，不出现两个入口。
 *
 * 为什么用 Popover 而不是 DropdownMenu：菜单里要放输入框与按钮（表单交互），
 * DropdownMenu 的菜单项语义会抢焦点并吞掉输入；Popover 的 Portal + 碰撞检测
 * 同样能避免被弹窗正文裁切（R59）：默认 `avoidCollisions` 自动向上 / 向下展开，
 * `collisionPadding` 留出视口边距，内容高度由 `--radix-popover-content-available-height`
 * 限制、分组列表在内部滚动。
 *
 * 分组名称重复 / 超长由后端 400 兜底，runRequest 直接透传后端中文 message；
 * 空名在前端先拦（与后端同一句提示），少一次无效请求。
 */

/** 与后端 ServerPayload::MAX_NAME_LENGTH 对齐 */
const MAX_GROUP_NAME_LENGTH = 190;
/** 「未分组」选项的展示名（值用空串表示，refinements-v0.1.4-1 R74 / D4） */
const UNGROUPED_LABEL = '未分组';

type ServerGroupSelectProps = {
  /** 当前分组名称（表单受控值） */
  value: string;
  /** 可选分组名称（顺序由调用方按字典排好） */
  groups: string[];
  onChange: (name: string) => void;
  disabled?: boolean;
  /** 与 FormLabel 的 htmlFor 关联 */
  id?: string;
};

export const ServerGroupSelect = ({ value, groups, onChange, disabled = false, id }: ServerGroupSelectProps) => {
  const store = useContext(StoreContext);
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  /** 关闭菜单时一并复位内联新建态，下次打开重新从分组列表开始 */
  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setCreating(false);
      setNewName('');
    }
  };

  const handlePick = (name: string) => {
    onChange(name);
    handleOpenChange(false);
  };

  const handleCreate = async () => {
    if (submitting) {
      return;
    }

    const name = newName.trim();
    if (!name) {
      toast.error('分组名称不能为空', { position: 'top-center' });
      return;
    }

    setSubmitting(true);
    try {
      const ok = await store.createServerGroup(name);
      // 重名等失败由 runRequest 弹后端 message；保持输入，便于改名后重试
      if (!ok) {
        return;
      }
      onChange(name);
      handleOpenChange(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          disabled={disabled}
          className="h-9 w-full justify-between px-3 font-normal"
        >
          <span className="flex min-w-0 items-center gap-2">
            <span
              aria-hidden="true"
              className={cn(
                'size-2 shrink-0 rounded-full',
                value ? getServerGroupDotClass(value) : 'bg-muted-foreground/40'
              )}
            />
            <span className="truncate">{value || UNGROUPED_LABEL}</span>
          </span>
          <ChevronsUpDown className="text-muted-foreground size-4 shrink-0 opacity-70" aria-hidden="true" />
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        sideOffset={4}
        collisionPadding={8}
        className="flex max-h-(--radix-popover-content-available-height) w-(--radix-popover-trigger-width) flex-col gap-1 p-1"
      >
        <div className="no-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto">
          {/* 「未分组」是合法状态（R74 / D4）：空串值，始终排在最前，0 分组时也能直接选中 */}
          <button
            type="button"
            aria-pressed={value === ''}
            onClick={() => handlePick('')}
            className="hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden"
          >
            <span aria-hidden="true" className="bg-muted-foreground/40 size-2 shrink-0 rounded-full" />
            <span className="min-w-0 flex-1 truncate text-left">{UNGROUPED_LABEL}</span>
            {value === '' ? <Check className="size-4 shrink-0" aria-hidden="true" /> : null}
          </button>

          {groups.length === 0 ? (
            <p className="text-muted-foreground px-2 py-1.5 text-sm">暂无分组，可直接使用未分组</p>
          ) : (
            groups.map((group) => (
              <button
                key={group}
                type="button"
                aria-pressed={group === value}
                onClick={() => handlePick(group)}
                className="hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden"
              >
                <span
                  aria-hidden="true"
                  className={cn('size-2 shrink-0 rounded-full', getServerGroupDotClass(group))}
                />
                <span className="min-w-0 flex-1 truncate text-left">{group}</span>
                {group === value ? <Check className="size-4 shrink-0" aria-hidden="true" /> : null}
              </button>
            ))
          )}
        </div>

        {creating ? (
          <div className="border-border flex flex-col gap-2 border-t pt-2">
            <Input
              // Popover 在打开时已把焦点给了菜单，新建输入出现后需要主动聚焦
              autoFocus
              value={newName}
              maxLength={MAX_GROUP_NAME_LENGTH}
              placeholder="新分组名称"
              autoComplete="off"
              disabled={submitting}
              onChange={(event) => setNewName(event.target.value)}
              onKeyDown={(event) => {
                // 回车等于「创建」；阻止继续冒泡成其它快捷键
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void handleCreate();
                }
              }}
              className="h-8"
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setCreating(false);
                  setNewName('');
                }}
                disabled={submitting}
              >
                取消
              </Button>
              <Button type="button" size="sm" onClick={() => void handleCreate()} disabled={submitting}>
                {submitting ? '创建中…' : '创建'}
              </Button>
            </div>
          </div>
        ) : (
          <div className="border-border border-t pt-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full justify-start"
              onClick={() => setCreating(true)}
            >
              <Plus className="size-3.5" aria-hidden="true" />
              新建分组
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
};
