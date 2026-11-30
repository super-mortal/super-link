/**
 * SKILL.md 的 YAML frontmatter 处理（refinements-v0.1.3 R13）。
 *
 * Skill 详情只做只读预览：渲染前把 frontmatter 从正文剥离、单独折叠展示，
 * 正文交给 react-markdown。这里只做纯字符串切分——不引入 YAML 解析器、
 * 不执行任何 HTML / 脚本，避免把外部下载的内容当代码运行。
 */

export type SkillFrontmatterType = {
  /** frontmatter 原始文本（不含首尾 `---`）；没有 frontmatter 时为空串 */
  meta: string;
  /** 去掉 frontmatter 后的正文 */
  body: string;
};

/** 只匹配文档最开头的 `--- ... ---`，正文中间的 `---` 分隔线不受影响 */
const FRONTMATTER_PATTERN = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/;

/** 解析 frontmatter：返回元信息原文与正文 */
export const parseFrontmatter = (markdown: string): SkillFrontmatterType => {
  // 去掉 BOM 与 CRLF 的 \r，保证 `^---` 锚点在 Windows 换行 / 带 BOM 的文件上也能命中
  const text = String(markdown ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/\r/g, '');
  const match = FRONTMATTER_PATTERN.exec(text);

  if (match === null) {
    return { meta: '', body: text };
  }

  return { meta: match[1], body: text.slice(match[0].length) };
};

/** 只要正文时使用（元信息原文由 parseFrontmatter 提供） */
export const stripFrontmatter = (markdown: string): string => parseFrontmatter(markdown).body;

/** 目录项：正文中的 2 / 3 级标题（refinements-v0.1.3 R13） */
export type SkillHeadingType = {
  /** 稳定锚点 id：按正文行号生成，与 SkillMarkdown 渲染侧同源 */
  id: string;
  /** 标题级别（2 = h2，3 = h3） */
  level: number;
  /** 去掉行内 Markdown 标记后的纯文本，用于目录标签 */
  text: string;
};

/** h2 / h3 的 DOM 锚点 id 前缀（后接正文行号，1 起） */
export const SKILL_HEADING_ID_PREFIX = 'skill-md-h-';

/** ATX 标题：`## 标题` / `### 标题`（行尾可带闭合的 `#`） */
const HEADING_PATTERN = /^(#{1,6})\s+(.+?)\s*#*\s*$/;

/** 行内 Markdown 标记转纯文本：只求目录可读，不做解析器级别的完整还原 */
const stripInlineMarkdown = (text: string): string =>
  text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/<[^>]+>/g, '')
    .trim();

/**
 * 解析正文里的 2 / 3 级标题，供右侧目录与 scroll spy 使用。
 *
 * - 跳过围栏代码块内的 `# 注释`（``` / ~~~ 成对判断）；
 * - id 用「正文行号」生成，SkillMarkdown 从 mdast 节点位置取到同一行号，
 *   因此解析与渲染两侧无需共享状态，React 重渲染也不会换 id。
 */
export const parseSkillHeadings = (markdown: string): SkillHeadingType[] => {
  const lines = String(markdown ?? '')
    .replace(/\r/g, '')
    .split('\n');
  const headings: SkillHeadingType[] = [];
  let fence: string | null = null;

  lines.forEach((line, index) => {
    const trimmed = line.trim();

    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      const marker = trimmed.slice(0, 3);
      if (fence === null) {
        fence = marker;
      } else if (marker === fence) {
        fence = null;
      }
      return;
    }
    if (fence !== null) {
      return;
    }

    const match = HEADING_PATTERN.exec(trimmed);
    if (match === null) {
      return;
    }

    const level = match[1].length;
    if (level < 2 || level > 3) {
      return;
    }

    headings.push({
      id: `${SKILL_HEADING_ID_PREFIX}${index + 1}`,
      level,
      text: stripInlineMarkdown(match[2]),
    });
  });

  return headings;
};
