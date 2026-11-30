import { NotesActions } from '@/components/Notes/NotesActions.tsx';
import { NotesClickable } from '@/components/Notes/NotesClickable.tsx';
import { formatTodoTime } from '@/lib/todoFormat.ts';
import { getNotePreview, getNoteTitle } from '@/lib/noteFormat.ts';
import type { NoteType } from '@/lib/types.ts';

type NotesRowProps = {
  note: NoteType;
  onOpen: (note: NoteType) => void;
  onCopy: (note: NoteType) => void;
  onEdit: (note: NoteType) => void;
  onDelete: (note: NoteType) => void;
};

/**
 * 记事列表行（列表布局，refinements-v0.1.3 R8，参照原型 note-row）。
 *
 * 单行摘要：标题 + 时间 + 内容首条非空行（不换行、省略溢出），操作组常驻右侧
 * （复制常驻、编辑 / 删除悬浮显隐，与卡片同源 NotesActions）。
 * 点击整行或键盘 Enter / 空格经 NotesClickable 打开大号查看弹窗。
 */
export const NotesRow = ({ note, onOpen, onCopy, onEdit, onDelete }: NotesRowProps) => (
  <NotesClickable
    note={note}
    onOpen={onOpen}
    className="onhover-container hover:bg-muted/30 focus-visible:bg-muted/40 flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2.5 transition-colors focus-visible:outline-none sm:px-4"
  >
    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
      <div className="flex min-w-0 items-baseline gap-2">
        <span className="min-w-0 truncate text-sm font-medium" title={getNoteTitle(note)}>
          {getNoteTitle(note)}
        </span>
        <span className="text-muted-foreground shrink-0 text-[11px] whitespace-nowrap tabular-nums sm:text-xs">
          {formatTodoTime(note.created_at)}
        </span>
      </div>
      <p className="text-muted-foreground truncate font-mono text-xs">{getNotePreview(note.content)}</p>
    </div>
    <NotesActions note={note} onCopy={onCopy} onEdit={onEdit} onDelete={onDelete} />
  </NotesClickable>
);
