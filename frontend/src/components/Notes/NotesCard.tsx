import { NotesActions } from '@/components/Notes/NotesActions.tsx';
import { NotesClickable } from '@/components/Notes/NotesClickable.tsx';
import { formatTodoTime } from '@/lib/todoFormat.ts';
import { getNoteTitle } from '@/lib/noteFormat.ts';
import type { NoteType } from '@/lib/types.ts';

type NotesCardProps = {
  note: NoteType;
  onOpen: (note: NoteType) => void;
  onCopy: (note: NoteType) => void;
  onEdit: (note: NoteType) => void;
  onDelete: (note: NoteType) => void;
};

/**
 * 记事卡片（卡片布局，refinements-v0.1.3 R8，参照原型 note-card）。
 *
 * 结构：头部（标题 + 时间 + 操作组）→ 等宽正文。
 * 正文最多 8rem 内滚动（`max-h-32`），过长内容不撑高卡片；
 * 复制按钮常驻操作区，编辑 / 删除随悬浮显隐（见 NotesActions）。
 * 点击卡片或键盘 Enter / 空格经 NotesClickable 打开大号查看弹窗。
 */
export const NotesCard = ({ note, onOpen, onCopy, onEdit, onDelete }: NotesCardProps) => {
  const title = getNoteTitle(note);

  return (
    <NotesClickable
      note={note}
      onOpen={onOpen}
      className="onhover-container bg-card hover:border-muted-foreground/40 focus-visible:ring-ring flex min-w-0 cursor-pointer flex-col gap-2 rounded-lg border p-3 transition-[box-shadow,border-color] hover:shadow-md focus-visible:ring-2 focus-visible:outline-none sm:p-3.5"
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <h4 className="min-w-0 flex-1 truncate text-sm font-semibold" title={title}>
          {title}
        </h4>
        {/* 服务端字符串直接截取前 16 位，不做浏览器时区换算 */}
        <span className="text-muted-foreground shrink-0 text-[11px] whitespace-nowrap tabular-nums sm:text-xs">
          {formatTodoTime(note.created_at)}
        </span>
        <NotesActions note={note} onCopy={onCopy} onEdit={onEdit} onDelete={onDelete} />
      </div>
      <pre className="no-scrollbar text-foreground max-h-32 overflow-y-auto font-mono text-xs leading-relaxed wrap-anywhere whitespace-pre-wrap">
        {note.content}
      </pre>
    </NotesClickable>
  );
};
