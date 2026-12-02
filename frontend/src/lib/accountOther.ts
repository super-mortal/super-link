/**
 * 「其他」凭据的共用纯函数与常量（refinements-v0.1.4-1 R89）。
 *
 * 存储形态：整组 `[{ label, value }]` 序列化成 JSON 后整体加密到 `other_ct` / `other_iv`，
 * AAD 固定 `v1|account:{id}|field:other`。详情显示、编辑弹窗、列表解密链路都复用这里，
 * 避免三处各写一份限制与 JSON 解析。
 */

import { buildAad, encryptField } from '@/lib/vaultCrypto.ts';
import { getDek } from '@/lib/vaultSession.ts';
import type { AccountOtherCredentialType, VaultSecretField } from '@/lib/types.ts';

/** 条数与单条长度上限（R89） */
export const MAX_OTHER_CREDENTIALS = 20;
export const MAX_OTHER_LABEL_LENGTH = 50;
export const MAX_OTHER_VALUE_LENGTH = 500;

/** 编辑弹窗内的行草稿：key 只用于渲染与就地错误定位 */
export type OtherCredentialDraftType = {
  key: string;
  label: string;
  value: string;
};

let otherDraftKeySeed = 0;

export const createEmptyOtherDraft = (): OtherCredentialDraftType => ({
  key: `other-draft-${++otherDraftKeySeed}`,
  label: '',
  value: '',
});

export const toOtherDraft = (credential: AccountOtherCredentialType): OtherCredentialDraftType => ({
  key: `other-draft-${++otherDraftKeySeed}`,
  label: credential.label,
  value: credential.value,
});

/** 草稿 → 提交用的明文数组（去首尾空白，丢弃空行） */
export const otherDraftsToCredentials = (drafts: OtherCredentialDraftType[]): AccountOtherCredentialType[] =>
  drafts
    .map((draft) => ({ label: draft.label.trim(), value: draft.value.trim() }))
    .filter((credential) => credential.label !== '' && credential.value !== '');

const normalizeCredential = (raw: unknown): AccountOtherCredentialType | null => {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const record = raw as Record<string, unknown>;
  if (typeof record.label !== 'string' || typeof record.value !== 'string') {
    return null;
  }
  const label = record.label.trim();
  const value = record.value.trim();
  if (label === '' || value === '') {
    return null;
  }
  return {
    label: label.slice(0, MAX_OTHER_LABEL_LENGTH),
    value: value.slice(0, MAX_OTHER_VALUE_LENGTH),
  };
};

/** 解析解密后的 JSON；结构非法时抛错，由调用方按「无法解密」处理 */
export const parseOtherCredentials = (plaintext: string): AccountOtherCredentialType[] => {
  const parsed: unknown = JSON.parse(plaintext);
  if (!Array.isArray(parsed)) {
    throw new Error('其他凭据载荷不是数组');
  }
  return parsed
    .map(normalizeCredential)
    .filter((credential): credential is AccountOtherCredentialType => credential !== null)
    .slice(0, MAX_OTHER_CREDENTIALS);
};

/**
 * 加密整组其他凭据。空数组由调用方显式传 null 清空密文，这里只负责非空内容。
 * 未解锁时抛错，调用方需先判断 / 提示，不静默失败。
 */
export const encryptOtherCredentials = async (
  accountId: number,
  credentials: AccountOtherCredentialType[]
): Promise<VaultSecretField> => {
  const dek = getDek();
  if (!dek) {
    throw new Error('请先解锁账号库');
  }
  return encryptField(dek, JSON.stringify(credentials), buildAad(accountId, 'other'));
};
