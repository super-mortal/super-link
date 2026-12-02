import { useEffect, type ReactNode } from 'react';
import { observer } from 'mobx-react-lite';
import { Plus } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card.tsx';
import { Button } from '@/components/ui/button.tsx';
import { Spinner } from '@/components/ui/spinner.tsx';
import { CopySecretButton, PasswordMask, RevealSecretButton } from '@/components/Account/SecretButtons.tsx';
import { TotpCode } from '@/components/Account/TotpCode.tsx';
import { AccountOtherCredentials } from '@/components/Account/AccountOtherCredentials.tsx';
import { formatAccountDate, formatRelativePast } from '@/lib/accountFormat.ts';
import { copySecret } from '@/lib/copySecret.ts';
import { preferencesStore } from '@/store/preferencesStore.ts';
import type { AccountSecretActionsType } from '@/hooks/useAccountSecretDecrypt.ts';
import type { AccountDetailType } from '@/lib/types.ts';

type AccountCredentialsProps = {
  account: AccountDetailType;
  /** 由详情页统一持有：密码明文只在这一条链路上驻留组件 state，不进 MobX / 存储 */
  secretActions: AccountSecretActionsType;
  /** 其他凭据保存成功：详情页重拉详情（刷新密文与 updated_at） */
  onCredentialsSaved: () => void | Promise<void>;
  /** 未开启 2FA 时的「添加 TOTP」入口：复用编辑弹窗写入（后端已支持 PATCH totp） */
  onAddTotp: () => void;
};

/** 一行凭据：左侧定宽标签，右侧内容与操作按钮；窄屏折为上下两行 */
const CredentialLine = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex flex-col gap-1.5 border-b pb-3 last:border-b-0 last:pb-0 sm:flex-row sm:gap-4 sm:border-b">
    <span className="text-muted-foreground w-20 shrink-0 pt-0.5 text-[13px]">{label}</span>
    <div className="flex min-w-0 flex-1 flex-col gap-1">{children}</div>
  </div>
);

/**
 * 凭据区（PRD §10.4）：账号标识 + 复制；密码（掩码 / 明文、上次修改与年龄、显示 / 复制）；
 * 两步验证（动态码 + 倒计时 + 发行方账号 + 复制）。
 *
 * 锁定态不渲染、不解密；密码 / TOTP 按需解密，其他凭据进入详情时解密整组用于展示 / 复制，
 * 两者都走 vaultSession 的 60 秒内存缓存。
 * R91：头部标注「仅解锁后可见」；未开启 2FA 时提供「添加 TOTP」入口（打开编辑弹窗）。
 */
export const AccountCredentials = observer(
  ({ account, secretActions, onCredentialsSaved, onAddTotp }: AccountCredentialsProps) => {
    const {
      password,
      passwordVisible,
      passwordPending,
      passwordError,
      revealPassword,
      hidePassword,
      copyPassword,
      totp,
      totpPending,
      totpError,
      loadTotp,
      other,
      otherPending,
      otherError,
      loadOther,
    } = secretActions;

    const hasPassword = Boolean(account.secrets?.password);
    const hasTotp = Boolean(account.secrets?.totp);
    const autoRevealTotp = preferencesStore.vaultTotpAutoReveal;

    useEffect(() => {
      // 只有开关打开才挂载即解密；关闭时等用户点「显示动态码」
      if (hasTotp && autoRevealTotp) {
        void loadTotp();
      }
    }, [hasTotp, autoRevealTotp, loadTotp]);

    useEffect(() => {
      // 其他凭据是整组密文：进入详情 / 保存后密文变化时重新解密；空密文会收敛为空态
      void loadOther();
    }, [loadOther]);

    const relativeChange = formatRelativePast(account.password_updated_at);

    return (
      <Card>
        <CardHeader>
          <div className="flex min-w-0 items-center justify-between gap-2">
            <CardTitle className="text-base">凭据</CardTitle>
            {/* R91：与 mockup 一致，凭据区标注数据来源（锁定态不渲染本组件） */}
            <span className="text-muted-foreground shrink-0 text-xs">仅解锁后可见</span>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <CredentialLine label="账号标识">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-[13px] break-all">{account.identifier}</span>
              <CopySecretButton
                onCopy={() => void copySecret(account.identifier)}
                label="复制账号标识"
                className="ml-auto"
              />
            </div>
          </CredentialLine>

          {hasPassword && (
            <CredentialLine label="密码">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {passwordPending && !password ? (
                  <Spinner className="text-muted-foreground size-4" />
                ) : passwordVisible && password ? (
                  <span className="font-mono text-[13px] break-all">{password}</span>
                ) : (
                  <PasswordMask />
                )}
                <span className="text-muted-foreground text-xs">
                  上次修改：{formatAccountDate(account.password_updated_at)}
                  {relativeChange ? `（${relativeChange}改过）` : ''}
                </span>
                <div className="ml-auto flex items-center gap-1">
                  <RevealSecretButton
                    revealed={passwordVisible}
                    onReveal={() => {
                      if (passwordVisible) {
                        hidePassword();
                        return;
                      }
                      void revealPassword();
                    }}
                  />
                  <CopySecretButton onCopy={() => void copyPassword()} label="复制密码" />
                </div>
              </div>
              {passwordError && <p className="text-destructive text-xs">{passwordError}</p>}
            </CredentialLine>
          )}

          <CredentialLine label="两步验证">
            {hasTotp ? (
              <>
                {totpPending && !totp ? <span className="text-muted-foreground text-xs">解密中…</span> : null}
                {totpError ? <p className="text-destructive text-xs">{totpError}</p> : null}
                {totp ? <TotpCode secret={totp.secret} issuer={totp.issuer} account={totp.account} /> : null}
                {!totp && !totpPending && !totpError && !autoRevealTotp ? (
                  <Button variant="outline" size="sm" className="w-fit" onClick={() => void loadTotp()}>
                    显示动态码
                  </Button>
                ) : null}
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-muted-foreground text-[13px]">未开启两步验证</span>
                {/* R91：添加 TOTP 走编辑弹窗，复用既有账号更新接口写入密文 */}
                <Button variant="outline" size="sm" className="w-fit" onClick={onAddTotp}>
                  <Plus />
                  添加 TOTP
                </Button>
              </div>
            )}
          </CredentialLine>

          <CredentialLine label="其他">
            <AccountOtherCredentials
              accountId={account.id}
              other={other}
              pending={otherPending}
              error={otherError}
              onSaved={onCredentialsSaved}
            />
          </CredentialLine>
        </CardContent>
      </Card>
    );
  }
);
