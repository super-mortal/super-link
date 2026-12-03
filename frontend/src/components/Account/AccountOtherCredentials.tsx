import { useContext, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog.tsx';
import { Button } from '@/components/ui/button.tsx';
import { Input } from '@/components/ui/input.tsx';
import { CopySecretButton, PasswordMask, RevealSecretButton } from '@/components/Account/SecretButtons.tsx';
import {
  MAX_OTHER_CREDENTIALS,
  MAX_OTHER_LABEL_LENGTH,
  MAX_OTHER_VALUE_LENGTH,
  encryptOtherCredentials,
} from '@/lib/accountOther.ts';
import { copySecret } from '@/lib/copySecret.ts';
import { invalidateAccountSecrets } from '@/lib/vaultSession.ts';
import { StoreContext } from '@/store/storeContext.ts';
import type { AccountOtherCredentialType } from '@/lib/types.ts';

type AccountOtherCredentialsProps = {
  accountId: number;
  /** 已解密的整组其他凭据；null 表示没有密文或尚未加载 */
  other: AccountOtherCredentialType[] | null;
  pending: boolean;
  error: string | null;
  /** 保存成功：重拉详情，刷新 updated_at 与密文 */
  onSaved: () => void | Promise<void>;
};

/** 单条其他凭据：默认掩码，显示 / 复制 / 删除都在行内（R89） */
const OtherCredentialRow = ({
  credential,
  disabled,
  onDelete,
}: {
  credential: AccountOtherCredentialType;
  disabled: boolean;
  onDelete: () => void;
}) => {
  // 用「已显示的内容」而不是布尔值记录状态：删除上一行后组件实例可能被复用，
  // 内容变化时自动回到掩码，避免把下一行的明文直接露出来。
  const [revealedValue, setRevealedValue] = useState<string | null>(null);
  const revealed = revealedValue === credential.value;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="text-muted-foreground w-20 shrink-0 truncate text-[13px]" title={credential.label}>
        {credential.label}
      </span>
      {revealed ? (
        <span className="min-w-0 flex-1 font-mono text-[13px] break-all">{credential.value}</span>
      ) : (
        <PasswordMask />
      )}
      <div className="ml-auto flex items-center gap-1">
        <RevealSecretButton
          revealed={revealed}
          onReveal={() => setRevealedValue(revealed ? null : credential.value)}
          label={revealed ? '隐藏其他凭据' : '显示其他凭据'}
        />
        <CopySecretButton onCopy={() => void copySecret(credential.value)} label={`复制${credential.label}`} />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-muted-foreground hover:text-destructive size-7"
          onClick={onDelete}
          disabled={disabled}
          title="删除其他凭据"
          aria-label={`删除${credential.label}`}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
};

/**
 * 详情「凭据」卡里的「其他」区块（refinements-v0.1.4-1 R89）。
 *
 * 支持添加 / 显示 / 复制 / 删除自定义凭据（API Key、恢复码、PIN 等）；整组内容
 * 以 JSON 数组加密存 `other_ct` / `other_iv`，服务端只存密文。卡片 / 列表不展示
 * 该区块（只出现在详情与编辑弹窗）。
 */
export const AccountOtherCredentials = ({
  accountId,
  other,
  pending,
  error,
  onSaved,
}: AccountOtherCredentialsProps) => {
  const store = useContext(StoreContext);
  const [label, setLabel] = useState('');
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  /** 是否展开新增表单：空态只显示「暂无 + 添加」，避免详情页常驻一排输入框 */
  const [adding, setAdding] = useState(false);
  /** 待删除条目的下标：null 表示没有待确认的删除 */
  const [pendingDelete, setPendingDelete] = useState<number | null>(null);

  const items = other ?? [];
  const disabled = saving || pending;

  const persist = async (next: AccountOtherCredentialType[], successMessage: string): Promise<boolean> => {
    if (saving) {
      return false;
    }
    setSaving(true);
    try {
      // 空数组用 null 清空密文列，避免留下「有密文但内容为空」的状态
      const cipher = next.length > 0 ? await encryptOtherCredentials(accountId, next) : null;
      const ok = await store.updateAccount(accountId, { secrets: { other: cipher } }, true);
      if (!ok) {
        return false;
      }
      // 保存成功即失效该账号的解密缓存：详情随后的 loadOther 会按新密文重新解密，
      // 不依赖 60 秒 TTL 过期，也不会短暂展示旧列表
      invalidateAccountSecrets(accountId);
      await onSaved();
      toast(successMessage, { position: 'top-center' });
      return true;
    } catch (saveError) {
      toast.error(saveError instanceof Error ? saveError.message : '其他凭据保存失败，请重试', {
        position: 'top-center',
      });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleAdd = async () => {
    const trimmedLabel = label.trim();
    const trimmedValue = value.trim();

    if (trimmedLabel === '') {
      toast.error('其他凭据的标签不能为空', { position: 'top-center' });
      return;
    }
    if (trimmedLabel.length > MAX_OTHER_LABEL_LENGTH) {
      toast.error(`标签不能超过 ${MAX_OTHER_LABEL_LENGTH} 个字符`, { position: 'top-center' });
      return;
    }
    if (trimmedValue === '') {
      toast.error('其他凭据的内容不能为空', { position: 'top-center' });
      return;
    }
    if (trimmedValue.length > MAX_OTHER_VALUE_LENGTH) {
      toast.error(`内容不能超过 ${MAX_OTHER_VALUE_LENGTH} 个字符`, { position: 'top-center' });
      return;
    }
    if (items.length >= MAX_OTHER_CREDENTIALS) {
      toast.error(`最多保存 ${MAX_OTHER_CREDENTIALS} 条其他凭据`, { position: 'top-center' });
      return;
    }

    const saved = await persist([...items, { label: trimmedLabel, value: trimmedValue }], '其他凭据已添加');
    if (saved) {
      setLabel('');
      setValue('');
      setAdding(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (pendingDelete === null) {
      return;
    }
    const next = items.filter((_, index) => index !== pendingDelete);
    const saved = await persist(next, '其他凭据已删除');
    if (saved) {
      setPendingDelete(null);
    }
  };

  const deletingItem = pendingDelete !== null ? items[pendingDelete] : null;

  return (
    <div className="flex flex-col gap-2">
      {pending ? <span className="text-muted-foreground text-xs">解密中…</span> : null}
      {error ? <p className="text-destructive text-xs">{error}</p> : null}

      {items.length > 0 ? (
        <div className="flex flex-col gap-2">
          {items.map((credential, index) => (
            <OtherCredentialRow
              key={`${index}-${credential.label}`}
              credential={credential}
              disabled={disabled}
              onDelete={() => setPendingDelete(index)}
            />
          ))}
        </div>
      ) : !pending && !error && !adding ? (
        <span className="text-muted-foreground text-[13px]">暂无</span>
      ) : null}

      {adding ? (
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(event) => {
            event.preventDefault();
            void handleAdd();
          }}
        >
          <Input
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            maxLength={MAX_OTHER_LABEL_LENGTH}
            placeholder="标签，如 API Key"
            aria-label="其他凭据标签"
            disabled={disabled}
            className="sm:w-44"
          />
          <Input
            value={value}
            onChange={(event) => setValue(event.target.value)}
            maxLength={MAX_OTHER_VALUE_LENGTH}
            placeholder="内容，如 API Key、恢复码、PIN"
            aria-label="其他凭据内容"
            disabled={disabled}
            className="min-w-0 flex-1"
          />
          <div className="flex shrink-0 gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled}
              onClick={() => {
                setAdding(false);
                setLabel('');
                setValue('');
              }}
            >
              取消
            </Button>
            <Button type="submit" size="sm" disabled={disabled}>
              保存
            </Button>
          </div>
        </form>
      ) : !pending && items.length < MAX_OTHER_CREDENTIALS ? (
        <div className="flex justify-end">
          <Button type="button" variant="outline" size="sm" onClick={() => setAdding(true)} disabled={disabled}>
            <Plus />
            添加
          </Button>
        </div>
      ) : null}

      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open && !saving) {
            setPendingDelete(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除其他凭据</AlertDialogTitle>
            <AlertDialogDescription>
              将删除「{deletingItem?.label ?? ''}」及其内容，此操作无法撤销。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                void handleConfirmDelete();
              }}
              disabled={saving}
            >
              {saving ? '删除中…' : '删除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
