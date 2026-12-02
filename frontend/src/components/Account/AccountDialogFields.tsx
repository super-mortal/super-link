import { useMemo, useState } from 'react';
import { Eye, EyeOff, KeyRound, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Textarea } from '@/components/ui/textarea.tsx';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox.tsx';
import { AccountFormField } from '@/components/Account/AccountFormField.tsx';
import { generatePassword } from '@/lib/vaultCrypto.ts';
import {
  MAX_OTHER_CREDENTIALS,
  MAX_OTHER_LABEL_LENGTH,
  MAX_OTHER_VALUE_LENGTH,
  type OtherCredentialDraftType,
} from '@/lib/accountOther.ts';

/**
 * 账号弹窗（AccountDialog）的四段表单字段（PRD §10.2）。
 * 与弹窗逻辑拆开：这一文件只做受控渲染，状态、校验、加解密都在 AccountDialog。
 */

/** 弹窗表单的可编辑字段；编辑态的初始值快照由弹窗另行持有，用于「只提交改动的字段」 */
export type AccountFormValuesType = {
  name: string;
  platform: string;
  identifier: string;
  loginUrl: string;
  password: string;
  totpSecret: string;
  notes: string;
};

/** 就地显示的字段级错误（本地校验，PRD §8.3：不弹统一「操作失败」） */
export type AccountFormErrorsType = {
  name: string | null;
  platform: string | null;
  identifier: string | null;
  totp: string | null;
};

/** 长度上限与后端 AccountPayload 保持一致，前端先拦，少一次无效请求 */
export const MAX_PLATFORM_LENGTH = 40;
export const MAX_IDENTIFIER_LENGTH = 190;

/** Base32 宽松校验：去空格与结尾 `=` 后仅允许 A-Z 与 2-7（RFC 4648 字母表；大小写都收，base32Decode 会统一转大写） */
export const BASE32_PATTERN = /^[A-Z2-7]+$/i;

/**
 * 字段更新签名：表单纯文本字段，键与取值都是字符串，用普通函数签名即可（无需泛型）。
 * 弹窗统一经 setForm 合并，字段组件不直接持有状态。
 */
export type FieldKeyType = keyof AccountFormValuesType;
export type ChangeHandlerType = (key: FieldKeyType, value: string) => void;

/**
 * 平台字段：自由输入 + 已有平台候选（refinements.md §3）。
 *
 * Combobox 只承担「补全建议」：输入框文本直接与表单同步，提交值始终是输入框里的
 * 平台名（任意文本都能保存），点选候选只是把它替换成该平台名。
 * 不用原生 <datalist>：它的下拉面板无法跟随主题、尺寸与 ui/select 同口径，故复用
 * 已有的 ui/combobox 原语（@base-ui/react，不新增依赖）。
 *
 * R25：`value` 与 `inputValue` 同时受控。只控 inputValue 时，关闭弹层会让 base-ui
 * 按「选中项为空」把输入框回写成空串，自定义平台因此丢失。
 * R44：`filteredItems` 受控——刚展开（typedQuery 为 null）时给出全部候选，只有用户
 * 真正输入后才按关键字过滤；否则 base-ui 在 queryChangedAfterOpen 之后会继续按输入框
 * 现值过滤，导致「点了箭头只看到当前平台一项」。
 */
const PlatformCombobox = ({
  id,
  value,
  options,
  onChange,
  disabled,
  invalid,
}: {
  id: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
  disabled: boolean;
  invalid: boolean;
}) => {
  /** null = 本轮展开尚未输入（展示全部候选）；用户输入后为当前关键字 */
  const [typedQuery, setTypedQuery] = useState<string | null>(null);

  const filteredOptions = useMemo(() => {
    const keyword = typedQuery?.trim().toLowerCase();
    if (!keyword) {
      return options;
    }
    return options.filter((option) => option.toLowerCase().includes(keyword));
  }, [options, typedQuery]);

  return (
    <Combobox
      modal
      items={options}
      filteredItems={filteredOptions}
      value={value}
      onValueChange={(next) => onChange(next ?? '')}
      inputValue={value}
      onInputValueChange={(next, details) => {
        // 只有真实输入才切换为过滤态；点选候补 / 程序回填不清空「展示全部」的意图
        if (details.reason === 'input-change' || details.reason === 'input-clear') {
          setTypedQuery(next);
        }
        onChange(next);
      }}
      onOpenChange={(open) => {
        if (open) {
          setTypedQuery(null);
        }
      }}
      autoHighlight
    >
      <ComboboxInput
        id={id}
        className="w-full"
        placeholder="如 GitHub、Google"
        autoComplete="off"
        disabled={disabled}
        showClear={false}
        aria-invalid={invalid ? true : undefined}
      />
      {/* 面板宽度对齐输入框（与 SelectContent 同宽），offset 取 4px 贴近 Select 的 popper 间距 */}
      <ComboboxContent sideOffset={4} className="w-(--anchor-width) min-w-(--anchor-width)">
        <ComboboxList>
          {(item: string) => (
            <ComboboxItem key={item} value={item}>
              {item}
            </ComboboxItem>
          )}
        </ComboboxList>
        <ComboboxEmpty>可直接输入平台名称</ComboboxEmpty>
      </ComboboxContent>
    </Combobox>
  );
};

/** 第一段：基础信息（PRD §10.2；R39：账号标识与密码同排） */
export const BasicInfoFields = ({
  values,
  onChange,
  errors,
  platformOptions,
  disabled,
}: {
  values: AccountFormValuesType;
  onChange: ChangeHandlerType;
  errors: AccountFormErrorsType;
  /** 平台建议值：来自列表里已出现的平台（去重排序），仅作提示不构成枚举 */
  platformOptions: string[];
  disabled: boolean;
}) => {
  // 明文切换状态只在本段存活：弹窗关闭即卸载，重开自动回到掩码态（PRD §7.4 / R37）
  const [passwordVisible, setPasswordVisible] = useState(false);

  const handleGenerate = () => {
    // 生成后立即展开明文：用户需要看见刚生成的密码才能抄录 / 确认
    onChange('password', generatePassword(20));
    setPasswordVisible(true);
  };

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <AccountFormField label="显示名称" htmlFor="account-name" required error={errors.name}>
        <Input
          id="account-name"
          value={values.name}
          onChange={(event) => onChange('name', event.target.value)}
          placeholder="如 GitHub 主账号"
          autoComplete="off"
          disabled={disabled}
          aria-invalid={errors.name ? true : undefined}
        />
      </AccountFormField>

      <AccountFormField
        label="平台"
        htmlFor="account-platform"
        required
        error={errors.platform}
        hint={platformOptions.length > 0 ? '可输入新平台，也可从建议值选择' : '暂无已有平台，可直接输入'}
      >
        <PlatformCombobox
          id="account-platform"
          value={values.platform}
          options={platformOptions}
          onChange={(value) => onChange('platform', value)}
          disabled={disabled}
          invalid={Boolean(errors.platform)}
        />
      </AccountFormField>

      <AccountFormField label="账号标识" htmlFor="account-identifier" required error={errors.identifier}>
        <Input
          id="account-identifier"
          value={values.identifier}
          onChange={(event) => onChange('identifier', event.target.value)}
          placeholder="如 mortal@gmail.com"
          autoComplete="off"
          disabled={disabled}
          aria-invalid={errors.identifier ? true : undefined}
        />
      </AccountFormField>

      <AccountFormField label="密码" htmlFor="account-password" hint="可为空，如通过第三方登录的账号不需要存密码">
        <div className="flex items-center gap-1.5">
          <Input
            id="account-password"
            type={passwordVisible ? 'text' : 'password'}
            value={values.password}
            onChange={(event) => onChange('password', event.target.value)}
            placeholder="输入或生成一个强密码"
            // new-password：避免浏览器把已存密码自动填进来，掩盖用户真实输入
            autoComplete="new-password"
            disabled={disabled}
            className="min-w-0 flex-1 font-mono"
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="shrink-0"
            onClick={() => setPasswordVisible((visible) => !visible)}
            disabled={disabled}
            title={passwordVisible ? '隐藏密码' : '显示密码'}
            aria-label={passwordVisible ? '隐藏密码' : '显示密码'}
          >
            {passwordVisible ? <EyeOff /> : <Eye />}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="shrink-0"
            onClick={handleGenerate}
            disabled={disabled}
            title="生成 20 位强密码"
            aria-label="生成 20 位强密码"
          >
            <KeyRound />
          </Button>
        </div>
      </AccountFormField>

      <AccountFormField label="登录地址" htmlFor="account-login-url" className="sm:col-span-2">
        <Input
          id="account-login-url"
          value={values.loginUrl}
          onChange={(event) => onChange('loginUrl', event.target.value)}
          placeholder="如 https://github.com/login"
          autoComplete="off"
          disabled={disabled}
        />
      </AccountFormField>
    </div>
  );
};

/**
 * 第二段：两步验证（PRD §10.2）。
 *
 * R36：issuer 不再单独填写，保存时固定取平台名（见 AccountDialog.buildTotpPayload）；
 * R37：secret 默认掩码，右侧「显示 / 隐藏」切换，保持等宽字体便于核对 Base32。
 */
export const TotpFields = ({
  values,
  onChange,
  errors,
  disabled,
}: {
  values: AccountFormValuesType;
  onChange: ChangeHandlerType;
  errors: AccountFormErrorsType;
  disabled: boolean;
}) => {
  // 与密码同一口径：明文只在本次弹窗存活，关闭即卸载回掩码
  const [secretVisible, setSecretVisible] = useState(false);

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <AccountFormField
        label="TOTP Secret"
        htmlFor="account-totp-secret"
        className="sm:col-span-2"
        error={errors.totp}
        hint="Base32 密钥，留空表示不开启两步验证"
      >
        <div className="flex items-center gap-1.5">
          <Input
            id="account-totp-secret"
            type={secretVisible ? 'text' : 'password'}
            value={values.totpSecret}
            onChange={(event) => onChange('totpSecret', event.target.value)}
            placeholder="如 JBSWY3DPEHPK3PXP"
            autoComplete="off"
            disabled={disabled}
            className="min-w-0 flex-1 font-mono"
            aria-invalid={errors.totp ? true : undefined}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shrink-0"
            onClick={() => setSecretVisible((visible) => !visible)}
            disabled={disabled}
          >
            {secretVisible ? '隐藏' : '显示'}
          </Button>
        </div>
      </AccountFormField>
    </div>
  );
};

/** 第四段：备注（明文保存，保留换行） */
export const NotesField = ({
  values,
  onChange,
  disabled,
}: {
  values: AccountFormValuesType;
  onChange: ChangeHandlerType;
  disabled: boolean;
}) => (
  <AccountFormField
    label="备注"
    htmlFor="account-notes"
    hint="恢复方式、安全问题、备用邮箱等；备注以明文保存在本地数据库"
  >
    <Textarea
      id="account-notes"
      rows={4}
      maxLength={2000}
      value={values.notes}
      onChange={(event) => onChange('notes', event.target.value)}
      placeholder="如 恢复码放在办公室保险柜"
      disabled={disabled}
    />
  </AccountFormField>
);

export type OtherCredentialDraftPatchType = Partial<Pick<OtherCredentialDraftType, 'label' | 'value'>>;

/**
 * 「其他」凭据行内编辑列表（R89）：新建与编辑账号共用，随「保存账号」一起提交。
 * 只做受控渲染，草稿状态、校验与加密都在 AccountDialog。
 */
export const OtherCredentialsFields = ({
  drafts,
  errors,
  disabled,
  onAdd,
  onUpdate,
  onRemove,
}: {
  drafts: OtherCredentialDraftType[];
  /** 按行 key 保存的就地校验错误（标签 / 内容必填与长度） */
  errors: Record<string, string | null>;
  disabled: boolean;
  onAdd: () => void;
  onUpdate: (key: string, patch: OtherCredentialDraftPatchType) => void;
  onRemove: (key: string) => void;
}) => (
  <div className="flex flex-col gap-2.5">
    <div className="flex items-center justify-between gap-2">
      <span className="text-muted-foreground text-xs">
        共 {drafts.length} / {MAX_OTHER_CREDENTIALS} 条
      </span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onAdd}
        disabled={disabled || drafts.length >= MAX_OTHER_CREDENTIALS}
      >
        <Plus />
        添加
      </Button>
    </div>

    {drafts.length === 0 ? (
      <p className="text-muted-foreground text-xs">还没有其他凭据，可添加 API Key、恢复码、PIN 等。</p>
    ) : null}

    {drafts.map((draft) => (
      <div key={draft.key} className="flex flex-col gap-2 rounded-md border p-2.5 sm:flex-row sm:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row">
          <Input
            value={draft.label}
            onChange={(event) => onUpdate(draft.key, { label: event.target.value })}
            maxLength={MAX_OTHER_LABEL_LENGTH}
            placeholder="标签，如 API Key"
            aria-label="其他凭据标签"
            aria-invalid={errors[draft.key] ? true : undefined}
            disabled={disabled}
            className="sm:w-44"
          />
          <Input
            value={draft.value}
            onChange={(event) => onUpdate(draft.key, { value: event.target.value })}
            maxLength={MAX_OTHER_VALUE_LENGTH}
            placeholder="内容，如 API Key、恢复码、PIN"
            aria-label="其他凭据内容"
            disabled={disabled}
            className="min-w-0 flex-1"
          />
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-muted-foreground hover:text-destructive size-8 shrink-0"
          onClick={() => onRemove(draft.key)}
          disabled={disabled}
          aria-label="删除其他凭据"
        >
          <Trash2 />
        </Button>
        {errors[draft.key] ? <p className="text-destructive text-xs sm:basis-full">{errors[draft.key]}</p> : null}
      </div>
    ))}

    <p className="text-muted-foreground text-xs">
      标签可重复（建议区分）；最多 {MAX_OTHER_CREDENTIALS} 条，标签 ≤ {MAX_OTHER_LABEL_LENGTH} 字、内容 ≤{' '}
      {MAX_OTHER_VALUE_LENGTH} 字
    </p>
  </div>
);
