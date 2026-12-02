import { useContext, useEffect } from 'react';
import type { mainStore as MainStoreInstance } from '@/store/mainStore.ts';
import { StoreContext } from '@/store/storeContext.ts';
import { buildAad, decryptField } from '@/lib/vaultCrypto.ts';
import { getDek, getUnlockedAt } from '@/lib/vaultSession.ts';

/**
 * 旧加密备注一次性迁移（refinements-v0.1.4-1 R88）。
 *
 * 背景：R88 前备注存在 notes_ct / notes_iv 密文列；现在备注改为明文 notes 列。
 * 服务端没有 DEK 无法迁移，只能在账号库解锁后由前端完成：
 * 拉全量账号 → 逐条用 DEK 解密旧备注 → PATCH 明文 notes → 后端顺带清空历史密文列。
 *
 * 约束：
 * - 只在解锁态执行（组件本身只在解锁后挂载，这里再确认一次 DEK 存在）；
 * - 每个解锁会话只尝试一轮，失败项保留密文，界面显示「备注待迁移」，下次解锁重试；
 * - 迁移结果不写日志、不 toast，避免把备注明文带出内存；
 * - 幂等：已迁移的账号没有 notes 密文，直接跳过；重复执行不会覆盖用户新写的明文
 *   （有密文的账号必然是尚未迁移的旧数据）。
 */

/** 上一次已尝试迁移的解锁时间戳：同一会话不重复跑，重新解锁后允许重试 */
let migratedUnlockAt: number | null = null;
let migrationInFlight = false;

const migrateLegacyNotes = async (store: typeof MainStoreInstance): Promise<void> => {
  const dek = getDek();
  if (!dek) {
    return;
  }

  const accounts = await store.fetchAccountsForNotesMigration();
  if (!accounts) {
    return;
  }

  let migratedAny = false;

  for (const account of accounts) {
    const cipher = account.secrets?.notes;
    if (!cipher?.ct || !cipher?.iv) {
      continue;
    }

    let noteToWrite: string;

    if ((account.notes ?? '').trim() !== '') {
      // 已有明文（极端情况下明文与密文并存）：直接写回明文清掉历史密文，不覆盖用户可见内容
      noteToWrite = account.notes as string;
    } else {
      try {
        noteToWrite = await decryptField(dek, cipher.ct, cipher.iv, buildAad(account.id, 'notes'));
      } catch {
        // 解密失败：保留密文（不静默丢失、不覆盖为空），界面显示「备注待迁移」
        continue;
      }
    }

    if (await store.migrateAccountNote(account.id, noteToWrite)) {
      migratedAny = true;
    }
  }

  if (migratedAny) {
    // 刷新当前筛选条件下的列表，让「备注待迁移」立即变为明文
    await store.fetchAccounts(store.accountListParams);
  }
};

export const useVaultNotesMigration = () => {
  const store = useContext(StoreContext);

  useEffect(() => {
    if (!store) {
      return;
    }

    const unlockedAt = getUnlockedAt();
    if (unlockedAt === null || migrationInFlight || migratedUnlockAt === unlockedAt) {
      return;
    }

    migrationInFlight = true;
    migratedUnlockAt = unlockedAt;

    void migrateLegacyNotes(store).finally(() => {
      migrationInFlight = false;
    });
  }, [store]);
};
