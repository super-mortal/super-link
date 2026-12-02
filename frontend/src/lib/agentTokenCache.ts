/**
 * 会话内 Agent Token 明文缓存（refinements-v0.1.3-3 R66 / §5 方案 A+C）。
 *
 * 只存内存、不持久化：刷新页面或退出登录即清空，不写 localStorage / sessionStorage /
 * Cookie / 日志。添加 / 重置成功后由 store 记录，接入信息卡读取后直接拼装完整命令与
 * 提示词，避免服务端引入可逆 Token 存储。
 */
const agentTokens = new Map<number, string>();
const listeners = new Set<() => void>();

const notify = () => {
  listeners.forEach((listener) => listener());
};

/** 记录本次会话刚拿到的 Token 明文（覆盖同一服务器的旧值） */
export const rememberAgentToken = (serverId: number, token: string): void => {
  agentTokens.set(serverId, token);
  notify();
};

/** 读取会话内 Token；返回 null 表示本次会话没有明文（刷新 / 换会话后） */
export const getAgentToken = (serverId: number): string | null => agentTokens.get(serverId) ?? null;

/** 退出登录 / 会话失效时清空全部明文 */
export const clearAgentTokens = (): void => {
  if (agentTokens.size === 0) {
    return;
  }
  agentTokens.clear();
  notify();
};

/** 供 useSyncExternalStore 订阅缓存变化（接入信息卡实时切换掩码 / 真实命令） */
export const subscribeAgentToken = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
