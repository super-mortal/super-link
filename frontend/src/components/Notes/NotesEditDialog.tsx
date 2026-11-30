import { useContext, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Textarea } from '@/components/ui/textarea.tsx';
import { StoreContext } from '@/store/storeContext.ts';
import type { NoteType } from '@/lib/types.ts';

type NotesEditDialogProps = {
  /** 待编辑的记事；非空即打开，调用方用 key={note.id} 保证切换记录时重置表单 */
  note: NoteType;
  onClose: () => void;
};

/**
 * 编辑随手记弹窗（refinements-v0.1.3 R8）。
 *
 * 标题选填 + 内容必填，口径与快速记录 / 后端 NotePayload 一致：
 * 内容为空不可保存，标题留空由服务端按内容首行派生；保存成功后关闭弹窗；
 * 失败时 store.updateNote 已回滚并 toast，弹窗保持打开以便重试。
 */
export const NotesEditDialog = ({ note, onClose }: NotesEditDialogProps) => {
  const store = useContext(StoreContext);
  const [title, setTitle] = useState(note.title);
  const [content, setContent] = useState(note.content);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const trimmed = content.trim();
    if (!trimmed || saving) {
      return;
    }

    setSaving(true);
    const ok = await store.updateNote(note.id, title, trimmed);
    setSaving(false);

    if (ok) {
      onClose();
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>编辑随手记</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <Input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={100}
            placeholder="标题（选填，留空时用内容首行）"
            aria-label="随手记标题"
            autoFocus
          />
          <Textarea
            value={content}
            onChange={(event) => setContent(event.target.value)}
            rows={8}
            maxLength={5000}
            placeholder="随手记内容"
            aria-label="随手记内容"
            className="no-scrollbar max-h-[50dvh] min-h-40 resize-y"
          />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            取消
          </Button>
          <Button onClick={() => void save()} disabled={saving || content.trim().length === 0}>
            保存
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
