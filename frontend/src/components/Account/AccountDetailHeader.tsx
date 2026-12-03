import { Copy, KeyRound, Lock, Pencil, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { Card, CardContent } from '@/components/ui/card.tsx';
import { DeleteDialog } from '@/components/Table/Controls/DeleteDialog.tsx';
import { AccountAvatar } from '@/components/Account/AccountAvatar.tsx';
import { PlatformBadge, TotpBadge } from '@/components/Account/AccountBadges.tsx';
import { ACCOUNT_DELETE_HINT } from '@/components/Account/accountMessages.ts';
import { copySecret } from '@/lib/copySecret.ts';
import type { AccountDetailType } from '@/lib/types.ts';

type AccountDetailHeaderProps = {
  account: AccountDetailType;
  /** 头部「复制密码」：复用详情页同一份按需解密链路（60 秒缓存，不重复解） */
  onCopyPassword: () => Promise<void>;
  onEdit: () => void;
  onLock: () => void;
  onDelete: () => Promise<void>;
};

/**
 * 详情页头部（PRD §10.4）：一张卡片内左侧头像 + 名称 / 徽章 / 账号标识，
 * 右侧「复制账号、复制密码、编辑、锁定、删除」操作（与原型 `detail-headcard` 同版式）。
 *
 * R51：不再展示分组文本；R58：不再展示「待处理」徽章。
 * <640px 时操作按钮只留图标（title 兜底说明，PRD §10.7）。
 */
export const AccountDetailHeader = ({
  account,
  onCopyPassword,
  onEdit,
  onLock,
  onDelete,
}: AccountDetailHeaderProps) => {
  return (
    <Card className="gap-0 py-5">
      <CardContent className="flex flex-col gap-4 px-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3.5">
          <AccountAvatar platform={account.platform} className="size-12 rounded-xl [&_svg]:size-6 [&>span]:text-base" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="min-w-0 text-lg font-semibold break-all">{account.name}</h1>
              <PlatformBadge platform={account.platform} />
              <TotpBadge enabled={Boolean(account.secrets?.totp)} />
            </div>
            <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-1.5 text-[13px]">
              <span>账号：</span>
              <span className="break-all">{account.identifier}</span>
              <button
                type="button"
                className="text-muted-foreground hover:text-foreground inline-flex size-6 shrink-0 items-center justify-center rounded-md transition-colors"
                title="复制账号"
                aria-label="复制账号"
                onClick={() => void copySecret(account.identifier)}
              >
                <Copy className="size-3.5" />
              </button>
              <span aria-hidden="true" className="opacity-45">
                ·
              </span>
              <span>授权 {account.authorizations.length} 个站点</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void copySecret(account.identifier)}>
            <Copy />
            <span className="hidden sm:inline">复制账号</span>
          </Button>
          <Button variant="default" size="sm" onClick={() => void onCopyPassword()}>
            <KeyRound />
            <span className="hidden sm:inline">复制密码</span>
          </Button>
          {/* 编辑打开账号弹窗（与列表操作菜单同一入口）：详情页已加载，弹窗直接复用 */}
          <Button variant="outline" size="sm" onClick={onEdit}>
            <Pencil />
            <span className="hidden sm:inline">编辑</span>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={onLock}
            title="锁定账号库"
            aria-label="锁定账号库"
            className="text-muted-foreground"
          >
            <Lock />
          </Button>
          <DeleteDialog onConfirm={onDelete} itemsCount={1} noun="账号" description={ACCOUNT_DELETE_HINT}>
            <Button variant="destructive" size="sm">
              <Trash2 />
              <span className="hidden sm:inline">删除</span>
            </Button>
          </DeleteDialog>
        </div>
      </CardContent>
    </Card>
  );
};
