import { useContext, useEffect, useState, type ReactNode } from 'react';
import { observer } from 'mobx-react-lite';
import { FileText } from 'lucide-react';
import { NotesQuickAdd } from '@/components/Notes/NotesQuickAdd.tsx';
import { NotesCard } from '@/components/Notes/NotesCard.tsx';
import { NotesRow } from '@/components/Notes/NotesRow.tsx';
import { NotesEditDialog } from '@/components/Notes/NotesEditDialog.tsx';
import { NotesViewDialog } from '@/components/Notes/NotesViewDialog.tsx';
import { Skeleton } from '@/components/ui/skeleton.tsx';
import { StoreContext } from '@/store/storeContext.ts';
import { copyText } from '@/lib/copyText.ts';
import { useUrlState } from '@/hooks/useUrlState.ts';
import type { LayoutType, NoteType } from '@/lib/types.ts';

type NotesPanelProps = {
  /** 记事独立视图偏好（layout-notes：list / cards，默认卡片） */
  layout: LayoutType;
};

/** 空态：搜索无结果只出文案，其余带一枚示意图标（与待办空态同款结构） */
const NotesEmptyState = ({ keyword }: { keyword: string }) => (
  <div className="text-muted-foreground flex flex-col items-center justify-center gap-2 px-3 py-12 text-center">
    <FileText className="h-8 w-8 opacity-60" />
    <p className="text-sm sm:text-base">
      {keyword ? `没有匹配「${keyword}」的随手记。` : '还没有随手记，在上面记一条吧。'}
    </p>
  </div>
);

/**
 * 记事页签内容（refinements-v0.1.3 R8）。
 *
 * 与待办共用 `TodoToolbar`（页签 / 搜索 / 视图切换）与内容区宽度，
 * 这里只负责记事自己的数据流：进入页签拉一次全量，增删改走 store 本地更新、不整表重拉。
 * 搜索覆盖标题 + 内容，并在结果上方显示命中条数；空态与骨架参照待办。
 */
export const NotesPanel = observer(({ layout }: NotesPanelProps) => {
  const store = useContext(StoreContext);
  const { searchParams } = useUrlState();

  /** 首屏加载态：store.notesLoaded 已为 true 时直接渲染缓存，避免切页签重复闪骨架 */
  const [initialLoaded, setInitialLoaded] = useState(() => store.notesLoaded);
  /** 正在查看的记事：非空即打开大号查看弹窗（key 保证换记录时内容重置） */
  const [viewing, setViewing] = useState<NoteType | null>(null);
  /** 正在编辑的记事：非空即打开编辑弹窗（key 保证换记录时表单重置） */
  const [editing, setEditing] = useState<NoteType | null>(null);
  /** 从查看层点编辑时的待开记录：先卸掉查看层，下一帧再开编辑层，避免两层弹窗叠加 */
  const [pendingEdit, setPendingEdit] = useState<NoteType | null>(null);

  useEffect(() => {
    // 查看层已关闭且有待开记录时才打开编辑层（等价于「先关查看再开编辑」的一次渲染间隔）
    if (viewing === null && pendingEdit !== null) {
      setEditing(pendingEdit);
      setPendingEdit(null);
    }
  }, [viewing, pendingEdit]);

  useEffect(() => {
    // 切模块 / 卸载后不再 setState
    let active = true;

    // 已加载过（store.notesLoaded）时直接渲染缓存，ensure 内部不再重复请求（R20）
    void store.ensureNotesLoaded().finally(() => {
      if (active) {
        setInitialLoaded(true);
      }
    });

    return () => {
      active = false;
    };
  }, [store]);

  /** 搜索关键词以 URL 为唯一事实源（工具栏 300ms 去抖写入），这里只读 */
  const keyword = (searchParams.get('search') ?? '').trim();
  const query = keyword.toLowerCase();
  // 标题 + 内容一起过滤；store 已按 created_at DESC 返回，过滤后顺序不变
  const notes = query
    ? store.notes.filter((note) => `${note.title} ${note.content}`.toLowerCase().includes(query))
    : store.notes;

  /** 复制内容：统一入口只提示「已复制」，不把内容写进 toast */
  const handleCopy = (note: NoteType) => {
    void copyText(note.content);
  };

  /** 删除：二次确认在操作组 / 查看弹窗的 DeleteDialog 内完成，这里只执行 */
  const handleDelete = async (note: NoteType): Promise<boolean> => store.deleteNote(note.id);

  /**
   * 从查看弹窗进入编辑：先关闭查看层，由上面的 effect 在下一帧打开编辑层。
   * 保存成功后 NotesEditDialog 自行关闭，回到列表，不会残留旧的查看内容。
   */
  const handleEditFromView = (note: NoteType) => {
    setViewing(null);
    setPendingEdit(note);
  };

  const renderList = (items: NoteType[]) => (
    <div className="bg-card divide-y overflow-hidden rounded-lg border">
      {items.map((note) => (
        <NotesRow
          key={note.id}
          note={note}
          onOpen={setViewing}
          onCopy={handleCopy}
          onEdit={setEditing}
          onDelete={handleDelete}
        />
      ))}
    </div>
  );

  const renderCards = (items: NoteType[]) => (
    <div className="grid grid-cols-1 gap-2 sm:gap-3 @2xl/main:grid-cols-2 @5xl/main:grid-cols-3">
      {items.map((note) => (
        <NotesCard
          key={note.id}
          note={note}
          onOpen={setViewing}
          onCopy={handleCopy}
          onEdit={setEditing}
          onDelete={handleDelete}
        />
      ))}
    </div>
  );

  let content: ReactNode;

  if (!initialLoaded) {
    content = (
      <>
        <Skeleton className="h-12 w-full rounded-lg" />
        {Array.from({ length: 5 }).map((_, index) => (
          <Skeleton key={index} className="h-12 w-full" />
        ))}
      </>
    );
  } else if (notes.length === 0) {
    content = <NotesEmptyState keyword={keyword} />;
  } else {
    content = (
      <>
        {keyword ? (
          <p className="text-muted-foreground px-1 text-xs">
            搜索「{keyword}」，共 {notes.length} 条
          </p>
        ) : null}
        {layout === 'list' ? renderList(notes) : renderCards(notes)}
      </>
    );
  }

  return (
    <div className="no-scrollbar h-full min-h-0 flex-1 overflow-x-clip overflow-y-auto">
      {/* 与待办同宽度（约 56rem）居中，移动端收紧 padding */}
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-1.5 px-3 py-3 sm:gap-2 sm:px-4 sm:py-4">
        {/* 搜索态隐藏快速记录，避免与筛选结果混在一起（与待办一致） */}
        {keyword ? null : <NotesQuickAdd />}
        {content}
      </div>

      {/* 查看层与编辑层互斥：同一时刻最多一个弹窗，避免叠加 */}
      {viewing ? (
        <NotesViewDialog
          key={viewing.id}
          note={viewing}
          onClose={() => setViewing(null)}
          onCopy={handleCopy}
          onEdit={handleEditFromView}
          onDelete={handleDelete}
        />
      ) : null}
      {editing ? <NotesEditDialog key={editing.id} note={editing} onClose={() => setEditing(null)} /> : null}
    </div>
  );
});
