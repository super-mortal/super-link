import { type KeyboardEvent, useContext, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button.tsx';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card.tsx';
import { Textarea } from '@/components/ui/textarea.tsx';
import { StoreContext } from '@/store/storeContext.ts';

type AccountNotesCardProps = {
  accountId: number;
  /** 备注明文（R88 起直接来自 account.notes，不再解密） */
  notes: string;
  /** 旧加密备注尚未迁移：显示「备注待迁移」，不伪造明文 */
  pendingMigration: boolean;
  /** 保存成功：刷新详情以拿到最新 notes 与 updated_at */
  onSaved: () => void | Promise<void>;
};

/**
 * 备注区（PRD §10.4 / R57 / R88）：备注是详情页最常看的信息，卡片排在主列首位。
 *
 * R88 起备注为明文（SQLite notes 列）：编辑保存直接 PATCH notes，不再在浏览器里
 * 加密，也不再需要 DEK / 解密提示。旧账号的加密备注由解锁后的迁移流程写回，
 * 迁移完成前显示「备注待迁移」，不会用空内容覆盖旧密文。
 *
 * 就地编辑：点「编辑」原地切换为 textarea，回车保存、Shift+回车换行、Esc 取消。
 * 保存只替换数据、不重挂页面，详情滚动位置保持不变（R62）。
 */
export const AccountNotesCard = ({ accountId, notes, pendingMigration, onSaved }: AccountNotesCardProps) => {
  const store = useContext(StoreContext);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // 切换账号时退出编辑态：组件实例被复用，不能让上一个账号的草稿残留到新账号
  useEffect(() => {
    setEditing(false);
    setSaving(false);
    setDraft('');
  }, [accountId]);

  // 进入编辑态后聚焦：preventScroll 避免聚焦把已还原的滚动位置再次拉走（R62）
  useEffect(() => {
    if (editing) {
      textareaRef.current?.focus({ preventScroll: true });
    }
  }, [editing]);

  const startEdit = () => {
    setDraft(notes);
    setEditing(true);
  };

  const cancelEdit = () => {
    if (saving) {
      return;
    }
    setEditing(false);
    setDraft('');
  };

  const saveNotes = async () => {
    if (saving) {
      return;
    }

    setSaving(true);
    try {
      // 备注明文直写：空内容表示清空备注
      const ok = await store.updateAccount(accountId, { notes: draft }, true);
      if (!ok) {
        // 失败时 store 已按后端 message 提示，保留编辑态让用户重试
        return;
      }
      setEditing(false);
      setDraft('');
      await onSaved();
      toast('备注已保存', { position: 'top-center' });
    } catch (saveError) {
      toast.error(saveError instanceof Error ? saveError.message : '备注保存失败，请重试', { position: 'top-center' });
    } finally {
      setSaving(false);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // 中文输入法回车是在确认候选词，此时不能误判为保存
    if (event.nativeEvent.isComposing) {
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      cancelEdit();
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void saveNotes();
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">备注</CardTitle>
        {!editing ? (
          <CardAction>
            <Button variant="ghost" size="sm" onClick={startEdit}>
              编辑
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>
        {editing ? (
          <div className="flex flex-col gap-2">
            <Textarea
              ref={textareaRef}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleKeyDown}
              rows={4}
              disabled={saving}
              placeholder="记录账号的补充信息"
              aria-label="备注"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-muted-foreground text-xs">回车保存，Shift + 回车换行，Esc 取消</p>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={cancelEdit} disabled={saving}>
                  取消
                </Button>
                <Button size="sm" onClick={() => void saveNotes()} disabled={saving}>
                  {saving ? '保存中…' : '保存'}
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {notes.trim() ? <p className="text-[13px] leading-6 break-all whitespace-pre-line">{notes}</p> : null}
            {!notes.trim() && pendingMigration ? (
              <p className="text-muted-foreground text-sm">备注待迁移（旧备注仍加密，解锁后会自动迁移）</p>
            ) : null}
            {!notes.trim() && !pendingMigration ? (
              <span className="text-muted-foreground text-sm">暂无备注</span>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
};
