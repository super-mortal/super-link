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
 * 账号库卡片布局（R33 / R41 / R43 / R46 / R47 / R51 / R56 / R58 / R61）。
 *
 * 固定六槽位、顺序不变：标题 → 徽章 → 账号 / 密码 → 动态码 → 备注 → 页脚。
 * 每个槽位受 `visibleFields` 门控：字段可见但无内容时保留最小高度空槽，后续区块不上移（R61）；
 * 字段整体隐藏时整槽收缩。
 *
 * 交互（R33 / R46）：卡片整体不再可点击，只有标题进入详情；右上角按钮打开编辑弹窗，
 * 三点菜单同时保留「查看详情」与「编辑」。
 * 展示（R41 / R51 / R56 / R58）：头部为「头像 + 文本列」两列，文本列第一行标题、
 * 第二行徽章（2FA 状态）；平台由头像表达、不再渲染平台文字徽章；不展示分组与「待处理」。
 */
export const AccountCards = ({ rows, visibleFields }: ModuleLayoutProps) => {
  const moduleConfig = MODULES.accounts;
  const openItem = useModuleItemOpen('accounts');
  const { copyIdentifier, revealPassword, copyPassword, getPasswordState, copyPasswordConfirmDialog } =
    useAccountSecretActions();
  const visible = new Set(visibleFields);

  return (
    <div className="m-4 grid grid-cols-1 gap-4 @2xl/main:grid-cols-2 @5xl/main:grid-cols-3 @7xl/main:grid-cols-4">
      {/* 复制密码二次确认弹窗（PRD §7.3）：整个卡片布局共用一个实例 */}
      {copyPasswordConfirmDialog}
      {rows.map((row) => {
        // 账号布局只承载账号数据（独立路由 + 独立接口，PRD §5.1.1）
        const account = row.original as AccountType;
        const isSelected = row.getIsSelected();
        const showPlatform = visible.has('platform');
        const showIdentifier = visible.has('identifier');
        const showPassword = visible.has('password') && Boolean(account.secrets?.password);
        // 账号 / 密码槽位：任一字段可见就占位（无密码时也保留空槽，避免下方区块上移）
        const showCredential = showIdentifier || showPassword;
        const showTotp = visible.has('totp');
        // R91：授权数由列表接口聚合返回，卡片与表格 / 列表共用同一份 `auth_count`
        const showAuthorizations = visible.has('authorizations');
        const authCount = account.auth_count ?? 0;
        // 列表接口只给 totp 密文的存在性，是否有动态码由它推断（解密在 AccountTotpCode 内完成）
        const hasTotp = Boolean(account.secrets?.totp);
        // R88：备注是明文，卡片直接展示（两行截断）；旧密文未迁移成功时提示「备注待迁移」
        const notes = account.notes?.trim() ?? '';
        const hasNotes = notes !== '';
        const notesPending = !hasNotes && Boolean(account.secrets?.notes);
        // R87：密码明文与加载态按「账号 id + 密文指纹」取，默认掩码；未点击时不发起解密请求，
        // 改密保存后密文变化，状态自动回到掩码并重新解密，不会残留旧明文
        const passwordState = getPasswordState(account);

        return (
          <div
            key={account.id}
            data-slot="card"
            data-state={isSelected ? 'selected' : undefined}
            className={cn(
              'onhover-container from-muted/70 to-card relative flex flex-col gap-2.5 rounded-lg border bg-gradient-to-t p-4 text-left',
              'hover:border-muted-foreground/40 transition-[box-shadow,border-color,background-color] hover:shadow-md',
              'data-[state=selected]:bg-muted/50 data-[state=selected]:bg-none'
            )}
          >
            <Checkbox
              checked={isSelected}
              onCheckedChange={(value) => row.toggleSelected(!!value)}
              aria-label="选择"
              onClick={(event) => event.stopPropagation()}
              className={cn('onhover-visible bg-background absolute top-2 left-2 z-40', isSelected && 'opacity-100!')}
            />

            <div className="absolute top-2 right-2 z-30">
              <ModuleCardActions module="accounts" item={account} />
            </div>

            {/* 头部两列（R56）：头像 + 文本列；文本列第一行标题、第二行徽章。
                标题行只留标题与右上角操作，仅标题可进入详情（整卡不再可点击，R33）。
                与书签/Skill 卡片一致右移 12px 避让左上多选框、下移 2px 视觉找齐。 */}
            <div className="flex items-start gap-2 pt-0.5 pr-20 pl-3">
              {showPlatform && <AccountAvatar platform={account.platform} />}
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <button
                  type="button"
                  title={account.name}
                  className="focus-visible:ring-ring block max-w-full min-w-0 self-start truncate rounded-sm text-left font-semibold tracking-tight hover:underline focus-visible:ring-2 focus-visible:outline-none"
                  onClick={() => openItem(account)}
                >
                  {account.name}
                </button>

                {/* 徽章行（min-h-6）：2FA 状态 + 授权站点数（R91），数据均来自列表接口 */}
                <div className="flex min-h-6 flex-wrap items-center gap-1.5">
                  {showTotp && <TotpBadge enabled={hasTotp} />}
                  {showAuthorizations && (
                    <span
                      className="bg-muted text-muted-foreground inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px]"
                      title={`${authCount} 个授权站点`}
                    >
                      <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                      授权 {authCount}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* 账号 / 密码行（min-h-9）：复制、展开、隐藏都各自 stopPropagation，不触发标题跳转 */}
            {showCredential && (
              <div className="flex min-h-9 items-center">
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
              </div>
            )}

            {/* 动态码行（min-h-7）：已开启 2FA 直接展示胶囊（R43 / R47）；未开启留空 */}
            {showTotp && (
              <div className="flex min-h-7 items-center">
                {hasTotp && <AccountTotpCode accountId={account.id} secrets={account.secrets} variant="capsule" />}
              </div>
            )}

            {/* 备注区（min-h-12）：明文直接展示两行；旧密文未迁移时显示提示，不伪造明文 */}
            {visible.has('notes') && (
              <div className="min-h-12">
                {hasNotes ? (
                  <p className="text-muted-foreground line-clamp-2 text-xs whitespace-pre-line" title={notes}>
                    {notes}
                  </p>
                ) : notesPending ? (
                  <NotesPendingHint />
                ) : null}
              </div>
            )}

            {/* 页脚（min-h-7）并 mt-auto 贴卡片底部：更新时间 + 右侧 2FA 状态（R91） */}
            <div className="text-muted-foreground mt-auto flex min-h-7 items-center gap-3 border-t pt-2 text-[11px]">
              <span>
                {moduleConfig.dateLabel}：{formatCardDate(moduleConfig.dateOf(account))}
              </span>
              <span className="ml-auto shrink-0">{hasTotp ? '2FA 已开启' : '未开 2FA'}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
};
