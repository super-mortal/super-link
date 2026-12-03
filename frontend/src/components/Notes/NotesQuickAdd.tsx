import { useContext, useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { PlusIcon } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Textarea } from '@/components/ui/textarea.tsx';
import { StoreContext } from '@/store/storeContext.ts';

/**
 * 随手记快速记录（refinements-v0.1.3 R8，参照原型 note-quick）。
 *
 * 标题选填 + 多行内容必填：内容 trim 后为空时保存按钮禁用，回车 / 提交都不产生记录；
 * 保存成功后清空标题与内容并把焦点放回内容框，便于连续记录；失败保留原文
 * （runRequest 已 toast 错误）。搜索态下由外壳整块隐藏。
 */
export const NotesQuickAdd = observer(() => {
  const store = useContext(StoreContext);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const contentRef = useRef<HTMLTextAreaElement>(null);

  // 进入记事页签即可直接记录（与待办快速录入同一交互）
  useEffect(() => {
    contentRef.current?.focus();
  }, []);

  const submit = async () => {
    const trimmed = content.trim();
    // 空内容不可保存（R8 验收：内容必填）
    if (!trimmed || submitting) {
      return;
    }

    setSubmitting(true);
    const note = await store.createNote(title.trim(), trimmed);
    setSubmitting(false);

    // 成功才清空：失败时保留原文，避免用户重敲
    if (note !== null) {
      setTitle('');
      setContent('');
    }
    // 提交后保持焦点，可连续记录
    contentRef.current?.focus();
  };

  const canSubmit = content.trim().length > 0 && !submitting;

  return (
    <form
      // 吸顶：内容区是内部滚动容器，列表滚很长时依然可直接记录
      className="bg-card focus-within:border-ring focus-within:ring-ring/35 dark:focus-within:ring-ring/30 sticky top-0 z-40 flex flex-col gap-2 rounded-lg border p-2.5 shadow-xs transition-[color,box-shadow] focus-within:ring-2 sm:p-3"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Input
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        maxLength={100}
        placeholder="标题"
        aria-label="随手记标题"
        className="h-8 border-0 bg-transparent px-1 shadow-none focus-visible:ring-0 dark:bg-transparent"
      />
      <div className="bg-border h-px w-full shrink-0" aria-hidden="true" />
      <Textarea
        ref={contentRef}
        value={content}
        onChange={(event) => setContent(event.target.value)}
        rows={2}
        maxLength={5000}
        placeholder="随手记点什么，比如开放平台密钥、临时命令、代码片段…"
        aria-label="随手记内容"
        className="no-scrollbar min-h-14 resize-y border-0 bg-transparent px-1 shadow-none focus-visible:ring-0 dark:bg-transparent"
      />
      <div className="flex items-center gap-2">
        {/* 敏感信息提示（R8 原型文案） */}
        <span className="text-muted-foreground min-w-0 flex-1 text-xs">内容不会自动过期，敏感信息请及时删除</span>
        <Button type="submit" disabled={!canSubmit} className="shrink-0">
          <PlusIcon />
          <span>保存</span>
        </Button>
      </div>
    </form>
  );
});
