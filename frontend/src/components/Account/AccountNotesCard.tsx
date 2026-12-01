import { type KeyboardEvent, useContext, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button.tsx';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card.tsx';
import { Textarea } from '@/components/ui/textarea.tsx';
import { StoreContext } from '@/store/storeContext.ts';
import { buildAad, encryptField } from '@/lib/vaultCrypto.ts';
import { getDek } from '@/lib/vaultSession.ts';

type AccountNotesCardProps = {
  /** 备注 AAD 绑定用的账号 id（与解密侧同一口径） */
  accountId: number;
  /** 备注明文（解密成功才非 null）；只从调用方内存传入 */
  notes: string | null;
  pending: boolean;
  error: string | null;
  loadNotes: () => Promise<void>;
  /** 保存成功：同步解密内存缓存为最新明文，并刷新详情（updated_at） */
  onSaved: (notes: string) => void | Promise<void>;
};

/**
 * 备注区（PRD §10.4 / R57）：备注是详情页最常看的信息，卡片排在主列首位。
 *
 * 就地编辑：点「编辑」原地切换为 textarea，回车保存、Shift+回车换行、Esc 取消。
 * 保存沿用账号弹窗的密文契约——AAD 绑定 account id + 字段名，空内容（trim 后）显式传
 * null 清空；整个过程只替换数据、不重挂页面，详情滚动位置保持不变（R62）。
 *
 * 备注在详情页挂载后即按需解密：掩码要求只针对密码（PRD §7.4），备注按 §10.4
 * 作为正文直接展示；解密结果同样走 vaultSession 的 60 秒内存缓存。
 */
export const AccountNotesCard = ({ accountId, notes, pending, error, loadNotes, onSaved }: AccountNotesCardProps) => {
  const store = useContext(StoreContext);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    void loadNotes();
  }, [loadNotes]);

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
    setDraft(notes ?? '');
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
    const dek = getDek();
    if (!dek) {
      // 会话可能已被自动锁定回收：没有 DEK 不能重新加密备注
      toast('请先解锁账号库', { position: 'top-center' });
      return;
    }

    setSaving(true);
    try {
      // 与账号弹窗编辑同一口径：空内容（trim 后）传 null 表示清空密文
      const cipher = draft.trim() ? await encryptField(dek, draft, buildAad(accountId, 'notes')) : null;
      const ok = await store.updateAccount(accountId, { secrets: { notes: cipher } }, true);
      if (!ok) {
        // 失败时 store 已按后端 message 提示，保留编辑态让用户重试
        return;
      }
      const savedNotes = draft;
      setEditing(false);
      setDraft('');
      await onSaved(savedNotes);
      toast('备注已保存', { position: 'top-center' });
    } catch (saveError) {
      // WebCrypto 加密失败等本地异常：提示重试，不暴露技术细节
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

  const canEdit = notes !== null && !error;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">备注</CardTitle>
        {!editing && canEdit ? (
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
            {pending && notes === null ? <span className="text-muted-foreground text-sm">解密中…</span> : null}
            {error ? <p className="text-destructive text-sm">{error}</p> : null}
            {notes !== null && !error ? (
              notes.trim() ? (
                <p className="text-[13px] leading-6 break-all whitespace-pre-line">{notes}</p>
              ) : (
                <span className="text-muted-foreground text-sm">暂无备注</span>
              )
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
};
