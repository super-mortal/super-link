import { useContext, useMemo, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { Check, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog.tsx';
import { Input } from '@/components/ui/input.tsx';
import { AccountAvatar } from '@/components/Account/AccountAvatar.tsx';
import { StoreContext } from '@/store/storeContext.ts';
import { cn } from '@/lib/utils.ts';

type LinkedAccountPickerProps = {
  /** 触发按钮 id：供 AccountFormField 的 label 关联 */
  id?: string;
  /** 当前关联账号 id；null = 不关联 */
  value: number | null;
  onChange: (accountId: number | null) => void;
  /** 来源账号 id：候选排除自身（后端同样禁止自环） */
  excludeAccountId: number | null;
  disabled?: boolean;
};

/**
 * 关联账号选择（R45）：行内只放一个触发按钮，显示当前关联账号的头像 + 名称；
 * 点击打开独立弹窗，弹窗内提供搜索、带头像的账号列表与「不关联」。
 *
 * 不用行内下拉：账号一多，下拉在窄列里既挤又难搜；弹窗空间足够，还能明确展示
 * 「平台 · 账号标识」帮助区分同名账号。
 *
 * R28：候选为空（账号库只有当前账号）时不禁用触发器，弹窗里显示「没有其他账号可关联」
 * 并保留「不关联」，避免出现一个灰掉、点不开的控件。
 */
export const LinkedAccountPicker = observer(
  ({ id, value, onChange, excludeAccountId, disabled = false }: LinkedAccountPickerProps) => {
    const store = useContext(StoreContext);
    const [open, setOpen] = useState(false);
    const [keyword, setKeyword] = useState('');

    const current = value === null ? null : (store.accounts.find((item) => item.id === value) ?? null);

    // 候选 = 账号库除当前账号外的其他账号；关联自己的授权没有「换个账号登录」的语义
    const candidates = useMemo(
      () => store.accounts.filter((item) => item.id !== excludeAccountId),
      [store.accounts, excludeAccountId]
    );

    const filtered = useMemo(() => {
      const query = keyword.trim().toLowerCase();
      if (!query) {
        return candidates;
      }
      return candidates.filter(
        (item) =>
          item.name.toLowerCase().includes(query) ||
          item.platform.toLowerCase().includes(query) ||
          item.identifier.toLowerCase().includes(query)
      );
    }, [candidates, keyword]);

    const handleOpenChange = (next: boolean) => {
      setOpen(next);
      if (next) {
        // 每次打开回到全量候选，避免上次搜索词残留
        setKeyword('');
      }
    };

    const select = (accountId: number | null) => {
      onChange(accountId);
      setOpen(false);
    };

    return (
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogTrigger asChild>
          <Button
            type="button"
            id={id}
            variant="outline"
            className="h-9 w-full justify-start gap-2 font-normal"
            disabled={disabled}
            title={current ? `已关联：${current.name}` : '不关联账号'}
          >
            {current ? (
              <>
                <AccountAvatar platform={current.platform} className="size-6 rounded-md" />
                <span className="min-w-0 flex-1 truncate text-left">{current.name}</span>
              </>
            ) : value !== null ? (
              <>
                <UserRound className="text-muted-foreground size-4" />
                <span className="min-w-0 flex-1 truncate text-left">账号 #{value}</span>
              </>
            ) : (
              <span className="text-muted-foreground">不关联账号</span>
            )}
          </Button>
        </DialogTrigger>

        <DialogContent className="sm:max-w-[440px]" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle className="text-base">选择关联账号</DialogTitle>
            <p className="text-muted-foreground text-xs">关联到账号库中的其他账号，便于记录「这个站点用哪个账号」</p>
          </DialogHeader>

          <Input
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder="搜索名称 / 平台 / 账号标识"
            autoComplete="off"
            autoFocus
          />

          <div className="no-scrollbar max-h-[50vh] min-h-24 overflow-y-auto">
            {candidates.length === 0 ? (
              <p className="text-muted-foreground rounded-lg border border-dashed p-6 text-center text-sm">
                没有其他账号可关联
              </p>
            ) : filtered.length === 0 ? (
              <p className="text-muted-foreground rounded-lg border border-dashed p-6 text-center text-sm">
                没有匹配的账号
              </p>
            ) : (
              <div className="flex flex-col gap-1">
                {filtered.map((account) => {
                  const selected = account.id === value;
                  return (
                    <button
                      type="button"
                      key={account.id}
                      onClick={() => select(account.id)}
                      className={cn(
                        'hover:bg-accent flex items-center gap-3 rounded-md px-2 py-2 text-left transition-colors',
                        selected && 'bg-accent/60'
                      )}
                    >
                      <AccountAvatar platform={account.platform} />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-sm font-medium">{account.name}</span>
                        <span className="text-muted-foreground truncate text-xs">
                          {account.platform} · {account.identifier}
                        </span>
                      </span>
                      {selected && <Check className="text-primary size-4 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => select(null)}>
              不关联
            </Button>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              取消
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }
);
