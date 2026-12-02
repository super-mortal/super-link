import type { ColumnDef } from '@tanstack/react-table';
import { Checkbox } from '@/components/ui/checkbox.tsx';
import { cn } from '@/lib/utils.ts';
import { MODULES } from '@/lib/modules.ts';
import type { ModuleItemType } from '@/lib/modules.ts';
import type { ModuleKey } from '@/lib/types.ts';
import { TagBadge } from '@/components/Table/Fields/TagBadge.tsx';
import { SourceBadge, UpdateBadge } from '@/components/Table/Fields/SourceBadge.tsx';
import { ModuleCardActions } from '@/components/Table/Fields/ModuleCardActions.tsx';
import { isSkillItem, tagIDsOf } from '@/components/Table/Fields/moduleItem.ts';
import { ACCOUNT_FIELD_COLUMNS } from '@/components/Account/Layouts/AccountTable.tsx';

/**
 * 三模块共用的 react-table 列集合（书签 / Skill 列表页与账号库列表外壳都从这里取）。
 *
 * 模块差异全部来自 `MODULES[module].fields` 与下方的字段列字典，组件里不再写
 * 模块 if-else；账号库的字段列定义在 `Account/Layouts/AccountTable.tsx`，
 * 按 key 合并进来，保持「一个字段 key 一套列定义」。
 */
export const selectColumn: ColumnDef<ModuleItemType> = {
  id: 'select',
  header: ({ table }) => (
    <Checkbox
      checked={table.getIsAllPageRowsSelected() || (table.getIsSomePageRowsSelected() ? 'indeterminate' : false)}
      onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
      aria-label="全选"
      className={cn(
        'onhover-visible bg-primary-foreground',
        table.getIsAllPageRowsSelected() || table.getIsSomePageRowsSelected() ? 'opacity-100!' : ''
      )}
    />
  ),
  cell: ({ row }) => (
    <Checkbox
      checked={row.getIsSelected()}
      onCheckedChange={(value) => row.toggleSelected(!!value)}
      aria-label="选择行"
      className={cn(
        'onhover-visible bg-primary-foreground dark:bg-primary-foreground',
        row.getIsSelected() ? 'opacity-100!' : ''
      )}
    />
  ),
  enableSorting: false,
  enableHiding: false,
  meta: { isAction: true },
};

const tagsColumn: ColumnDef<ModuleItemType> = {
  accessorKey: 'tags',
  enableSorting: false,
  enableHiding: true,
  // R12：标签列限宽单行，超出裁切，避免多行标签把行高撑开
  meta: { class: 'min-w-[9rem] max-w-[14rem]' },

  filterFn: (row, columnId, filterValue: number[] | 'none' | null) => {
    if (filterValue === null) {
      return true;
    }
    const tagIDs = tagIDsOf(row.original);
    if (filterValue === 'none') {
      return tagIDs.length === 0;
    }
    return tagIDs.some((val) => filterValue.includes(val));
  },
  cell: ({ row }) => {
    const tagIDs = tagIDsOf(row.original);
    if (tagIDs.length === 0) {
      return null;
    }
    return (
      <div className="flex max-w-[14rem] items-center gap-1 overflow-hidden py-1">
        {tagIDs.map((tagID) => (
          <TagBadge key={tagID} tagID={tagID} />
        ))}
      </div>
    );
  },
};

/**
 * 标题列的 accessorKey（accessorKey 与模块排序键一致）。
 * 待办不渲染表格布局（列集合为空），这里补 'text' 只为让 Record 类型齐全。
 */
const TITLE_ACCESSOR_KEY: Record<ModuleKey, 'title' | 'name' | 'text'> = {
  bookmarks: 'title',
  todos: 'text',
  skills: 'name',
  accounts: 'name',
};

/** 可勾选字段的单元格定义：键与 MODULES[module].fields 的 key 一一对应 */
const FIELD_COLUMN_DEFS: Record<string, ColumnDef<ModuleItemType>> = {
  url: {
    accessorKey: 'url',
    enableSorting: true,
    enableHiding: true,
    meta: { class: 'min-w-xs break-all' },
    cell: ({ row }) => {
      const value = row.getValue('url') as string;
      return (
        <a className="underline" href={value} target="_blank" rel="noopener noreferrer">
          {value}
        </a>
      );
    },
  },
  tags: tagsColumn,
  description: {
    accessorKey: 'description',
    enableSorting: true,
    enableHiding: true,
    // R12：描述列两行截断 + 悬浮 title 看全文，宽度收敛在 18~28rem
    meta: { class: 'min-w-[18rem] max-w-[28rem]' },
    cell: ({ row }) => {
      const value = row.getValue('description') as string | null;
      if (!value) {
        return null;
      }
      return (
        <div className="line-clamp-2 max-w-[28rem]" title={value}>
          {value}
        </div>
      );
    },
  },
  created_at: {
    accessorKey: 'created_at',
    enableSorting: true,
    enableHiding: true,
    meta: { class: 'min-w-[9.5rem] whitespace-nowrap' },
  },
  installed_at: {
    accessorKey: 'installed_at',
    enableSorting: true,
    enableHiding: true,
    meta: { class: 'min-w-[9.5rem] whitespace-nowrap' },
  },
  fingerprint: {
    accessorKey: 'fingerprint',
    enableSorting: true,
    enableHiding: true,
    meta: { class: 'min-w-[7rem] whitespace-nowrap' },
    cell: ({ row }) => {
      const value = row.getValue('fingerprint') as string;
      return (
        <code className="font-mono text-xs" title={value}>
          {value}
        </code>
      );
    },
  },
  // 账号库字段列（平台 / 账号标识 / 密码 / 2FA / 授权 / 备注）
  ...ACCOUNT_FIELD_COLUMNS,
};

export const buildTitleColumn = (module: ModuleKey): ColumnDef<ModuleItemType> => {
  const moduleConfig = MODULES[module];

  return {
    accessorKey: TITLE_ACCESSOR_KEY[module],
    header: moduleConfig.titleLabel,
    enableSorting: true,
    // 标题是固定列，不参与字段勾选（可勾选清单只来自 MODULES.fields）
    enableHiding: false,
    // R12：标题列单行省略，宽度收敛在 11~17rem，徽章不挤压标题
    meta: { class: 'min-w-[11rem] max-w-[17rem]' },
    cell: ({ row }) => {
      const item = row.original;
      const skill = isSkillItem(item);

      return (
        <div className="flex max-w-[17rem] min-w-0 items-center gap-1.5">
          <span className="min-w-0 truncate font-medium" title={moduleConfig.titleOf(item)}>
            {moduleConfig.titleOf(item)}
          </span>
          {skill && <SourceBadge sourceType={item.source_type} />}
          {skill && item.hasUpdate && <UpdateBadge />}
        </div>
      );
    },
  };
};

export const buildActionsColumn = (module: ModuleKey): ColumnDef<ModuleItemType> => ({
  id: 'actions',
  cell: ({ row }) => <ModuleCardActions module={module} item={row.original} />,
  enableSorting: false,
  enableHiding: false,
  meta: { isAction: true, isPinned: true },
});

/**
 * 排序数据通道：书签 / Skill 的 updated_at 不在 MODULES.fields 里（不可勾选、表格不渲染），
 * 但排序项「更新时间（新→旧）」要求 sorting.id='updated_at' 能命中一个可排序列，
 * 所以保留列定义并默认隐藏，而不是用假排序绕过。
 * 账号库自 R91 起把 updated_at 列为正式字段，走正常字段列，不再使用这条隐藏通道。
 */
const updatedAtSortColumn: ColumnDef<ModuleItemType> = {
  accessorKey: 'updated_at',
  header: '更新时间',
  enableSorting: true,
  enableHiding: true,
  meta: { class: 'min-w-[9.5rem] whitespace-nowrap' },
};

/** 字段清单里没有 updated_at 的模块，仍需要一列隐藏数据通道支撑「更新时间」排序（R91 前行为） */
const needsUpdatedAtSortChannel = (module: ModuleKey): boolean =>
  !MODULES[module].fields.some((field) => field.key === 'updated_at');

/** 列集合 = 固定列（多选 / 标题 / 操作）+ MODULES.fields + 隐藏的排序数据通道 */
const buildModuleColumns = (module: ModuleKey): ColumnDef<ModuleItemType>[] => [
  selectColumn,
  buildTitleColumn(module),
  ...MODULES[module].fields.map((field) => ({ ...FIELD_COLUMN_DEFS[field.key], header: field.label })),
  ...(needsUpdatedAtSortChannel(module) ? [updatedAtSortColumn] : []),
  buildActionsColumn(module),
];

const buildColumnOrder = (module: ModuleKey): string[] => [
  'select',
  TITLE_ACCESSOR_KEY[module],
  ...MODULES[module].fields.map((field) => field.key),
  ...(needsUpdatedAtSortChannel(module) ? ['updated_at'] : []),
  'actions',
];

export const MODULE_COLUMNS: Record<ModuleKey, ColumnDef<ModuleItemType>[]> = {
  bookmarks: buildModuleColumns('bookmarks'),
  // 待办没有表格布局，真正渲染走 components/Todo 的独立外壳
  todos: [],
  skills: buildModuleColumns('skills'),
  accounts: buildModuleColumns('accounts'),
};

export const MODULE_COLUMN_ORDER: Record<ModuleKey, string[]> = {
  bookmarks: buildColumnOrder('bookmarks'),
  todos: [],
  skills: buildColumnOrder('skills'),
  accounts: buildColumnOrder('accounts'),
};
