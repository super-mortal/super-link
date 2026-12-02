import type { Row } from '@tanstack/react-table';
import type { ModuleItemType } from '@/lib/modules.ts';
import type { AccountType } from '@/lib/types.ts';
import { PlatformBadge, TotpBadge } from '@/components/Account/AccountBadges.tsx';
import { AccountTotpCode } from '@/components/Account/AccountTotpCode.tsx';
import { Spinner } from '@/components/ui/spinner.tsx';
import { CopySecretButton, PasswordMask, RevealSecretButton } from '@/components/Account/SecretButtons.tsx';
import { useAccountSecretActions } from '@/hooks/useAccountSecretActions.ts';

/**
 * 账号表格的行数据必然全是账号：账号库是独立路由 + 独立接口（PRD §5.1.1），
 * 与书签 / Skill 不共用一张表，这里用收窄断言代替运行时判别。
 */
const accountOf = (item: ModuleItemType) => item as AccountType;

export const AccountPlatformCell = ({ row }: { row: Row<ModuleItemType> }) => (
  <PlatformBadge platform={accountOf(row.original).platform} />
);

export const AccountIdentifierCell = ({ row }: { row: Row<ModuleItemType> }) => {
  const account = accountOf(row.original);
  const { copyIdentifier } = useAccountSecretActions();

  return (
    <div className="flex items-center gap-1">
      <span className="truncate" title={account.identifier}>
        {account.identifier}
      </span>
      <CopySecretButton onCopy={() => copyIdentifier(account.identifier)} label="复制账号标识" />
    </div>
  );
};

/** 密码列：默认掩码；点击显示 / 复制时按账号 id 拉详情真实解密（R87） */
export const AccountPasswordCell = ({ row }: { row: Row<ModuleItemType> }) => {
  const account = accountOf(row.original);
  const { revealPassword, copyPassword, getPasswordState, copyPasswordConfirmDialog } = useAccountSecretActions();
  // 状态按「账号 id + 密文指纹」取：改密保存后密文变化，旧明文自动失效
  const passwordState = getPasswordState(account);

  if (!account.secrets?.password) {
    return <span className="text-muted-foreground">—</span>;
  }

  return (
    <div className="flex items-center gap-1">
      {passwordState.pending && !passwordState.value ? (
        <Spinner className="text-muted-foreground size-4" />
      ) : passwordState.visible && passwordState.value ? (
        <span className="max-w-40 truncate font-mono" title={passwordState.value}>
          {passwordState.value}
        </span>
      ) : (
        <PasswordMask />
      )}
      <RevealSecretButton
        onReveal={() => void revealPassword(account)}
        label={passwordState.visible ? '隐藏密码' : '显示密码'}
        revealed={passwordState.visible}
      />
      <CopySecretButton onCopy={() => copyPassword(account)} label="复制密码" />
      {passwordState.error ? <span className="text-destructive text-xs">{passwordState.error}</span> : null}
      {/* 复制密码二次确认弹窗（PRD §7.3）：每个密码单元格自带一个实例，互不影响 */}
      {copyPasswordConfirmDialog}
    </div>
  );
};

/**
 * 2FA 列（R43）：已配置 TOTP 时直接展示紧凑动态码（解密 / 计时复用 `AccountTotpCode`），
 * 未配置时只显示「2FA 未开启」状态徽章；列表 / 表格只在解锁态渲染，锁定态不会出现动态码。
 */
export const AccountTotpCell = ({ row }: { row: Row<ModuleItemType> }) => {
  const account = accountOf(row.original);

  return account.secrets?.totp ? (
    <AccountTotpCode accountId={account.id} secrets={account.secrets} variant="compact" />
  ) : (
    <TotpBadge enabled={false} />
  );
};

/**
 * 授权数列（R91）：列表接口按全部授权关系聚合 `auth_count`，
 * 这里直接展示数量；为 0 时沿用原型占位「—」。
 */
export const AccountAuthorizationsCell = ({ row }: { row: Row<ModuleItemType> }) => {
  const count = accountOf(row.original).auth_count ?? 0;

  return count > 0 ? (
    <span className="tabular-nums" title={`${count} 个授权站点`}>
      {count} 个
    </span>
  ) : (
    <span className="text-muted-foreground">—</span>
  );
};

/**
 * 备注列（R88）：直接展示明文备注，单行截断 + title 悬浮全文；
 * 旧密文尚未迁移时显示「备注待迁移」，无备注显示占位「—」。
 */
export const AccountNotesCell = ({ row }: { row: Row<ModuleItemType> }) => {
  const account = accountOf(row.original);
  const notes = account.notes?.trim() ?? '';

  if (notes) {
    return (
      <span className="block truncate" title={notes}>
        {notes}
      </span>
    );
  }

  return account.secrets?.notes ? (
    <span className="text-muted-foreground">备注待迁移</span>
  ) : (
    <span className="text-muted-foreground">—</span>
  );
};
