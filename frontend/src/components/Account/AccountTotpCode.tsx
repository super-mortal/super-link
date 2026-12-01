import { useEffect } from 'react';
import { TotpCode } from '@/components/Account/TotpCode.tsx';
import { useAccountSecretDecrypt } from '@/hooks/useAccountSecretDecrypt.ts';
import type { AccountSecretsType } from '@/lib/types.ts';

type AccountTotpCodeProps = {
  /** 账号 id：AAD 绑定用，必须与密文写入时一致 */
  accountId: number;
  /** 列表 / 详情返回的密文集合；totp 缺省表示未开启两步验证 */
  secrets?: AccountSecretsType;
  /** capsule = 卡片胶囊；compact = 列表 / 表格内联 */
  variant?: 'capsule' | 'compact';
};

/**
 * 账号动态码（R43 / R47）：按需解密 TOTP 密文后交给 `TotpCode` 展示。
 *
 * 为什么单独一层：卡片 / 列表 / 表格只有密文（DEK 在内存、不在接口），展示前必须先解密；
 * 解密入口复用 `useAccountSecretDecrypt`——AAD 组装、60 秒缓存、锁定判定的逻辑只有那一份，
 * 禁止在这里复制 `buildAad(accountId, 'totp')` 或另写一套 WebCrypto 调用。
 *
 * 计时与格式化全部来自 `TotpCode`（内部消费全局 `useTotpTick`），本组件不新建任何 timer。
 * 未配置 2FA / 解密失败 / 会话锁定时返回 null：空槽由父容器的 min-height 保留，
 * 2FA 状态由徽章行传达，不渲染任何占位明文或错误详情。
 */
export const AccountTotpCode = ({ accountId, secrets, variant = 'capsule' }: AccountTotpCodeProps) => {
  const { totp, totpError, loadTotp } = useAccountSecretDecrypt(accountId, secrets);

  // 挂载即按需解密；命中 vaultSession 的 60 秒缓存时不会重复跑 WebCrypto
  useEffect(() => {
    void loadTotp();
  }, [loadTotp]);

  if (totpError || !totp) {
    return null;
  }

  return <TotpCode secret={totp.secret} variant={variant} />;
};
