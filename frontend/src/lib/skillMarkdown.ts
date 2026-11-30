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
