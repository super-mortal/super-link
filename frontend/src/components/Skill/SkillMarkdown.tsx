import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { cn } from '@/lib/utils.ts';
import { parseFrontmatter } from '@/lib/skillMarkdown.ts';

/**
 * SKILL.md 只读预览（refinements-v0.1.3 R13）。
 *
 * frontmatter 剥离后折叠为「元信息」区块（默认收起），正文走 react-markdown。
 * 渲染样式沿用原有 markdownComponents（不开启 raw HTML），不在这里加目录 / 专注阅读，
 * 那些属于 R13 进阶（task10）。
 */

/** SKILL.md 渲染样式：全部走语义色，明暗主题共用一套（不开启 raw HTML） */
const markdownComponents: Components = {
  h1: ({ children }) => <h1 className="mt-5 mb-2 text-[15px] leading-6 font-semibold first:mt-0">{children}</h1>,
  h2: ({ children }) => <h2 className="mt-5 mb-2 text-[14px] leading-6 font-semibold first:mt-0">{children}</h2>,
  h3: ({ children }) => <h3 className="mt-4 mb-1.5 text-[13.5px] leading-6 font-semibold">{children}</h3>,
  h4: ({ children }) => <h4 className="mt-3 mb-1 text-[13px] leading-6 font-semibold">{children}</h4>,
  p: ({ children }) => <p className="text-muted-foreground my-2 text-[13px] leading-7">{children}</p>,
  ul: ({ children }) => (
    <ul className="text-muted-foreground my-2 list-disc space-y-1 pl-5 text-[13px] leading-7">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="text-muted-foreground my-2 list-decimal space-y-1 pl-5 text-[13px] leading-7">{children}</ol>
  ),
  li: ({ children, className }) => <li className={cn('leading-7 marker:text-current', className)}>{children}</li>,
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-primary decoration-primary/40 underline underline-offset-2 hover:decoration-current"
    >
      {children}
    </a>
  ),
  strong: ({ children }) => <strong className="text-foreground font-semibold">{children}</strong>,
  em: ({ children }) => <em className="text-foreground italic">{children}</em>,
  del: ({ children }) => <del className="opacity-70">{children}</del>,
  blockquote: ({ children }) => (
    <blockquote className="text-muted-foreground border-primary/40 my-3 border-l-2 pl-3 italic">{children}</blockquote>
  ),
  code: ({ className, children }) => (
    <code className={cn('bg-muted rounded px-1.5 py-0.5 font-mono text-[12px] break-all', className)}>{children}</code>
  ),
  pre: ({ children }) => (
    // 代码块两套主题都保持深色底：浅色用 foreground 反色，深色用 muted，均为语义 token
    <pre className="bg-foreground text-background dark:bg-muted dark:text-foreground my-3 overflow-x-auto rounded-md p-4 text-[12.5px] leading-6 [&>code]:bg-transparent [&>code]:p-0 [&>code]:break-normal">
      {children}
    </pre>
  ),
  table: ({ children }) => (
    <div className="my-3 overflow-x-auto rounded-md border">
      <table className="w-full border-collapse text-[12.5px]">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-muted/60 text-foreground">{children}</thead>,
  th: ({ children }) => <th className="border-b px-3 py-1.5 text-left font-medium">{children}</th>,
  td: ({ children }) => <td className="text-muted-foreground border-b px-3 py-1.5 align-top">{children}</td>,
  hr: () => <hr className="my-4 border-t" />,
  img: ({ src, alt }) => <img src={src} alt={alt ?? ''} className="my-3 max-w-full rounded-md border" />,
};

type SkillMarkdownProps = {
  /** SKILL.md 原始内容（含可能的 frontmatter） */
  content: string;
  className?: string;
};

export const SkillMarkdown = ({ content, className }: SkillMarkdownProps) => {
  const { meta, body } = parseFrontmatter(content);

  return (
    <div className={cn('max-w-none', className)}>
      {meta !== '' && (
        // 原生 details：默认收起，不引入额外状态；元信息不参与正文渲染
        <details className="bg-muted/30 mb-3 rounded-md border">
          <summary className="text-muted-foreground cursor-pointer px-3 py-2 text-[12px] select-none">
            元信息（frontmatter）
          </summary>
          <pre className="no-scrollbar max-h-56 overflow-auto border-t px-3 py-2 font-mono text-[12px] leading-relaxed break-words whitespace-pre-wrap">
            {meta}
          </pre>
        </details>
      )}
      {body.trim() !== '' && (
        <Markdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
          {body}
        </Markdown>
      )}
    </div>
  );
};
