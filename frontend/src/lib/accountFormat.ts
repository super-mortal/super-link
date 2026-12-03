/**
 * 账号库详情页的纯格式化 helper（PRD §10.4 / §10.5）。
 *
 * 只放「数据 → 展示文本」的纯函数：相对时间、密码年龄；
 * 组件不直接写底层逻辑，便于复用与单独验证（dev-spec §9.7）。
 *
 * 时区说明：后端时间文本是 `Y-m-d H:i:s`（服务器本地时间，个人自托管部署通常与
 * 使用者同一时区），这里按浏览器本地时间解析；纯日期字段（`Y-m-d`）按本地零点
 * 解析，避免被当成 UTC 零点后多算小时数。跨时区访问最多偏差数小时，
 * 不影响「N 天前」这类粗粒度展示与 365 天陈旧判定。
 */

import type { AccountType } from '@/lib/types.ts';

/**
 * 密码超过该天数未修改即在「账号状态」提示尽快更换（R58 移除「待处理」徽章后仅保留状态提示）；
 * 数值对齐 PRD §10.4：超过 365 天未改。
 */
export const PASSWORD_STALE_DAYS = 365;

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

const parseAccountDate = (value: string | null | undefined): Date | null => {
  if (!value) {
    return null;
  }
  const text = value.trim();
  // 纯日期（如 password_updated_at 的 "YYYY-MM-DD"）在 JS 里会被当成 UTC 零点，
  // 与浏览器本地时间相差数小时，导致「今天刚改的密码」显示成「N 小时前」；
  // 这里显式按本地零点解析，日期类字段只做「天」粒度比较。
  const date = new Date(DATE_ONLY_RE.test(text) ? `${text}T00:00:00` : text.replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? null : date;
};

/** 只取日期部分（YYYY-MM-DD）；缺失返回「—」，与列表卡片口径一致 */
export const formatAccountDate = (value: string | null | undefined): string => (value ? value.slice(0, 10) : '—');

/**
 * 相对过去的粗粒度中文描述：刚刚 / N 分钟前 / N 小时前 / N 天前 / N 个月前 / N 年前。
 * 未来时间（时钟偏差、服务端时间不准）按「刚刚」处理，不展示负数。
 */
export const formatRelativePast = (value: string | null | undefined): string | null => {
  const date = parseAccountDate(value);
  if (!date) {
    return null;
  }
  const elapsed = Date.now() - date.getTime();
  if (elapsed < MINUTE_MS) {
    return '刚刚';
  }
  if (elapsed < HOUR_MS) {
    return `${Math.floor(elapsed / MINUTE_MS)} 分钟前`;
  }
  if (elapsed < DAY_MS) {
    return `${Math.floor(elapsed / HOUR_MS)} 小时前`;
  }
  if (elapsed < 30 * DAY_MS) {
    return `${Math.floor(elapsed / DAY_MS)} 天前`;
  }
  if (elapsed < 365 * DAY_MS) {
    return `${Math.floor(elapsed / (30 * DAY_MS))} 个月前`;
  }
  return `${Math.floor(elapsed / (365 * DAY_MS))} 年前`;
};

/** 密码距上次修改的天数；没有密码密文或没有更新时间时返回 null（不猜测） */
export const passwordAgeDays = (account: AccountType): number | null => {
  if (!account.secrets?.password) {
    return null;
  }
  const date = parseAccountDate(account.password_updated_at);
  if (!date) {
    return null;
  }
  return Math.max(0, Math.floor((Date.now() - date.getTime()) / DAY_MS));
};

/**
 * 密码年龄的中文粗粒度文案（天 / 个月 / 年），与原型 `passwordAgeLabel` 同口径。
 *
 * `password_updated_at` 只精确到日期，展示「N 小时前」是没有意义的（且会把
 * 日期按 UTC 零点解析后多算 8 小时），因此这里只按「天」粒度输出。
 */
export const formatPasswordAge = (account: AccountType): string | null => {
  const days = passwordAgeDays(account);
  if (days === null) {
    return null;
  }
  if (days < 30) {
    return `${days} 天`;
  }
  if (days < 365) {
    return `${Math.floor(days / 30)} 个月`;
  }
  const years = Math.floor(days / 365);
  const months = Math.floor((days % 365) / 30);
  return months > 0 ? `${years} 年 ${months} 个月` : `${years} 年`;
};

/**
 * 平台 → 品牌映射（refinements.md §2.2 / §3）。
 *
 * 品牌色是**有意的例外**：它是品牌识别色，不参与主题 token 体系（不随 light / dark
 * 语义变量走），只用于侧栏平台色点与账号卡片品牌头像的视觉识别，**不参与筛选逻辑**。
 * 全项目只允许这一份映射：NavPlatforms 与账号卡片都必须调用这里导出的函数，
 * 禁止在组件里再写一份 switch / map（否则同一平台会出现两种颜色 / 两种图标）。
 *
 * brandKey 供品牌 Logo 使用（`AccountAvatar` 据此选图标），colorClass 供色点与
 * 未知平台头像底色使用；两者同源，避免规则漂移。
 *
 * 用 Tailwind 调色板类而非十六进制：暗色主题下深色品牌色不可见，需要换成浅一档，
 * 与 serverFormat.ts 的 SERVER_STATUS 同一口径；调用方不再追加 dark: 变体。
 */
export type PlatformBrandKey =
  | 'github'
  | 'google'
  | 'microsoft'
  | 'x'
  | 'apple'
  | 'aws'
  | 'notion'
  | 'figma'
  | 'slack'
  | 'vercel'
  | 'supabase'
  | 'railway';

/**
 * 别名按「等值或别名 + 空格前缀」匹配，因此只需列出最核心的名字；
 * 带后缀的平台名（如「Apple ID」「AWS 控制台」）由前缀规则自然覆盖。
 * 新增品牌时同步补 `AccountAvatar` 的 `BRAND_ICONS`（图标缺失时由首字母兜底）。
 */
const PLATFORM_BRAND_RULES: { brandKey: PlatformBrandKey; aliases: string[]; colorClass: string }[] = [
  { brandKey: 'github', aliases: ['github'], colorClass: 'bg-neutral-800 dark:bg-neutral-200' },
  { brandKey: 'google', aliases: ['google', 'gmail'], colorClass: 'bg-blue-500' },
  { brandKey: 'microsoft', aliases: ['microsoft', 'outlook', 'azure'], colorClass: 'bg-blue-600' },
  { brandKey: 'x', aliases: ['x', 'twitter'], colorClass: 'bg-neutral-500 dark:bg-neutral-400' },
  { brandKey: 'apple', aliases: ['apple', 'icloud'], colorClass: 'bg-neutral-700 dark:bg-neutral-300' },
  { brandKey: 'aws', aliases: ['aws', 'amazon web services'], colorClass: 'bg-amber-500 dark:bg-amber-400' },
  { brandKey: 'notion', aliases: ['notion'], colorClass: 'bg-neutral-600 dark:bg-neutral-300' },
  { brandKey: 'figma', aliases: ['figma'], colorClass: 'bg-violet-500 dark:bg-violet-400' },
  { brandKey: 'slack', aliases: ['slack'], colorClass: 'bg-purple-700 dark:bg-purple-400' },
  { brandKey: 'vercel', aliases: ['vercel'], colorClass: 'bg-neutral-900 dark:bg-neutral-100' },
  { brandKey: 'supabase', aliases: ['supabase'], colorClass: 'bg-emerald-500 dark:bg-emerald-400' },
  // tabler 暂无 Railway 品牌图标，头像按「品牌色底 + 首字母 R」渲染（非未知平台的中性回退）
  { brandKey: 'railway', aliases: ['railway'], colorClass: 'bg-violet-600 dark:bg-violet-400' },
];

/**
 * 平台预设：有品牌图标的常用平台，作为账号弹窗的下拉候选。
 * 平台仍是自由文本（自定义平台可照常输入），预设只提供可选项。
 */
export const PLATFORM_PRESETS = [
  'GitHub',
  'Google',
  'Microsoft',
  'X',
  'Apple',
  'AWS',
  'Notion',
  'Figma',
  'Slack',
  'Vercel',
  'Supabase',
  'Railway',
];

/** 未知平台的中性回退色：固定值，不用随机色（同一平台每次渲染颜色必须一致） */
export const PLATFORM_BRAND_FALLBACK_CLASS = 'bg-muted-foreground';

/**
 * 品牌规则匹配的唯一入口（色点与品牌 Logo 共用）。
 *
 * 归一化：去首尾空格 + 转小写；按别名做「等值或前缀 + 空格」匹配，
 * 兼容「GitHub Enterprise」「Google Workspace」「Microsoft 365」「Twitter (X)」这类带后缀的平台名。
 */
const matchPlatformBrandRule = (platform: string) => {
  const name = platform.trim().toLowerCase();
  if (name === '') {
    return undefined;
  }

  return PLATFORM_BRAND_RULES.find((rule) =>
    rule.aliases.some((alias) => name === alias || name.startsWith(`${alias} `))
  );
};

/** 平台名 → 品牌色类（侧栏色点 / 未知平台头像底色）；不认识的平台回退中性色 */
export const platformBrandColorClass = (platform: string): string =>
  matchPlatformBrandRule(platform)?.colorClass ?? PLATFORM_BRAND_FALLBACK_CLASS;

/** 平台名 → 品牌 key（账号卡片头像据此显示品牌 Logo）；非品牌平台返回 null */
export const platformBrandKey = (platform: string): PlatformBrandKey | null =>
  matchPlatformBrandRule(platform)?.brandKey ?? null;

/**
 * 常见平台的登录页地址（R40）：仅覆盖内置品牌，未知平台不猜地址。
 * 复用上面同一份别名匹配（「GitHub Enterprise」「AWS 控制台」等带后缀名字同样命中），
 * 避免再写一套平台识别规则。
 */
const PLATFORM_LOGIN_URLS: Record<PlatformBrandKey, string> = {
  github: 'https://github.com/login',
  google: 'https://accounts.google.com/signin',
  microsoft: 'https://login.microsoftonline.com',
  x: 'https://x.com/login',
  apple: 'https://appleid.apple.com/sign-in',
  aws: 'https://console.aws.amazon.com',
  notion: 'https://www.notion.so/login',
  figma: 'https://www.figma.com/login',
  slack: 'https://slack.com/signin',
  vercel: 'https://vercel.com/login',
  supabase: 'https://supabase.com/dashboard/sign-in',
  railway: 'https://railway.com/login',
};

/** 平台名 → 登录页地址；未知平台返回空串（调用方据此清空自动填入的地址） */
export const platformLoginUrl = (platform: string): string => {
  const rule = matchPlatformBrandRule(platform);
  return rule ? PLATFORM_LOGIN_URLS[rule.brandKey] : '';
};
