import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { Input } from '@/components/ui/input.tsx';
import { AccountFormField } from '@/components/Account/AccountFormField.tsx';
import { LinkedAccountPicker } from '@/components/Account/LinkedAccountPicker.tsx';
import type { AccountAuthorizationType } from '@/lib/types.ts';

/**
 * 账号弹窗里的授权关系草稿行（R30）：新建 / 编辑共用同一形态，先在本弹窗内编辑，
 * 随「保存账号」一起提交，不再走「新建态只给说明、保存后去详情页添加」的分叉。
 *
 * 每行只保留需求里的四项（站点、站点账号、备注、关联账号）；状态与授权日期不在
 * 弹窗里编辑——日期已从界面移除（R50），编辑已有行时用 PATCH 部分更新，未传的状态
 * 与日期自然保持原值。
 */
export type AuthorizationDraftType = {
  /** 稳定的渲染 key：已有行按授权 id，新增行按递增序号 */
  key: string;
  /** 已有授权的 id；null = 待新建 */
  id: number | null;
  service: string;
  identifier: string;
  note: string;
  linkedAccountId: number | null;
};

export type AuthorizationDraftPatchType = Partial<
  Pick<AuthorizationDraftType, 'service' | 'identifier' | 'note' | 'linkedAccountId'>
>;

/** 新增行的序号：只用于生成 key，不参与提交 */
let draftKeySeed = 0;

export const createEmptyAuthorizationDraft = (): AuthorizationDraftType => ({
  key: `draft-${++draftKeySeed}`,
  id: null,
  service: '',
  identifier: '',
  note: '',
  linkedAccountId: null,
});

export const toAuthorizationDraft = (authorization: AccountAuthorizationType): AuthorizationDraftType => ({
  key: `authorization-${authorization.id}`,
  id: authorization.id,
  service: authorization.service,
  identifier: authorization.identifier ?? '',
  note: authorization.note ?? '',
  linkedAccountId: authorization.linked_account_id ?? null,
});

type AuthorizationDraftListProps = {
  drafts: AuthorizationDraftType[];
  /** 按行 key 保存的就地校验错误（目前只有站点必填） */
  errors: Record<string, string | null>;
  /** 来源账号 id：关联账号候选排除自身；新建态为 null */
  excludeAccountId: number | null;
  disabled: boolean;
  onAdd: () => void;
  onUpdate: (key: string, patch: AuthorizationDraftPatchType) => void;
  onRemove: (key: string) => void;
};

/**
 * 授权关系行内编辑列表：标题行「共 N 条 + 添加一行」+ 逐行卡片 + 底部空态。
 * 只做受控渲染，草稿状态、校验与保存编排都在 AccountDialog。
 */
export const AuthorizationDraftList = ({
  drafts,
  errors,
  excludeAccountId,
  disabled,
  onAdd,
  onUpdate,
  onRemove,
}: AuthorizationDraftListProps) => {
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-muted-foreground text-xs">共 {drafts.length} 条</span>
        <Button type="button" size="sm" variant="outline" onClick={onAdd} disabled={disabled}>
          <Plus className="size-4" />
          添加一行
        </Button>
      </div>

      {drafts.length === 0 ? (
        <p className="text-muted-foreground rounded-md border border-dashed px-3 py-4 text-center text-xs">
          还没有授权记录，可点「添加一行」补充
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {drafts.map((draft, index) => (
            <div key={draft.key} className="flex flex-col gap-3 rounded-lg border p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground text-xs">授权 {index + 1}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="text-muted-foreground hover:text-destructive size-7"
                  onClick={() => onRemove(draft.key)}
                  disabled={disabled}
                  aria-label="删除这一行"
                  title="删除这一行"
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <AccountFormField
                  label="站点"
                  htmlFor={`${draft.key}-service`}
                  required
                  error={errors[draft.key] ?? null}
                >
                  <Input
                    id={`${draft.key}-service`}
                    value={draft.service}
                    onChange={(event) => onUpdate(draft.key, { service: event.target.value })}
                    placeholder="如 X、Notion、Slack"
                    autoComplete="off"
                    maxLength={120}
                    disabled={disabled}
                    aria-invalid={errors[draft.key] ? true : undefined}
                  />
                </AccountFormField>

                <AccountFormField label="站点账号" htmlFor={`${draft.key}-identifier`}>
                  <Input
                    id={`${draft.key}-identifier`}
                    value={draft.identifier}
                    onChange={(event) => onUpdate(draft.key, { identifier: event.target.value })}
                    placeholder="如 mortal@gmail.com"
                    autoComplete="off"
                    maxLength={190}
                    disabled={disabled}
                  />
                </AccountFormField>

                <AccountFormField label="备注" htmlFor={`${draft.key}-note`} className="sm:col-span-2">
                  <Input
                    id={`${draft.key}-note`}
                    value={draft.note}
                    onChange={(event) => onUpdate(draft.key, { note: event.target.value })}
                    placeholder="如 用 Google 一键登录"
                    autoComplete="off"
                    maxLength={2000}
                    disabled={disabled}
                  />
                </AccountFormField>

                <AccountFormField label="关联账号" htmlFor={`${draft.key}-linked`} className="sm:col-span-2">
                  <LinkedAccountPicker
                    id={`${draft.key}-linked`}
                    value={draft.linkedAccountId}
                    onChange={(accountId) => onUpdate(draft.key, { linkedAccountId: accountId })}
                    excludeAccountId={excludeAccountId}
                    disabled={disabled}
                  />
                </AccountFormField>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
