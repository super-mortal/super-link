import { CopyIcon, PencilIcon, Trash2Icon } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog.tsx';
import { DeleteDialog } from '@/components/Table/Controls/DeleteDialog.tsx';
import { getNoteTitle } from '@/lib/noteFormat.ts';
import { formatTodoTime } from '@/lib/todoFormat.ts';
import type { NoteType } from '@/lib/types.ts';

type NotesViewDialogProps = {
  note: NoteType;
  onClose: () => void;
  onCopy: (note: NoteType) => void;
  /** 编辑：调用方需先关闭本层再打开编辑层，避免两层弹窗叠加 */
  onEdit: (note: NoteType) => void;
  /** 删除成功返回 true；失败由 store 回滚并 toast，弹窗保持打开以便重试 */
  onDelete: (note: NoteType) => Promise<boolean>;
};

/**
 * 记事大号查看弹窗（refinements-v0.1.3 R8，参照原型 v4 交互）。
 *
 * 布局：标题 + 时间 → 可滚动的完整正文 → 底部左侧「删除 / 编辑」，复制固定在右下角；
 * 关闭只用 DialogContent 自带的右上角 X，不额外放关闭按钮。
 * 正文按原始换行等宽展示、超长内容在 `.no-scrollbar` 容器内滚动，不撑破弹窗。
 * 删除二次确认复用共享 DeleteDialog（与待办一致），删除成功后连本层一起关闭。
 */
export const NotesViewDialog = ({ note, onClose, onCopy, onEdit, onDelete }: NotesViewDialogProps) => {
  const title = getNoteTitle(note);
  // 未被编辑过时 updated_at 与 created_at 相同，只展示创建时间，避免重复信息
  const updatedAt = note.updated_at && note.updated_at !== note.created_at ? note.updated_at : null;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent className="flex max-h-[85dvh] flex-col gap-0 p-0 sm:max-w-2xl">
        <DialogHeader className="gap-1 border-b px-6 pt-6 pb-4">
          <DialogTitle className="pr-8 text-base wrap-anywhere">{title}</DialogTitle>
          <DialogDescription className="text-xs tabular-nums">
            创建于 {formatTodoTime(note.created_at)}
            {updatedAt ? ` · 更新于 ${formatTodoTime(updatedAt)}` : ''}
          </DialogDescription>
        </DialogHeader>

        <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-6 py-4">
          <pre className="text-foreground font-mono text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap">
            {note.content}
          </pre>
        </div>

        <DialogFooter className="flex-row items-center justify-between gap-2 border-t px-6 py-4 sm:justify-between">
          <div className="flex items-center gap-2">
            <DeleteDialog
              itemsCount={1}
              noun="这条随手记"
              description={`「${title}」删除后无法恢复。`}
              onConfirm={async () => {
                const ok = await onDelete(note);
                if (ok) {
                  onClose();
                }
              }}
            >
              <Button variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive">
                <Trash2Icon />
                删除
              </Button>
            </DeleteDialog>
            <Button variant="outline" onClick={() => onEdit(note)}>
              <PencilIcon />
              编辑
            </Button>
          </div>
          <Button variant="outline" onClick={() => onCopy(note)}>
            <CopyIcon />
            复制
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
