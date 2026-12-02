import * as React from 'react';
import { Share2 } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox.tsx';
import { cn } from '@/lib/utils.ts';
import { MODULES } from '@/lib/modules.ts';
import { ModuleCardActions, useModuleItemOpen } from '@/components/Table/Fields/ModuleCardActions.tsx';
import { formatCardDate } from '@/components/Table/Fields/moduleItem.ts';
import type { ModuleLayoutProps } from '@/components/Table/Layouts/layoutTypes.ts';
import { CredentialRow } from '@/components/Account/CredentialRow.tsx';
import { NotesPendingHint, TotpBadge } from '@/components/Account/AccountBadges.tsx';
import { AccountAvatar } from '@/components/Account/AccountAvatar.tsx';
import { AccountTotpCode } from '@/components/Account/AccountTotpCode.tsx';
import { useAccountSecretActions } from '@/hooks/useAccountSecretActions.ts';
import type { AccountType } from '@/lib/types.ts';

/**
 * 账号库列表布局（PRD §9.3 / §9.4）。
 *
 * 与书签 `ListLayout` 同构：复选框左侧垂直居中、操作按钮右上角、整行点击进详情；
 * 差异只在内容区——「账号标识 + 密码」合并行、平台头像、2FA 动态码、明文备注。
 * 平台由标题左侧的头像表达、不再渲染平台文字徽章（R41），头像与卡片 / 详情 / 侧栏色点同源；
 * 已开启 2FA 直接展示紧凑动态码，未开启只显示状态徽章（R43）。
 * 每个区块由 `visibleFields` 门控，隐藏时不渲染也不占位。
 */
export const AccountList = ({ rows, visibleFields }: ModuleLayoutProps) => {
  const moduleConfig = MODULES.accounts;
  const openItem = useModuleItemOpen('accounts');
  const { copyIdentifier, revealPassword, copyPassword, getPasswordState, copyPasswordConfirmDialog } =
    useAccountSecretActions();
  const visible = new Set(visibleFields);

  return (
    <div className="flex flex-col divide-y">
      {/* 复制密码二次确认弹窗（PRD §7.3）：整个列表共用一个实例，行内按钮只触发守卫 */}
      {copyPasswordConfirmDialog}
      {rows.map((row) => {
        // 账号布局只承载账号数据（独立路由 + 独立接口，PRD §5.1.1）
        const account = row.original as AccountType;
        const isSelected = row.getIsSelected();
        const showPlatform = visible.has('platform');
        const showIdentifier = visible.has('identifier');
        const showPassword = visible.has('password') && Boolean(account.secrets?.password);
        // R88：备注为明文，列表直接展示（单行截断）；旧密文未迁移时提示「备注待迁移」
        const notes = account.notes?.trim() ?? '';
        const showNotes = visible.has('notes');
        const notesPending = !notes && Boolean(account.secrets?.notes);
        const showTotp = visible.has('totp');
        // R91：授权数由列表接口聚合返回，列表与卡片 / 表格共用同一份 `auth_count`
        const showAuthorizations = visible.has('authorizations');
        const authCount = account.auth_count ?? 0;
        // 列表接口只给 totp 密文的存在性，是否有动态码由它推断（解密在 AccountTotpCode 内完成）
        const hasTotp = Boolean(account.secrets?.totp);
        // R87：密码明文与加载态按「账号 id + 密文指纹」取，默认掩码；未点击时不发起解密请求，
        // 改密保存后密文变化，状态自动回到掩码并重新解密，不会残留旧明文
        const passwordState = getPasswordState(account);

        return (
          <div key={account.id} className="onhover-container relative">
            <div
              data-state={isSelected ? 'selected' : undefined}
              className="hover:bg-muted/30 data-[state=selected]:bg-muted/50 flex cursor-pointer flex-row items-start gap-4 px-8 py-6 transition-colors"
              onClick={() => openItem(account)}
            >
              <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5 text-left">
                <div className="flex items-center gap-2 pr-20">
                  {showPlatform && <AccountAvatar platform={account.platform} />}
                  <h4 className="min-w-0 truncate font-semibold tracking-tight" title={account.name}>
                    {account.name}
                  </h4>
                </div>

                {(showIdentifier || showPassword) && (
                  <CredentialRow
                    identifier={account.identifier}
                    showIdentifier={showIdentifier}
                    showPassword={showPassword}
                    passwordValue={passwordState.value}
                    passwordVisible={passwordState.visible}
                    passwordPending={passwordState.pending}
                    passwordError={passwordState.error}
                    onCopyIdentifier={() => copyIdentifier(account.identifier)}
                    onRevealPassword={() => void revealPassword(account)}
                    onCopyPassword={() => copyPassword(account)}
                  />
                )}

                {showNotes &&
                  (notes ? (
                    <p className="text-muted-foreground truncate text-xs" title={notes}>
                      {notes}
                    </p>
                  ) : notesPending ? (
                    <NotesPendingHint />
                  ) : null)}

                <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
                  <span>
                    {moduleConfig.dateLabel}：{formatCardDate(moduleConfig.dateOf(account))}
                  </span>
                  {showAuthorizations && (
                    <span className="inline-flex items-center gap-1" title={`${authCount} 个授权站点`}>
                      <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                      授权 {authCount}
                    </span>
                  )}
                  {/* 已开启 2FA 直接展示紧凑动态码（与卡片 / 表格共用一份计时与格式化）；未开启只显示状态 */}
                  {showTotp &&
                    (hasTotp ? (
                      <AccountTotpCode accountId={account.id} secrets={account.secrets} variant="compact" />
                    ) : (
                      <TotpBadge enabled={false} />
                    ))}
                </div>
              </div>
            </div>

            <Checkbox
              checked={isSelected}
              onCheckedChange={(value) => row.toggleSelected(!!value)}
              aria-label="选择"
              onClick={(event) => event.stopPropagation()}
              className={cn(
                'onhover-visible bg-background absolute top-1/2 left-2 z-40 -translate-y-1/2',
                isSelected && 'opacity-100!'
              )}
            />

            <div className="absolute top-3 right-2 z-30">
              <ModuleCardActions module="accounts" item={account} />
            </div>
          </div>
        );
      })}
    </div>
  );
};
