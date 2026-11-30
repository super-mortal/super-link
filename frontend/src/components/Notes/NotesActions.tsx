import { CopyIcon, PencilIcon, Trash2Icon } from 'lucide-react';
import { DeleteDialog } from '@/components/Table/Controls/DeleteDialog.tsx';
import { getNoteTitle } from '@/lib/noteFormat.ts';
import { cn } from '@/lib/utils.ts';
import type { NoteType } from '@/lib/types.ts';

type NotesActionsProps = {
  note: NoteType;
  onCopy: (note: NoteType) => void;
  onEdit: (note: NoteType) => void;
  onDelete: (note: NoteType) => void;
};

/** 单条操作按钮的共用样式（卡片 / 列表行同一套几何与悬浮行为） */
const ACTION_BUTTON_CLASS =
  'text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors focus-visible:ring-2 focus-visible:outline-none';

/**
 * 记事操作组（refinements-v0.1.3 R8）：复制 / 编辑 / 删除。
 *
 * 复制按钮常驻（R8 已确认），编辑 / 删除走 `.onhover-visible` 随卡片 / 行悬浮显现；
 * 三个按钮都 stopPropagation，避免后续接入「点击打开查看」时一次点击触发两层动作。
 * 删除二次确认复用共享 DeleteDialog（与待办一致）。
 */
export const NotesActions = ({ note, onCopy, onEdit, onDelete }: NotesActionsProps) => (
  <div className="flex shrink-0 items-center gap-0.5">
    <button
      type="button"
      aria-label="复制内容"
      title="复制内容"
      onClick={(event) => {
        event.stopPropagation();
        onCopy(note);
      }}
      className={ACTION_BUTTON_CLASS}
    >
      <CopyIcon className="h-3.5 w-3.5" />
    </button>
    <button
      type="button"
      aria-label="编辑随手记"
      title="编辑"
      onClick={(event) => {
        event.stopPropagation();
        onEdit(note);
      }}
      className={cn(ACTION_BUTTON_CLASS, 'onhover-visible')}
    >
      <PencilIcon className="h-3.5 w-3.5" />
    </button>
    <DeleteDialog
      itemsCount={1}
      noun="这条随手记"
      description={`「${getNoteTitle(note)}」删除后无法恢复。`}
      onConfirm={() => onDelete(note)}
    >
      <button
        type="button"
        aria-label="删除随手记"
        title="删除"
        onClick={(event) => {
          event.stopPropagation();
        }}
        className={cn(ACTION_BUTTON_CLASS, 'onhover-visible hover:bg-destructive/10 hover:text-destructive')}
      >
        <Trash2Icon className="h-3.5 w-3.5" />
      </button>
    </DeleteDialog>
  </div>
);
