import { copyText } from '@/lib/copyText.ts';

/**
 * 统一复制入口（PRD §7.3 / §9.4），敏感凭据场景的语义别名。
 *
 * 实现与提示口径统一收敛到 `lib/copyText`：只提示「已复制」、不做定时清空
 * （PRD 明确的取舍），toast 里绝不出现被复制的内容，避免明文进入通知中心与日志。
 */
export const copySecret = (value: string, successMessage?: string): Promise<boolean> => copyText(value, successMessage);
