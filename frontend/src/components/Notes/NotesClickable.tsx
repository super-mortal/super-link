import type { KeyboardEvent, ReactNode } from 'react';
import { getNoteTitle } from '@/lib/noteFormat.ts';
import type { NoteType } from '@/lib/types.ts';

type NotesClickableProps = {
  note: NoteType;
  /** 点击 / 键盘 Enter / 空格时打开查看弹窗 */
  onOpen: (note: NoteType) => void;
  className?: string;
  children: ReactNode;
};

/**
 * 记事卡片 / 列表行的可交互外壳（refinements-v0.1.3 R8，参照原型 v4）。
 *
 * 统一承载「点击放大查看」与键盘交互：容器可 Tab 聚焦，Enter / 空格打开查看弹窗。
 * 内部操作按钮（NotesActions）已 stopPropagation，不会误触查看；键盘事件只在容器自身
 * 聚焦时响应（`target === currentTarget`），避免内部按钮的 Enter 冒泡触发两层动作。
 * 点击时主动聚焦容器，配合 Radix Dialog 的焦点还原，关闭弹窗后焦点回到这一条。
 */
export const NotesClickable = ({ note, onOpen, className, children }: NotesClickableProps) => {
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) {
      return;
    }

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onOpen(note);
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`查看随手记：${getNoteTitle(note)}`}
      onClick={(event) => {
        // 点击后主动聚焦自身：弹窗关闭时 Radix 会把焦点归还到打开前的元素
        event.currentTarget.focus();
        onOpen(note);
      }}
      onKeyDown={handleKeyDown}
      className={className}
    >
      {children}
    </div>
  );
};
