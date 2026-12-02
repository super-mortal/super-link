import { Spinner } from '@/components/ui/spinner.tsx';
import { CopySecretButton, PasswordMask, RevealSecretButton } from '@/components/Account/SecretButtons.tsx';

type CredentialRowProps = {
  /** 账号标识（明文元数据，可直接复制） */
  identifier: string;
  /** 是否渲染账号标识区：字段可见性可关（默认开） */
  showIdentifier?: boolean;
  /** 是否渲染密码掩码区：字段可见且确实存有密码密文（第三方登录账号没有密码） */
  showPassword?: boolean;
  /** 解密后的密码明文；null 表示尚未解密（R87 真实解密链路） */
  passwordValue?: string | null;
  passwordVisible?: boolean;
  passwordPending?: boolean;
  passwordError?: string | null;
  onCopyIdentifier: () => void;
  /** 显示 / 隐藏切换：点击时按账号 id 拉详情解密 */
  onRevealPassword: () => void;
  onCopyPassword: () => void;
};

/**
 * 「账号标识 + 密码」合并行（PRD §9.4），列表与卡片共用。
 *
 * 同一行不换行：账号区可压缩省略（flex: 1 1 auto + min-width: 0），密码区宽度固定
 * 不参与压缩（flex: none），窄屏下优先牺牲标识显示长度，密码按钮永远可点。
 * 两个区块分别由字段可见性门控，都关时整行不渲染。
 *
 * 密码默认掩码，点击「显示」后用列表动作 hook 拉详情解密（R87）；明文只在
 * 布局级 React state 与 60 秒内存缓存中，锁定态不会渲染。
 */
export const CredentialRow = ({
  identifier,
  showIdentifier = true,
  showPassword = false,
  passwordValue = null,
  passwordVisible = false,
  passwordPending = false,
  passwordError = null,
  onCopyIdentifier,
  onRevealPassword,
  onCopyPassword,
}: CredentialRowProps) => (
  <div className="flex flex-nowrap items-center gap-2 text-[13px]">
    {showIdentifier && (
      <div className="flex min-w-0 flex-[1_1_auto] items-center gap-1">
        <span className="min-w-0 truncate" title={identifier}>
          {identifier}
        </span>
        <CopySecretButton onCopy={onCopyIdentifier} label="复制账号标识" />
      </div>
    )}

    {showPassword && (
      <div className="flex flex-none items-center gap-1">
        {passwordPending && !passwordValue ? (
          <Spinner className="text-muted-foreground size-4" />
        ) : passwordVisible && passwordValue ? (
          <span className="max-w-48 truncate font-mono" title={passwordValue}>
            {passwordValue}
          </span>
        ) : (
          <PasswordMask />
        )}
        <RevealSecretButton
          revealed={passwordVisible}
          onReveal={onRevealPassword}
          label={passwordVisible ? '隐藏密码' : '显示密码'}
        />
        <CopySecretButton onCopy={onCopyPassword} label="复制密码" />
        {passwordError ? <span className="text-destructive text-xs">{passwordError}</span> : null}
      </div>
    )}
  </div>
);
