import { useCallback, useContext, useState } from 'react';
import { toast } from 'sonner';
import { useCopyPasswordGuard } from '@/hooks/useCopyPasswordGuard.tsx';
import { decryptAccountSecret } from '@/hooks/useAccountSecretDecrypt.ts';
import { copySecret } from '@/lib/copySecret.ts';
import { getDek } from '@/lib/vaultSession.ts';
import { StoreContext } from '@/store/storeContext.ts';
import type { AccountType } from '@/lib/types.ts';

/**
 * 账号列表 / 卡片 / 表格里的「显示 / 复制密码」（refinements-v0.1.4-1 R87）。
 *
 * 与详情页同一套解密链路：点击时按账号 id 拉详情、用 DEK 解密 password，
 * 解密结果走 vaultSession 的 60 秒内存缓存，复制统一走 copySecret。
 * 不渲染假明文：未解锁不发请求，字段为空 / 解密失败给出具体原因。
 *
 * 为什么状态按账号 id 存在布局级 hook 里：卡片 / 列表在 map 中渲染多行，
 * 不能在循环里调用 hook；把明文与加载态集中成 `Record<accountId, state>`，
 * 每行按自己的 id 取状态即可。明文只进 React state 与内存缓存，
 * 不写 MobX observable、localStorage / sessionStorage / Cookie。
 */

export type AccountPasswordStateType = {
  /** 解密后的密码明文；null 表示尚未解密 */
  value: string | null;
  visible: boolean;
  pending: boolean;
  error: string | null;
};

const EMPTY_PASSWORD_STATE: AccountPasswordStateType = {
  value: null,
  visible: false,
  pending: false,
  error: null,
};

/**
 * 行状态 key：账号 id + 密码密文指纹。
 *
 * 账号保存后列表会重拉，密码密文随之变化；用密文参与 key，旧状态自然失效，
 * 新密文下重新点击即重新解密，不需要每个保存入口都回调布局去清 state
 * （否则「编辑弹窗保存 → 列表仍显示旧密码」会一直复现）。
 */
const passwordStateKey = (account: AccountType): string =>
  `${account.id}:${account.secrets?.password?.ct?.slice(0, 32) ?? ''}`;

export const useAccountSecretActions = () => {
  const store = useContext(StoreContext);
  const [passwordStates, setPasswordStates] = useState<Record<string, AccountPasswordStateType>>({});
  // 复制密码二次确认（PRD §7.3）：整个布局共用一个确认弹窗
  const { guard: guardCopyPassword, confirmDialog: copyPasswordConfirmDialog } = useCopyPasswordGuard();

  const patchPasswordState = useCallback((key: string, patch: Partial<AccountPasswordStateType>) => {
    setPasswordStates((previous) => ({
      ...previous,
      [key]: { ...(previous[key] ?? EMPTY_PASSWORD_STATE), ...patch },
    }));
  }, []);

  /** 按账号取当前密文对应的行状态；密文变化后自动回到未解密（掩码） */
  const getPasswordState = useCallback(
    (account: AccountType): AccountPasswordStateType =>
      passwordStates[passwordStateKey(account)] ?? EMPTY_PASSWORD_STATE,
    [passwordStates]
  );

  /**
   * 拉详情并解密密码；命中布局内 state 时不重复请求，解密结果另有 60 秒内存缓存。
   * 返回 null 表示「没有可复制的明文」，失败原因已经 toast 或写入行内错误。
   */
  const loadPassword = useCallback(
    async (account: AccountType): Promise<string | null> => {
      // 锁定态不渲染 / 不返回明文，也不发起任何解密请求（列表本身只在解锁态渲染，这里兜底）
      if (!getDek()) {
        toast('请先解锁账号库', { position: 'top-center' });
        return null;
      }

      const key = passwordStateKey(account);
      const cached = passwordStates[key]?.value;
      if (cached) {
        return cached;
      }

      // 按 id 拉详情再解密（列表只保证密文存在性，详情是权威来源）；
      // 保存新密码后列表密文变化，state key 随之变化，这里不会命中旧明文。
      patchPasswordState(key, { pending: true, error: null });
      const detail = await store.fetchAccountDetail(account.id);
      if (!detail) {
        patchPasswordState(key, { pending: false, error: '网络失败，请稍后重试' });
        return null;
      }

      const result = await decryptAccountSecret(account.id, 'password', detail.secrets?.password);
      if (result.status === 'ok') {
        patchPasswordState(key, { pending: false, value: result.value, error: null });
        return result.value;
      }

      patchPasswordState(key, { pending: false });
      if (result.status === 'empty') {
        toast('该账号未设置密码', { position: 'top-center' });
        return null;
      }
      if (result.status === 'locked') {
        toast('请先解锁账号库', { position: 'top-center' });
        return null;
      }

      patchPasswordState(key, { error: result.message });
      toast.error(result.message, { position: 'top-center' });
      return null;
    },
    [passwordStates, patchPasswordState, store]
  );

  const copyIdentifier = useCallback((identifier: string) => copySecret(identifier), []);

  /** 显示 / 隐藏切换：已显示时直接收起，不再跑解密 */
  const revealPassword = useCallback(
    async (account: AccountType) => {
      const key = passwordStateKey(account);
      const state = passwordStates[key] ?? EMPTY_PASSWORD_STATE;
      if (state.visible) {
        patchPasswordState(key, { visible: false });
        return;
      }

      const value = await loadPassword(account);
      if (value !== null) {
        patchPasswordState(key, { value, visible: true, error: null });
      }
    },
    [passwordStates, loadPassword, patchPasswordState]
  );

  const copyPassword = useCallback(
    (account: AccountType) => {
      guardCopyPassword(async () => {
        const value = await loadPassword(account);
        if (value !== null) {
          await copySecret(value);
        }
      });
    },
    [guardCopyPassword, loadPassword]
  );

  return { copyIdentifier, revealPassword, copyPassword, getPasswordState, copyPasswordConfirmDialog };
};
