/**
 * 记事展示格式化（refinements-v0.1.3 R8）。
 *
 * 记事与待办同源：时间列是服务端按 Asia/Shanghai 生成的 'Y-m-d H:i:s' 字符串，
 * 直接复用 `lib/todoFormat.ts` 的 `formatTodoTime` 截取前 16 位，不做时区换算。
 */

/** 标题兜底：后端已按内容首行派生标题，这里只兜历史数据与超长内容（截断 100 与后端同口径） */
export const getNoteTitle = (note: { title: string; content: string }): string => {
  const title = note.title.trim();
  if (title) {
    return title;
  }

  const firstLine = note.content.split(/\r\n|\r|\n/)[0]?.trim() ?? '';

  return firstLine ? firstLine.slice(0, 100) : '无标题随手记';
};

/** 列表摘要：内容首条非空行（不换行展示，仅作文本预览） */
export const getNotePreview = (content: string): string =>
  content
    .split(/\r\n|\r|\n/)
    .find((line) => line.trim().length > 0)
    ?.trim() ?? '';
