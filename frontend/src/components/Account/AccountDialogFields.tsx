import { useMemo, useState } from 'react';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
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
import { AuthorizationList } from '@/components/Account/AuthorizationList.tsx';
import { generatePassword } from '@/lib/vaultCrypto.ts';
import type { AccountAuthorizationType } from '@/lib/types.ts';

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

/** 第四段：备注（加密保存，保留换行） */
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
    hint="恢复方式、安全问题、备用邮箱等；内容加密保存，服务端看不到"
  >
    <Textarea
      id="account-notes"
      rows={4}
      value={values.notes}
      onChange={(event) => onChange('notes', event.target.value)}
      placeholder="如 恢复码放在办公室保险柜"
      disabled={disabled}
    />
  </AccountFormField>
);

/**
 * 第三段：授权关系（PRD §10.2）。
 *
 * 新建与编辑采用不同形态是有意的：授权写接口要求 account_id 必填（后端
 * AccountPayload::requiredAuthorizationAccountId），而新建时 id 要等服务端插入后
 * 才知道。与其在弹窗里自建未提交草稿（前端要维护两份授权状态、保存顺序也变得隐式），
 * 不如保存成功后引导到详情页的「授权关系」区添加——与后端契约一致，逻辑也简单。
 * 编辑态直接复用详情页同一套 AuthorizationList：增 / 改 / 删授权的行为完全一致，
 * 不做第二份实现。
 */
export const AuthorizationFields = ({
  accountId,
  authorizations,
  onRefresh,
}: {
  /** 编辑态的账号 id；null = 新建态（账号尚未落库） */
  accountId: number | null;
  authorizations: AccountAuthorizationType[];
  /** 授权写操作后重拉授权列表（只更新授权，不动弹窗里正在编辑的表单字段） */
  onRefresh: () => Promise<void>;
}) => {
  if (accountId === null) {
    return (
      <div className="text-muted-foreground rounded-md border border-dashed px-3 py-4 text-center text-xs">
        授权关系（站点、站点账号、关联账号）保存成功后，可在详情页「授权关系」区添加
      </div>
    );
  }

  return <AuthorizationList authorizations={authorizations} accountId={accountId} onRefresh={onRefresh} />;
};
