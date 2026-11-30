import { cn } from '@/lib/utils.ts';
import type { SkillHeadingType } from '@/lib/skillMarkdown.ts';

type SkillTocProps = {
  items: SkillHeadingType[];
  /** 当前滚动到的章节 id（scroll spy 结果） */
  activeId: string | null;
  onSelect: (id: string) => void;
  className?: string;
};

/**
 * SKILL.md 标题目录（refinements-v0.1.3 R13）。
 *
 * 右侧信息栏「文件」卡片下方与专注阅读顶部折叠目录共用同一份渲染；
 * 选中项三重标记：主色文字 + 浅主色底 + 左侧竖条。三级标题缩进一级。
 */
export const SkillToc = ({ items, activeId, onSelect, className }: SkillTocProps) => (
  <nav aria-label="目录" className={cn('no-scrollbar flex max-h-[50vh] flex-col overflow-y-auto', className)}>
    {items.map((item) => {
      const isActive = item.id === activeId;

      return (
        <button
          key={item.id}
          type="button"
          onClick={() => onSelect(item.id)}
          title={item.text}
          aria-current={isActive ? 'location' : undefined}
          className={cn(
            'relative block w-full truncate rounded-md py-1 pr-1.5 pl-2.5 text-left text-[12px] leading-5 transition-colors',
            'hover:bg-muted/50 hover:text-foreground',
            item.level === 3 && 'pl-4',
            isActive
              ? 'bg-primary/10 text-primary before:bg-primary font-semibold before:absolute before:top-1 before:bottom-1 before:left-0 before:w-0.5 before:rounded'
              : 'text-muted-foreground'
          )}
        >
          {item.text}
        </button>
      );
    })}
  </nav>
);
