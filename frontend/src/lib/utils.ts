import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { LayoutType, ModuleKey } from '@/lib/types.ts';
import { MODULES } from '@/lib/modules.ts';
import { VisibilityState } from '@tanstack/react-table';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const colorMap = {
  gray: 'bg-gray-600',
  green: 'bg-green-600',
  red: 'bg-red-600',
  yellow: 'bg-yellow-600',
  aqua: 'bg-blue-600',
  'white ': 'bg-neutral-300',
  black: 'bg-neutral-950',
};

export const getColorClass = (color: string | undefined) => {
  return colorMap[color as keyof typeof colorMap] || colorMap.gray;
};

export const normalizeQuery = (val) => {
  return val
    .trim()
    .replace(/\/+/g, '/')
    .replace(/^\/|\/$/g, '')
    .trim();
};

const isLayoutType = (value: string): value is LayoutType => value === 'list' || value === 'cards' || value === 'table';

/**
 * 视图偏好场景（refinements-v0.1.3 R9）：四个模块 key + 记事 / 服务器两个独立场景
 * （它们不进模块注册表，但同样需要各自记住上次视图）。
 */
export type LayoutScope = ModuleKey | 'notes' | 'servers';

const FULL_LAYOUTS: readonly LayoutType[] = ['list', 'cards', 'table'];
const COMPACT_LAYOUTS: readonly LayoutType[] = ['list', 'cards'];

/** 各场景允许的布局：待办 / 记事 / 服务器只有列表与卡片，其余三种全支持 */
const SCOPE_LAYOUTS: Record<LayoutScope, readonly LayoutType[]> = {
  bookmarks: MODULES.bookmarks.layouts ?? FULL_LAYOUTS,
  skills: MODULES.skills.layouts ?? FULL_LAYOUTS,
  accounts: MODULES.accounts.layouts ?? FULL_LAYOUTS,
  todos: MODULES.todos.layouts ?? COMPACT_LAYOUTS,
  notes: COMPACT_LAYOUTS,
  servers: COMPACT_LAYOUTS,
};

const readStoredLayout = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

/**
 * 按场景记忆布局（refinements-v0.1.3 R9）：存储 key 统一为 `layout-<scope>`。
 * 读取顺序 = `layout-<scope>` → 旧全局 `layout` → 调用方 fallback：
 * - 旧全局 `layout` 只在场景 key 缺失时兜底，兼容老用户；保留不删、不再写入；
 * - 存量值非法或该场景不支持（如待办 / 服务器出现 table）时回落 fallback，
 *   避免渲染出该场景没有的视图。
 */
export const getSavedLayoutPreferenceForScope = (scope: LayoutScope, fallback: LayoutType): LayoutType => {
  const allowed = SCOPE_LAYOUTS[scope];
  const stored = readStoredLayout(`layout-${scope}`);
  if (stored && isLayoutType(stored) && allowed.includes(stored)) {
    return stored;
  }
  if (!stored) {
    const legacy = readStoredLayout('layout');
    if (legacy && isLayoutType(legacy) && allowed.includes(legacy)) {
      return legacy;
    }
  }
  return fallback;
};

export const saveLayoutPreferenceForScope = (scope: LayoutScope, layout: LayoutType): void => {
  try {
    localStorage.setItem(`layout-${scope}`, layout);
  } catch {
    // Ignore storage errors - failing silently is acceptable for preferences
  }
};

/**
 * 「上次停留的板块」（refinements-v0.1.3 R16）：四个模块 key + 服务器独立路由。
 * 账号库本身是模块 key，但走独立路由 /accounts；服务器不进模块注册表，单独记 `servers`。
 */
export type ActiveModuleScope = ModuleKey | 'servers';

const ACTIVE_MODULE_KEY = 'active-module';

/** 值白名单：localStorage 里的脏数据 / 旧版本残留一律视为无记录，回落默认书签 */
const ACTIVE_MODULE_SCOPES: readonly ActiveModuleScope[] = ['bookmarks', 'todos', 'skills', 'accounts', 'servers'];

const isActiveModuleScope = (value: string): value is ActiveModuleScope =>
  (ACTIVE_MODULE_SCOPES as readonly string[]).includes(value);

/** 读取上次停留的板块；无记录 / 非法值返回 null，隐私模式等存储异常同样静默返回 null */
export const readActiveModule = (): ActiveModuleScope | null => {
  try {
    const stored = localStorage.getItem(ACTIVE_MODULE_KEY);
    return stored !== null && isActiveModuleScope(stored) ? stored : null;
  } catch {
    return null;
  }
};

/** 记录上次停留的板块；隐私模式 / 禁用 localStorage 时静默失败，不影响正常导航 */
export const writeActiveModule = (scope: ActiveModuleScope): void => {
  try {
    localStorage.setItem(ACTIVE_MODULE_KEY, scope);
  } catch {
    // Ignore storage errors - failing silently is acceptable for preferences
  }
};

export const getSavedLayoutColumnVisibilityPreference = (module: ModuleKey, layout: LayoutType): VisibilityState => {
  // 账号库的 updated_at 自 R91 起是可见字段，默认不隐藏；书签 / Skill 仍只把它当排序通道
  const defaultPref = module === 'accounts' ? {} : { updated_at: false };
  try {
    const stored = localStorage.getItem(`column-visibility-${module}-${layout}`);
    return stored ? JSON.parse(stored) : defaultPref;
  } catch {
    return defaultPref;
  }
};

export const saveLayoutColumnVisibilityPreference = (
  module: ModuleKey,
  layout: LayoutType,
  columnVisibility: VisibilityState
): void => {
  try {
    localStorage.setItem(`column-visibility-${module}-${layout}`, JSON.stringify(columnVisibility));
  } catch {
    // Ignore storage errors - failing silently is acceptable for preferences
  }
};

export const getCookie = (name: string) => {
  // Add a semicolon to the beginning of the cookie string to handle the first cookie
  const cookieString = '; ' + document.cookie;

  // Split the string at the specified cookie name
  const parts = cookieString.split('; ' + name + '=');

  // If the cookie was found (the array has more than one part)
  if (parts.length === 2) {
    // Return the value, which is everything after the '=' and before the next ';'
    return parts.pop().split(';').shift();
  }
  // If the cookie was not found
  return null;
};

export const safeDecodeURIComponent = (encodedURI: string): string => {
  try {
    return encodedURI ? decodeURIComponent(encodedURI) : '';
  } catch {
    return encodedURI || '';
  }
};

export const safeDecodeURI = (encodedURI: string): string => {
  try {
    return encodedURI ? decodeURI(encodedURI) : '';
  } catch {
    return encodedURI || '';
  }
};
