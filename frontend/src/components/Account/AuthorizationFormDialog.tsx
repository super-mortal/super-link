import { useContext, useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { Button } from '@/components/ui/button.tsx';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select.tsx';
import { Spinner } from '@/components/ui/spinner.tsx';
import { AccountFormField } from '@/components/Account/AccountFormField.tsx';
import { LinkedAccountPicker } from '@/components/Account/LinkedAccountPicker.tsx';
import { StoreContext } from '@/store/storeContext.ts';
import type { AccountAuthorizationStatusType, AccountAuthorizationType, AuthorizationInputType } from '@/lib/types.ts';

type AuthorizationFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 来源账号 id：写进 payload，同时用于关联账号下拉排除自身 */
  accountId: number;
  /** 传值即编辑模式（载入该行现值），null 为新增 */
  authorization?: AccountAuthorizationType | null;
  /** 提交成功（store 已按后端 message toast）后由父级关闭弹窗并刷新详情 */
  onSubmitted: () => void | Promise<void>;
};

/** 新增授权内部仍写当天（R50：界面已不展示授权日期；编辑时不传，保留原日期） */
const todayISO = () => {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

/**
 * 新增 / 编辑授权弹窗（PRD §9.8 / §10.3 / §10.4）：站点、站点账号标识、备注、关联账号、状态。
 * 新增与编辑复用同一弹窗——两边的字段与校验完全一致，拆成两个弹窗只会让校验逻辑复制两份。
 *
 * R50：授权日期字段已移除，新增时由服务端 / store 写入当天日期，界面不再出现；
 * R45：关联账号改用「触发按钮 + 选择弹窗」，不再用行内下拉。
 */
export const AuthorizationFormDialog = observer(
  ({ open, onOpenChange, accountId, authorization, onSubmitted }: AuthorizationFormDialogProps) => {
    const store = useContext(StoreContext);
    const isEdit = Boolean(authorization);

    const [service, setService] = useState('');
    const [identifier, setIdentifier] = useState('');
    const [note, setNote] = useState('');
    const [linkedAccountId, setLinkedAccountId] = useState<number | null>(null);
    const [status, setStatus] = useState<AccountAuthorizationStatusType>('active');
    const [serviceError, setServiceError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);

    // 每次打开都按初始值重置：新增回到空表单，编辑载入该行现值
    useEffect(() => {
      if (!open) {
        return;
      }
      setService(authorization?.service ?? '');
      setIdentifier(authorization?.identifier ?? '');
      setNote(authorization?.note ?? '');
      setLinkedAccountId(authorization?.linked_account_id ?? null);
      setStatus(authorization?.status ?? 'active');
      setServiceError(null);
    }, [open, authorization]);

    const handleSubmit = async () => {
      if (submitting) {
        return;
      }
      const trimmedService = service.trim();
      if (!trimmedService) {
        setServiceError('站点不能为空');
        return;
      }

      const payload: AuthorizationInputType = {
        account_id: accountId,
        service: trimmedService,
        identifier: identifier.trim() || null,
        note: note.trim() || null,
        linked_account_id: linkedAccountId,
        status,
        // 新增时显式写当天；编辑时不传，PATCH 语义保留原授权日期（R50）
        ...(authorization ? {} : { granted_at: todayISO() }),
      };

      setSubmitting(true);
      try {
        // 成功 / 失败提示由 runRequest 按后端 message 统一 toast；失败时保持弹窗打开，
        // 用户改完直接重试，不用重新点「添加授权」
        const ok = authorization
          ? await store.updateAuthorization(authorization.id, payload)
          : (await store.createAuthorization(payload)) !== null;
        if (ok) {
          await onSubmitted();
        }
      } finally {
        setSubmitting(false);
      }
    };

    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-[520px]" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle className="text-base">{isEdit ? '编辑授权' : '添加授权'}</DialogTitle>
          </DialogHeader>

          <div className="grid gap-4 sm:grid-cols-2">
            <AccountFormField label="站点" htmlFor="authorization-service" required error={serviceError}>
              <Input
                id="authorization-service"
                value={service}
                onChange={(event) => {
                  setService(event.target.value);
                  setServiceError(null);
                }}
                placeholder="如 X、Notion、Slack"
                autoComplete="off"
                disabled={submitting}
                aria-invalid={serviceError ? true : undefined}
              />
            </AccountFormField>

            <AccountFormField label="站点账号标识" htmlFor="authorization-identifier">
              <Input
                id="authorization-identifier"
                value={identifier}
                onChange={(event) => setIdentifier(event.target.value)}
                placeholder="如 mortal@gmail.com"
                autoComplete="off"
                disabled={submitting}
              />
            </AccountFormField>

            <AccountFormField label="备注" htmlFor="authorization-note" className="sm:col-span-2">
              <Input
                id="authorization-note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="如 用 Google 一键登录"
                autoComplete="off"
                disabled={submitting}
              />
            </AccountFormField>

            <AccountFormField label="关联账号" htmlFor="authorization-linked" className="sm:col-span-2">
              <LinkedAccountPicker
                id="authorization-linked"
                value={linkedAccountId}
                onChange={setLinkedAccountId}
                excludeAccountId={accountId}
                disabled={submitting}
              />
            </AccountFormField>

            <AccountFormField label="状态" htmlFor="authorization-status">
              <Select
                value={status}
                onValueChange={(value) => setStatus(value as AccountAuthorizationStatusType)}
                disabled={submitting}
              >
                <SelectTrigger id="authorization-status" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">生效中</SelectItem>
                  <SelectItem value="revoked">已失效</SelectItem>
                </SelectContent>
              </Select>
            </AccountFormField>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
              取消
            </Button>
            <Button onClick={() => void handleSubmit()} disabled={submitting}>
              {submitting && <Spinner />}
              {submitting ? '保存中…' : '保存'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }
);
