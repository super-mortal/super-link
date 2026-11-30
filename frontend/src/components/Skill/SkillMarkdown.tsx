import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { cn } from '@/lib/utils.ts';
import { parseFrontmatter, SKILL_HEADING_ID_PREFIX } from '@/lib/skillMarkdown.ts';

/**
 * SKILL.md 只读预览（refinements-v0.1.3 R13）。
 *
 * frontmatter 剥离后折叠为「元信息」区块（默认收起），正文走 react-markdown。
 * h2 / h3 的锚点 id 取 mdast 节点起始行号，与 lib/skillMarkdown.ts 的
 * parseSkillHeadings 完全同源，目录点击 / scroll spy 才能命中对应标题。
 * 渲染样式全部使用语义 token，明暗主题共用一套（不开启 raw HTML）。
 */

/** 标题节点只需要位置信息：行号（1 起）与 parseSkillHeadings 对齐 */
type HeadingNode = { position?: { start: { line: number } } };

const headingAnchorId = (node?: HeadingNode): string | undefined => {
  const line = node?.position?.start.line;

  return typeof line === 'number' ? `${SKILL_HEADING_ID_PREFIX}${line}` : undefined;
};

const markdownComponents: Components = {
  h1: ({ children }) => (
    <h1 className="text-foreground mt-5 mb-2 border-b pb-1.5 text-[16px] leading-6 font-semibold first:mt-0">
      {children}
    </h1>
  ),
  h2: ({ node, children }) => {
    const id = headingAnchorId(node);

    return (
      <h2
        id={id}
        data-skill-heading={id}
        className="text-foreground border-border/60 mt-5 mb-2 border-b pb-1 text-[14px] leading-6 font-semibold"
      >
        {children}
      </h2>
    );
  },
  h3: ({ node, children }) => {
    const id = headingAnchorId(node);

    return (
      <h3 id={id} data-skill-heading={id} className="text-foreground mt-4 mb-1.5 text-[13.5px] leading-6 font-semibold">
        {children}
      </h3>
    );
  },
  h4: ({ children }) => <h4 className="text-foreground mt-3 mb-1 text-[13px] leading-6 font-semibold">{children}</h4>,
  p: ({ children }) => <p className="text-muted-foreground my-2 text-[13px] leading-[1.75]">{children}</p>,
  ul: ({ children }) => (
    <ul className="text-muted-foreground my-2 list-disc space-y-1 pl-5 text-[13px] leading-[1.75]">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="text-muted-foreground my-2 list-decimal space-y-1 pl-5 text-[13px] leading-[1.75]">{children}</ol>
  ),
  li: ({ children, className }) => <li className={cn('leading-[1.75] marker:text-current', className)}>{children}</li>,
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
    <code className={cn('bg-primary/10 text-primary rounded px-1.5 py-0.5 font-mono text-[12px] break-all', className)}>
      {children}
    </code>
  ),
  pre: ({ children }) => (
    // 代码块用浅色块（bg-muted + 边框），明暗主题都不出现大面积深色底；内部 code 保持继承色
    <pre className="bg-muted/40 text-foreground my-3 overflow-x-auto rounded-md border p-4 text-[12.5px] leading-6 [&>code]:bg-transparent [&>code]:p-0 [&>code]:break-normal [&>code]:text-inherit">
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
