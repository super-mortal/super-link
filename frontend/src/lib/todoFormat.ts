/**
 * 待办展示格式化（PRD docs/prd/todo.md §5.4 / T12）。
 *
 * refinements-v0.1.3 R5 已取消「今天 / 昨天 / 更早」日期分段（取代 todo.md T8 / §5.3），
 * 列表未完成区只保留一段并沿用 store 返回顺序，本文件不再做任何日期归组计算；
 * todo.md 原文保持不动，以 refinements 文档为最终口径。
 *
 * 时间列是服务端按 Asia/Shanghai 生成的 'Y-m-d H:i:s' 字符串：
 * - 行内时间直接截取前 16 位，不用 new Date() 解析后重新格式化，
 *   否则浏览器时区与服务端不同会把时间二次换算（dev-spec §3.3）。
 */

/** 完整年月日 + 时分（T12：所有布局统一 'YYYY-MM-DD HH:mm'，不做省略） */
export const formatTodoTime = (createdAt: string | null | undefined): string => {
  const value = (createdAt ?? '').trim();
  return value.slice(0, 16);
};

/**
 * 已完成待办按完成时间新→旧排序（PRD §5.5）。
 * done_at 为空时（历史数据兜底）退回 created_at；两者同为 'Y-m-d H:i:s' 字符串，
 * 可直接按字典序比较，避免浏览器时区参与二次换算。
 */
export const sortTodosByDoneAt = <T extends { created_at: string; done_at: string | null }>(todos: T[]): T[] =>
  [...todos].sort((a, b) => (b.done_at ?? b.created_at).localeCompare(a.done_at ?? a.created_at));
