import { ShieldCheck, ShieldOff } from 'lucide-react';
import { cn } from '@/lib/utils.ts';
import type { AccountAuthorizationStatusType } from '@/lib/types.ts';

/** 平台徽章：表格「平台」列与详情头部共用（卡片 / 列表已由头像表达平台，R41） */
export const PlatformBadge = ({ platform, className }: { platform: string; className?: string }) => (
  <span
    className={cn(
      'bg-secondary text-secondary-foreground inline-flex max-w-40 min-w-0 items-center rounded-md px-1.5 py-0.5 text-[11px] font-medium',
      className
    )}
    title={platform}
  >
    <span className="truncate">{platform}</span>
  </span>
);

/**
 * 2FA 状态徽章（PRD §10.4）。
 *
 * enabled 由列表接口返回的 totp 密文是否存在推断：服务端没有 DEK、列表态也解不开
 * secret，只能标记「已配置」；动态码由 `AccountTotpCode` 按需解密后生成（R43）。
 */
export const TotpBadge = ({ enabled }: { enabled: boolean }) =>
  enabled ? (
    <span
      className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-400/12 dark:text-emerald-300"
      title="已配置两步验证"
    >
      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
      2FA
    </span>
  ) : (
    <span
      className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/12 px-1.5 py-0.5 text-[11px] text-amber-700 dark:border-amber-400/30 dark:bg-amber-400/12 dark:text-amber-300"
      title="未配置两步验证"
    >
      <ShieldOff className="h-3 w-3" aria-hidden="true" />
      未开 2FA
    </span>
  );

/**
 * 备注待迁移提示（R88）：旧账号的备注仍是密文且本次解锁未能解密时显示。
 * 不渲染任何占位「明文」，也不静默隐藏——让用户知道旧备注还在、尚未迁移成功。
 */
export const NotesPendingHint = () => <p className="text-muted-foreground text-xs">备注待迁移</p>;

/**
 * 授权状态徽章（PRD §6.4 / §10.4）：active 生效中、revoked 已失效。
 * revoked 沿用琥珀色系（授权被撤销后仍可能有用例回溯，不需要红色告警）。
 */
export const AuthorizationStatusBadge = ({ status }: { status: AccountAuthorizationStatusType }) =>
  status === 'active' ? (
    <span
      className="bg-primary/10 text-primary inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium"
      title="该授权仍然有效"
    >
      生效中
    </span>
  ) : (
    <span
      className="inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:border-amber-400/30 dark:bg-amber-400/15 dark:text-amber-300"
      title="该授权已被撤销"
    >
      已失效
    </span>
  );
