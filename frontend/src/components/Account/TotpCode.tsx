import { useEffect, useState } from 'react';
import { formatTotp, generateTotp, totpRemaining } from '@/lib/vaultCrypto.ts';
import { copySecret } from '@/lib/copySecret.ts';
import { CopySecretButton } from '@/components/Account/SecretButtons.tsx';
import { useTotpTick } from '@/hooks/useTotpTick.ts';

/** RFC 6238 默认步长（秒），与 vaultCrypto 内部常量保持一致 */
const TOTP_PERIOD_SECONDS = 30;

/**
 * 展示形态：
 * - detail：详情页大号动态码 + 发行方 / 账号（默认，保持原有视觉）
 * - capsule：卡片用胶囊（等宽码 + 3px 进度条 + 剩余秒数 + 圆形复制）
 * - compact：列表 / 表格用紧凑内联（码 + 剩余秒数 + 复制）
 */
export type TotpCodeVariantType = 'detail' | 'capsule' | 'compact';

type TotpCodeProps = {
  /** Base32 secret 明文：只从调用方内存传入，禁止写入任何存储或日志 */
  secret: string;
  issuer?: string;
  account?: string;
  variant?: TotpCodeVariantType;
};

/**
 * TOTP 动态码展示（PRD §7.6 / §9.3 / §10.4；R43 / R47）：6 位 3+3 分组、倒计时、复制。
 *
 * 职责边界：本组件只负责「格式化 + 倒计时条展示」，计时统一来自 `useTotpTick`
 * （全局单个 1s 定时器，卡片 / 列表 / 表格 / 详情共用），解密由调用方
 * （`AccountTotpCode` / 详情页）负责，这里不感知 DEK 与密文。
 *
 * 每个 tick 重算动态码：HMAC-SHA1 的输入只有 8 字节，每秒一次成本可忽略，
 * 同时天然覆盖「标签页被浏览器节流后恢复」「用户修改系统时钟」等情况。
 */
export const TotpCode = ({ secret, issuer, account, variant = 'detail' }: TotpCodeProps) => {
  // 全局 tick（毫秒时间戳），每秒变化一次；tick 同时作为重算动态码的依赖
  const tickAt = useTotpTick();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const next = await generateTotp(secret);
        if (alive) {
          setCode(next);
          setError(null);
        }
      } catch {
        if (alive) {
          setError('动态码生成失败，请检查两步验证密钥');
        }
      }
    };

    void tick();
    return () => {
      alive = false;
    };
  }, [secret, tickAt]);

  const remaining = totpRemaining(TOTP_PERIOD_SECONDS, tickAt);
  const progressPercent = Math.min(100, Math.max(0, (remaining / TOTP_PERIOD_SECONDS) * 100));
  const formatted = code ? formatTotp(code) : '------';

  const copyCode = () => {
    if (code) {
      void copySecret(code);
    }
  };

  if (error) {
    return <span className="text-destructive text-xs">{error}</span>;
  }

  // 卡片胶囊：无「动态码」文字标签，细进度条只在视觉上提示刷新节奏
  if (variant === 'capsule') {
    return (
      <div className="border-border bg-muted/40 inline-flex min-h-7 items-center gap-2 rounded-full border pr-1 pl-2.5">
        <span className="font-mono text-sm leading-none font-semibold tracking-[0.15em]" aria-label="两步验证动态码">
          {formatted}
        </span>
        <div className="bg-muted h-[3px] w-10 overflow-hidden rounded-full" aria-hidden="true">
          <div
            className="bg-primary h-full rounded-full transition-[width] duration-1000 ease-linear"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
        <span className="text-muted-foreground text-[11px] tabular-nums">{remaining} 秒</span>
        <CopySecretButton onCopy={copyCode} label="复制动态码" className="h-6 w-6 rounded-full" />
      </div>
    );
  }

  // 列表 / 表格紧凑内联：与胶囊共用同一份格式化与计时
  if (variant === 'compact') {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span className="font-mono text-sm font-semibold tracking-[0.12em]" aria-label="两步验证动态码">
          {formatted}
        </span>
        <span className="text-muted-foreground text-[11px] tabular-nums">{remaining} 秒</span>
        <CopySecretButton onCopy={copyCode} label="复制动态码" className="h-6 w-6" />
      </span>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-mono text-xl leading-none font-semibold tracking-[0.2em]" aria-label="两步验证动态码">
          {formatted}
        </span>
        <div className="bg-muted h-1.5 w-28 overflow-hidden rounded-full" aria-hidden="true">
          <div
            className="bg-primary h-full rounded-full transition-[width] duration-1000 ease-linear"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
        <span className="text-muted-foreground text-xs tabular-nums">{remaining} 秒</span>
        <CopySecretButton onCopy={copyCode} label="复制动态码" />
      </div>
      {(issuer || account) && (
        <p className="text-muted-foreground text-xs">
          {issuer ?? '未知发行方'}
          {account ? ` · ${account}` : ''}
        </p>
      )}
    </div>
  );
};
