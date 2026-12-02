import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { observer } from 'mobx-react-lite';
import { toast } from 'sonner';
import { FileText, KeyRound, ListPlus, Share2, User } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog.tsx';
import { Spinner } from '@/components/ui/spinner.tsx';
import {
  BASE32_PATTERN,
  BasicInfoFields,
  MAX_IDENTIFIER_LENGTH,
  MAX_PLATFORM_LENGTH,
  NotesField,
  OtherCredentialsFields,
  TotpFields,
  type AccountFormErrorsType,
  type AccountFormValuesType,
  type ChangeHandlerType,
  type OtherCredentialDraftPatchType,
} from '@/components/Account/AccountDialogFields.tsx';
import {
  AuthorizationDraftList,
  createEmptyAuthorizationDraft,
  toAuthorizationDraft,
  type AuthorizationDraftPatchType,
  type AuthorizationDraftType,
} from '@/components/Account/AuthorizationDraftList.tsx';
import { StoreContext } from '@/store/storeContext.ts';
import { platformLoginUrl } from '@/lib/accountFormat.ts';
import {
  MAX_OTHER_CREDENTIALS,
  MAX_OTHER_LABEL_LENGTH,
  MAX_OTHER_VALUE_LENGTH,
  createEmptyOtherDraft,
  otherDraftsToCredentials,
  parseOtherCredentials,
  toOtherDraft,
  type OtherCredentialDraftType,
} from '@/lib/accountOther.ts';
import { buildAad, decryptField, encryptField } from '@/lib/vaultCrypto.ts';
import { getDek, invalidateAccountSecrets } from '@/lib/vaultSession.ts';
import type {
  AccountDetailType,
  AccountOtherCredentialType,
  AccountSecretsType,
  TotpPayloadType,
} from '@/lib/types.ts';

/**
 * 添加 / 编辑账号弹窗（PRD §10.2 / §10.3 / §9.7）：四段表单（基础信息 / 两步验证 /
 * 授权关系 / 备注），新建与编辑复用同一弹窗——两边字段与校验完全一致，拆成两个弹窗
 * 只会让校验与密文契约复制两份。
 *
 * 密文契约（与后端 AccountPayload 对齐）：
 * - 服务端只搬运 {ct, iv}，不参与加解密；AAD 由前端按 `v1|account:{id}|field:{...}` 构造，
 *   因此**新建时 id 未知，必须先插元数据再按真实 id 加密补一次 secrets**（PATCH）；
 * - PATCH 语义：secrets 里键不存在的字段保持原值，显式 null 表示清空；
 * - 只有真的提交了新密码密文，后端才会刷新 password_updated_at（AccountsUpdateController），
 *   所以「没改密码就不提交密码密文」直接决定「上次改密」日期是否正确（PRD §10.3）。
 *
 * R51：账号库不再有分组概念，提交的元数据里不再带 group_id（编辑时后端保留原值）。
 */

/**
 * 账号弹窗控制器：列表页（工具栏 / 空态 / 三种布局的操作菜单）经 context 打开弹窗，
 * 避免把 openEdit 一路透传进共享的 moduleColumns / ModuleCardActions。
 * 账号库以外的页面不提供该 context（取到 null），那里的账号分支菜单本就不会渲染。
 */
export type AccountDialogControllerType = {
  openCreate: () => void;
  openEdit: (accountId: number) => void;
};

export const AccountDialogContext = createContext<AccountDialogControllerType | null>(null);

type AccountDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 编辑态的账号 id；null = 新建 */
  accountId?: number | null;
  /** 编辑态已加载的详情（详情页打开时传入可避免重复请求）；未传则按 accountId 现场拉取 */
  initialDetail?: AccountDetailType | null;
  /** 保存成功后的回调（详情页用它重拉详情；列表页无需传，store 已按当前条件刷新列表） */
  onSaved?: () => void | Promise<void>;
};

const EMPTY_FORM: AccountFormValuesType = {
  name: '',
  platform: '',
  identifier: '',
  loginUrl: '',
  password: '',
  totpSecret: '',
  notes: '',
};

const EMPTY_ERRORS: AccountFormErrorsType = { name: null, platform: null, identifier: null, totp: null };

/** 编辑态的初始值快照：只有真正改过的字段才进 PATCH 的 secrets（见 buildEditSecrets） */
type InitialValuesType = {
  password: string;
  totpSecret: string;
  /** 平台初始值：TOTP issuer 固定取平台名（R36），平台变化需要按新 issuer 重加密 */
  platform: string;
  /** TOTP 载荷里的 account 段不进表单，重加密时原样带回，避免用户改个 secret 把它弄丢 */
  totpAccount: string | null;
  notes: string;
  /** 「其他」凭据的初始明文快照（JSON），只有真正改动才提交新密文 */
  other: string;
};

/** 归一化用户输入的 Base32 secret：去空白与结尾 `=`，保存统一形态便于详情页直接参与计算 */
const normalizeSecret = (value: string): string => value.replace(/\s+/g, '').replace(/=+$/, '');

/** 本地当天日期（YYYY-MM-DD）：新增授权内部仍写当天（R50：界面不再展示授权日期） */
const todayISO = () => {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

/** 弹窗分段标题（PRD §10.2 四段表单，R30：标题带图标） */
const DialogSection = ({
  icon,
  title,
  hint,
  children,
}: {
  icon: ReactNode;
  title: string;
  hint?: string;
  children: ReactNode;
}) => (
  <section className="flex flex-col gap-2.5">
    <div className="flex flex-wrap items-center gap-x-2">
      <span className="text-muted-foreground [&_svg]:size-4">{icon}</span>
      <h3 className="text-[13px] font-semibold">{title}</h3>
      {hint ? <span className="text-muted-foreground text-xs">{hint}</span> : null}
    </div>
    {children}
  </section>
);

export const AccountDialog = observer(
  ({ open, onOpenChange, accountId = null, initialDetail = null, onSaved }: AccountDialogProps) => {
    const store = useContext(StoreContext);
    const isEdit = accountId !== null;

    const [form, setForm] = useState<AccountFormValuesType>(EMPTY_FORM);
    const [errors, setErrors] = useState<AccountFormErrorsType>(EMPTY_ERRORS);
    /** 编辑态载入详情 + 解密中的遮罩 */
    const [loading, setLoading] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    /** 解密失败的分段警告：字段留空可重填，不阻断打开（PRD §10.6 文案） */
    const [decryptWarning, setDecryptWarning] = useState<string | null>(null);
    /**
     * 旧加密备注未能解密（R88）：保存时若用户没动备注，就不提交 notes，
     * 避免用空串覆盖并清掉仍可恢复的旧密文。
     */
    const [notesMigrationPending, setNotesMigrationPending] = useState(false);
    const [initial, setInitial] = useState<InitialValuesType | null>(null);
    /** 授权关系草稿：新建与编辑共用，随「保存账号」一起提交（R30） */
    const [authorizationDrafts, setAuthorizationDrafts] = useState<AuthorizationDraftType[]>([]);
    /** 授权行就地校验错误，按草稿 key 保存 */
    const [authorizationErrors, setAuthorizationErrors] = useState<Record<string, string | null>>({});
    /** 「其他」凭据草稿（R89）：随保存账号一起加密提交 */
    const [otherDrafts, setOtherDrafts] = useState<OtherCredentialDraftType[]>([]);
    const [otherErrors, setOtherErrors] = useState<Record<string, string | null>>({});
    /** 详情载入时的授权 id 快照：保存时据此找出被删除的行 */
    const initialAuthorizationIdsRef = useRef<number[]>([]);
    /**
     * 新建流程中已落库的账号 id：账号创建成功但授权同步失败时保留弹窗，
     * 重试必须走「更新」而不是再建一个账号。
     */
    const createdAccountIdRef = useRef<number | null>(null);
    /**
     * 最近一次由平台自动填入的登录地址（R52）：null 表示当前地址不是自动值
     * （用户手改过 / 编辑态回显 / 换到未知平台）。只用于「切换平台时能否覆盖」的判断，
     * 不参与渲染，所以用 ref 而不是 state。
     */
    const autoLoginUrlRef = useRef<string | null>(null);

    const busy = submitting || loading;

    const updateField = useCallback<ChangeHandlerType>(
      (key, value) => {
        if (key === 'platform') {
          const suggested = platformLoginUrl(value);
          // R40 / R52：地址为空或仍是上一次自动填入值才跟随平台；用户手改过则保留
          const canReplace = form.loginUrl === '' || form.loginUrl === autoLoginUrlRef.current;
          // 换到未知平台时 suggested 为空：清空自动值，不回退到上一个平台的地址
          autoLoginUrlRef.current = canReplace && suggested !== '' ? suggested : null;
          setForm((previous) => ({
            ...previous,
            platform: value,
            loginUrl: canReplace ? suggested : previous.loginUrl,
          }));
          return;
        }
        if (key === 'loginUrl') {
          // 用户手改地址：此后不再被平台自动值覆盖
          autoLoginUrlRef.current = null;
        }
        setForm((previous) => ({ ...previous, [key]: value }) as AccountFormValuesType);
      },
      [form.loginUrl]
    );

    /**
     * 平台建议值：账号库里出现过的平台（R32，由 mainStore.seenPlatforms 会话内累积，
     * 带筛选的列表不会缩小候选）。仅作提示不构成枚举，无候选时允许直接输入。
     */
    const platformOptions = store.seenPlatforms;

    const resetForm = useCallback(() => {
      setForm(EMPTY_FORM);
      setErrors(EMPTY_ERRORS);
      setDecryptWarning(null);
      setNotesMigrationPending(false);
      setInitial(null);
      setAuthorizationDrafts([]);
      setAuthorizationErrors({});
      setOtherDrafts([]);
      setOtherErrors({});
      initialAuthorizationIdsRef.current = [];
      createdAccountIdRef.current = null;
      autoLoginUrlRef.current = null;
    }, []);

    /** 把详情（元数据 + 解密后的明文）灌进表单，并留一份初始值快照供「改动检测」用 */
    const applyDetail = useCallback(async (detail: AccountDetailType) => {
      // 编辑态回显的地址来自账号本身，不是平台自动填入值（R52）：重置后切换平台不会覆盖它
      autoLoginUrlRef.current = null;
      setForm({
        name: detail.name ?? '',
        platform: detail.platform ?? '',
        identifier: detail.identifier ?? '',
        loginUrl: detail.login_url ?? '',
        password: '',
        totpSecret: '',
        notes: '',
      });
      const loadedAuthorizations = detail.authorizations ?? [];
      setAuthorizationDrafts(loadedAuthorizations.map(toAuthorizationDraft));
      initialAuthorizationIdsRef.current = loadedAuthorizations.map((item) => item.id);

      const secrets = detail.secrets;
      const dek = getDek();
      const failedFields: string[] = [];
      let passwordValue = '';
      let totpPayload: TotpPayloadType | null = null;
      // R88：备注直接读明文；只有「明文为空 + 仍有旧密文」时才尝试解密回显
      let notesValue = detail.notes ?? '';
      let legacyNotesPending = false;
      // R89：其他凭据整组解密；解不开时保持空草稿，保存也不会覆盖旧密文
      let otherValue: AccountOtherCredentialType[] = [];

      if (!dek) {
        // 解锁会话可能已被自动锁定回收：没有 DEK 解不开密码 / 2FA 密文，也只能重填；
        // 备注是明文，仍可正常展示与编辑
        setDecryptWarning('账号库会话已锁定，请重新解锁后再编辑');
        legacyNotesPending = Boolean(notesValue.trim() === '' && secrets?.notes);
      } else {
        // 逐字段解密：单个字段损坏不影响其他字段回显；失败文案不暴露 GCM / AAD 细节
        if (secrets?.password) {
          try {
            passwordValue = await decryptField(
              dek,
              secrets.password.ct,
              secrets.password.iv,
              buildAad(detail.id, 'password')
            );
          } catch {
            failedFields.push('密码');
          }
        }
        if (secrets?.totp) {
          try {
            totpPayload = JSON.parse(
              await decryptField(dek, secrets.totp.ct, secrets.totp.iv, buildAad(detail.id, 'totp'))
            ) as TotpPayloadType;
          } catch {
            // 解密成功但载荷不是合法 JSON 同样按「无法解密」处理
            failedFields.push('两步验证');
          }
        }
        if (notesValue.trim() === '' && secrets?.notes) {
          try {
            notesValue = await decryptField(dek, secrets.notes.ct, secrets.notes.iv, buildAad(detail.id, 'notes'));
          } catch {
            // 旧备注解不开：标记待迁移，保存时不提交空 notes，避免覆盖旧密文
            legacyNotesPending = true;
          }
        }
        if (secrets?.other) {
          try {
            otherValue = parseOtherCredentials(
              await decryptField(dek, secrets.other.ct, secrets.other.iv, buildAad(detail.id, 'other'))
            );
          } catch {
            // 解不开就不回显；initial.other 保持空数组，保存时不会清掉旧密文
            failedFields.push('其他凭据');
          }
        }
      }

      setForm((previous) => ({
        ...previous,
        password: passwordValue,
        totpSecret: totpPayload?.secret ?? '',
        notes: notesValue,
      }));
      setOtherDrafts(otherValue.map(toOtherDraft));
      setOtherErrors({});
      setInitial({
        password: passwordValue,
        totpSecret: totpPayload?.secret ?? '',
        platform: detail.platform ?? '',
        totpAccount: totpPayload?.account ?? null,
        notes: notesValue,
        other: JSON.stringify(otherValue),
      });
      setNotesMigrationPending(legacyNotesPending);
      setDecryptWarning(
        failedFields.length > 0 ? `无法解密以下字段，请检查备份或重新保存：${failedFields.join('、')}` : null
      );
    }, []);

    // 每次打开重置并载入：新建回到空表单；编辑重新拉详情现值，避免上次输入残留
    useEffect(() => {
      if (!open) {
        return;
      }

      resetForm();
      setLoading(false);

      if (accountId === null) {
        return;
      }

      let cancelled = false;
      setLoading(true);
      const load = async () => {
        // 详情页打开时父级已持有详情，直接复用；列表操作菜单进入才现场拉取
        const detail = initialDetail ?? (await store.fetchAccountDetail(accountId));
        if (cancelled) {
          return;
        }
        if (!detail) {
          // 拉取失败：store 已按后端 message toast，直接关窗，不停留在空表单上误导用户
          setLoading(false);
          onOpenChange(false);
          return;
        }
        await applyDetail(detail);
        if (!cancelled) {
          setLoading(false);
        }
      };
      void load();

      return () => {
        cancelled = true;
      };
      // 依赖只取 open / accountId：initialDetail 与 onOpenChange 是父级渲染时的新引用，
      // 纳入依赖会让弹窗开启期间被父级刷新（如授权写操作后重拉详情）重置表单
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, accountId]);

    /**
     * 授权草稿的增删改：只动草稿，写库统一在 handleSubmit 里按 diff 同步。
     * 更新站点时顺手清掉该行的必填错误，避免改了但错误还挂着。
     */
    const handleAddDraft = useCallback(() => {
      setAuthorizationDrafts((previous) => [...previous, createEmptyAuthorizationDraft()]);
    }, []);

    const handleUpdateDraft = useCallback((key: string, patch: AuthorizationDraftPatchType) => {
      setAuthorizationDrafts((previous) =>
        previous.map((draft) => (draft.key === key ? { ...draft, ...patch } : draft))
      );
      if (patch.service !== undefined) {
        setAuthorizationErrors((previous) => (previous[key] ? { ...previous, [key]: null } : previous));
      }
    }, []);

    const handleRemoveDraft = useCallback((key: string) => {
      setAuthorizationDrafts((previous) => previous.filter((draft) => draft.key !== key));
      setAuthorizationErrors((previous) => {
        if (!(key in previous)) {
          return previous;
        }
        const next = { ...previous };
        delete next[key];
        return next;
      });
    }, []);

    /** 「其他」凭据草稿增删改：与保存账号一起提交，不单独请求 */
    const handleAddOtherDraft = useCallback(() => {
      setOtherDrafts((previous) =>
        previous.length >= MAX_OTHER_CREDENTIALS ? previous : [...previous, createEmptyOtherDraft()]
      );
    }, []);

    const handleUpdateOtherDraft = useCallback((key: string, patch: OtherCredentialDraftPatchType) => {
      setOtherDrafts((previous) => previous.map((draft) => (draft.key === key ? { ...draft, ...patch } : draft)));
      if (patch.label !== undefined || patch.value !== undefined) {
        setOtherErrors((previous) => (previous[key] ? { ...previous, [key]: null } : previous));
      }
    }, []);

    const handleRemoveOtherDraft = useCallback((key: string) => {
      setOtherDrafts((previous) => previous.filter((draft) => draft.key !== key));
      setOtherErrors((previous) => {
        if (!(key in previous)) {
          return previous;
        }
        const next = { ...previous };
        delete next[key];
        return next;
      });
    }, []);

    /**
     * 授权同步失败后的兜底：按详情重拉授权并替换草稿。
     * 目的是把「已经写成功的行」换成带真实 id 的状态，重试时走 PATCH 而不是再次 POST，
     * 避免同一行被重复创建。
     */
    const reloadAuthorizationDrafts = useCallback(
      async (targetAccountId: number) => {
        const detail = await store.fetchAccountDetail(targetAccountId);
        if (!detail) {
          return;
        }
        const loaded = detail.authorizations ?? [];
        setAuthorizationDrafts(loaded.map(toAuthorizationDraft));
        initialAuthorizationIdsRef.current = loaded.map((item) => item.id);
      },
      [store]
    );

    /**
     * TOTP 明文载荷：issuer 固定取平台名（R36：用户不再单独填写发行方），
     * 验证器 App 里显示的就是平台名；account 段从旧载荷带回，不做额外改动。
     */
    const buildTotpPayload = useCallback(
      (accountSegment?: string | null): string | null => {
        const secret = normalizeSecret(form.totpSecret);
        if (!secret) {
          return null;
        }
        const payload: TotpPayloadType = { secret };
        const issuer = form.platform.trim();
        if (issuer) {
          payload.issuer = issuer;
        }
        if (accountSegment) {
          payload.account = accountSegment;
        }
        return JSON.stringify(payload);
      },
      [form.totpSecret, form.platform]
    );

    /**
     * 新建账号的 secrets：只加密用户真正填写的密码 / 2FA / 其他凭据（空密码是合法状态，PRD §10.2）。
     * 备注自 R88 起是明文，随 metadata 一起提交，不再进 secrets。
     *
     * 为什么「先插后更」两步走：AAD 固定绑定 account id（vaultCrypto.buildAad），而 id 只有
     * 服务端插入后才知道；用临时 id 加密会让日后解密因 AAD 不匹配永久失败。后端 PATCH
     * 支持只传 secrets 的部分更新，密码密文落地时由服务端写入 password_updated_at
     * （AccountsUpdateController），与一次性创建的语义一致。
     */
    const buildCreateSecrets = useCallback(
      async (dek: CryptoKey, id: number): Promise<AccountSecretsType | null> => {
        const secrets: AccountSecretsType = {};
        if (form.password) {
          secrets.password = await encryptField(dek, form.password, buildAad(id, 'password'));
        }
        const totpPayload = buildTotpPayload();
        if (totpPayload) {
          secrets.totp = await encryptField(dek, totpPayload, buildAad(id, 'totp'));
        }
        const otherCredentials = otherDraftsToCredentials(otherDrafts);
        if (otherCredentials.length > 0) {
          secrets.other = await encryptField(dek, JSON.stringify(otherCredentials), buildAad(id, 'other'));
        }
        return Object.keys(secrets).length > 0 ? secrets : null;
      },
      [form.password, buildTotpPayload, otherDrafts]
    );

    /**
     * 编辑账号的 secrets（PATCH 语义：键不存在 = 该字段保持原值）。
     *
     * - 密码没改过就不提交密文：后端只在收到新 password_ct 时才刷新 password_updated_at
     *   （AccountsUpdateController），不提交才能保留「上次改密」原日期（PRD §10.3）；
     * - 改成空串 = 显式清空（传 null，密文与 nonce 一起置 NULL）；
     * - TOTP 的 issuer 固定取平台名（R36）：secret 变化，或平台变化导致 issuer 变化时，
     *   按新 payload 重加密；平台未变时不动旧密文，避免把历史 issuer 当成「必经迁移」
     *   改写用户数据（旧数据保持原样，仍可正常解密显示）。account 段原样带回；
     * - 其他凭据（R89）：只有明文数组真正变化才重加密；清空为 null 显式删除密文。
     */
    const buildEditSecrets = useCallback(
      async (dek: CryptoKey, id: number): Promise<AccountSecretsType | null> => {
        if (!initial) {
          return null;
        }
        const secrets: AccountSecretsType = {};

        if (form.password !== initial.password) {
          secrets.password = form.password ? await encryptField(dek, form.password, buildAad(id, 'password')) : null;
        }

        const normalizedSecret = normalizeSecret(form.totpSecret);
        const secretChanged = normalizedSecret !== normalizeSecret(initial.totpSecret);
        // 平台变化 → issuer 跟随平台名（R36），已有 TOTP 需按新 issuer 重加密
        const platformChanged = form.platform.trim() !== initial.platform.trim();
        if (secretChanged || (normalizedSecret !== '' && platformChanged)) {
          const totpPayload = buildTotpPayload(initial.totpAccount);
          secrets.totp = totpPayload ? await encryptField(dek, totpPayload, buildAad(id, 'totp')) : null;
        }

        const otherCredentials = otherDraftsToCredentials(otherDrafts);
        if (JSON.stringify(otherCredentials) !== initial.other) {
          secrets.other =
            otherCredentials.length > 0
              ? await encryptField(dek, JSON.stringify(otherCredentials), buildAad(id, 'other'))
              : null;
        }

        return Object.keys(secrets).length > 0 ? secrets : null;
      },
      [initial, form.password, form.totpSecret, form.platform, buildTotpPayload, otherDrafts]
    );

    /** 本地校验：必填 trim 非空 + 长度上限 + TOTP Base32（与后端 AccountPayload 同一口径） */
    const validate = useCallback((): boolean => {
      const trimmedName = form.name.trim();
      const trimmedPlatform = form.platform.trim();
      const trimmedIdentifier = form.identifier.trim();
      const normalizedTotp = normalizeSecret(form.totpSecret);

      const nextErrors: AccountFormErrorsType = {
        name: trimmedName ? null : '账号名称不能为空',
        platform: !trimmedPlatform
          ? '平台不能为空'
          : trimmedPlatform.length > MAX_PLATFORM_LENGTH
            ? `平台名称不能超过 ${MAX_PLATFORM_LENGTH} 个字符`
            : null,
        identifier: !trimmedIdentifier
          ? '账号标识不能为空'
          : trimmedIdentifier.length > MAX_IDENTIFIER_LENGTH
            ? `账号标识不能超过 ${MAX_IDENTIFIER_LENGTH} 个字符`
            : null,
        // 填了 secret 就必须是合法 Base32；不合法时阻止保存，清空字段即解除
        totp:
          normalizedTotp && !BASE32_PATTERN.test(normalizedTotp)
            ? 'TOTP Secret 不是合法的 Base32 字符串（仅允许 A-Z 与数字 2-7）'
            : null,
      };

      const nextDraftErrors: Record<string, string | null> = {};
      for (const draft of authorizationDrafts) {
        nextDraftErrors[draft.key] = draft.service.trim() ? null : '站点不能为空';
      }

      // 「其他」凭据：标签 / 内容必填 + 长度上限（R89）
      const nextOtherErrors: Record<string, string | null> = {};
      for (const draft of otherDrafts) {
        const trimmedLabel = draft.label.trim();
        const trimmedValue = draft.value.trim();
        nextOtherErrors[draft.key] = !trimmedLabel
          ? '标签不能为空'
          : trimmedLabel.length > MAX_OTHER_LABEL_LENGTH
            ? `标签不能超过 ${MAX_OTHER_LABEL_LENGTH} 个字符`
            : !trimmedValue
              ? '内容不能为空'
              : trimmedValue.length > MAX_OTHER_VALUE_LENGTH
                ? `内容不能超过 ${MAX_OTHER_VALUE_LENGTH} 个字符`
                : null;
      }

      setErrors(nextErrors);
      setAuthorizationErrors(nextDraftErrors);
      setOtherErrors(nextOtherErrors);

      return (
        Object.values(nextErrors).every((message) => message === null) &&
        Object.values(nextDraftErrors).every((message) => message === null) &&
        Object.values(nextOtherErrors).every((message) => message === null)
      );
    }, [form.name, form.platform, form.identifier, form.totpSecret, authorizationDrafts, otherDrafts]);

    const handleSubmit = async () => {
      if (busy) {
        return;
      }
      if (!validate()) {
        return;
      }

      const dek = getDek();
      if (!dek) {
        // 解锁会话可能已被自动锁定回收：没有 DEK 不能加密密文，也不该继续写操作
        toast('请先解锁账号库', { position: 'top-center' });
        return;
      }

      setSubmitting(true);
      try {
        // R51：不再提交分组；编辑时后端按 PATCH 语义保留原 group_id，新建留空
        const metadata: { name: string; platform: string; identifier: string; login_url: string; notes?: string } = {
          name: form.name.trim(),
          platform: form.platform.trim(),
          identifier: form.identifier.trim(),
          login_url: form.loginUrl.trim(),
        };
        // 备注明文（R88）：只有真正改过才提交。旧备注迁移失败时 notes 保持为空且未改动，
        // 不提交 notes 就不会覆盖 / 清空仍可恢复的旧密文；新建时只要填写就提交。
        if (!initial || form.notes !== initial.notes) {
          metadata.notes = form.notes;
        }

        const buildAuthorizationPayload = (draft: AuthorizationDraftType) => ({
          service: draft.service.trim(),
          identifier: draft.identifier.trim() || null,
          note: draft.note.trim() || null,
          linked_account_id: draft.linkedAccountId,
        });

        /**
         * 同步授权行：已有行 PATCH、新行 POST、被删行删除。
         *
         * 逐条写而不是并行：任一步失败就停下，`working` 里已记录成功新建行的真实 id，
         * 重试时这些行走 PATCH，不会重复 POST 出两条相同的授权。
         */
        const syncAuthorizations = async (targetAccountId: number): Promise<boolean> => {
          const working = authorizationDrafts.map((draft) => ({ ...draft }));

          for (let index = 0; index < working.length; index += 1) {
            const draft = working[index];
            if (draft.id === null) {
              const created = await store.createAuthorization({
                account_id: targetAccountId,
                ...buildAuthorizationPayload(draft),
                // 授权日期已从界面移除（R50），内部仍写当天保持排序与旧数据兼容
                granted_at: todayISO(),
              });
              if (!created) {
                setAuthorizationDrafts(working);
                return false;
              }
              working[index] = { ...draft, id: created.id };
              setAuthorizationDrafts(working);
            } else {
              const ok = await store.updateAuthorization(draft.id, buildAuthorizationPayload(draft));
              if (!ok) {
                setAuthorizationDrafts(working);
                return false;
              }
            }
          }

          // 被删行 = 载入详情时存在、当前草稿里已不存在的授权 id
          const keptIds = new Set(working.filter((draft) => draft.id !== null).map((draft) => draft.id as number));
          const removedIds = initialAuthorizationIdsRef.current.filter((id) => !keptIds.has(id));
          if (removedIds.length > 0) {
            const ok = await store.deleteAuthorization(removedIds);
            if (!ok) {
              setAuthorizationDrafts(working);
              return false;
            }
          }

          return true;
        };

        let targetId = accountId ?? createdAccountIdRef.current;

        if (targetId === null) {
          // 新建：先落元数据拿到 id，再按真实 id 补密文（AAD 绑定账号 id），最后写授权行
          const created = await store.createAccount(metadata);
          // 创建失败保持打开，避免用户重复点击产生第二个账号
          if (!created) {
            return;
          }
          createdAccountIdRef.current = created.id;
          targetId = created.id;

          const secrets = await buildCreateSecrets(dek, created.id);
          if (secrets) {
            // 密文补写失败不阻断授权同步：账号已创建，用户可从列表重新进入编辑补填；
            // 跳过成功提示——这一步是创建流程的延续，再弹一次「更新成功」只会让人困惑
            await store.updateAccount(created.id, { secrets }, true);
          }
        } else if (accountId !== null) {
          // 编辑：只提交真正改过的密文字段（PATCH 部分更新）
          const secrets = await buildEditSecrets(dek, accountId);
          const ok = await store.updateAccount(accountId, secrets ? { ...metadata, secrets } : metadata);
          // 失败时保持弹窗打开：store 已按后端 message toast，用户改完可直接重试
          if (!ok) {
            return;
          }
        } else {
          // 新建已成功、但后续密文或授权同步失败后的重试：走更新，绝不重复创建账号
          const secrets = await buildCreateSecrets(dek, targetId);
          const ok = await store.updateAccount(targetId, secrets ? { ...metadata, secrets } : metadata, true);
          if (!ok) {
            return;
          }
        }

        const synced = await syncAuthorizations(targetId);
        if (!synced) {
          // 任一授权写失败：保持弹窗打开，并按详情重拉授权（已成功的行换成真实 id）
          await reloadAuthorizationDrafts(targetId);
          return;
        }

        // 保存成功即失效该账号的解密缓存：列表 / 卡片 / 详情随后按新密文重新解密，
        // 不依赖 60 秒 TTL 过期（改密后仍显示旧密码、其他凭据仍显示旧列表都由此修复）
        invalidateAccountSecrets(targetId);
        onOpenChange(false);
        await onSaved?.();
      } catch (error) {
        // WebCrypto 加密失败等本地异常：提示重试，不暴露技术细节
        toast.error(error instanceof Error ? error.message : '保存失败，请重试', { position: 'top-center' });
      } finally {
        setSubmitting(false);
      }
    };

    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-[640px]" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle className="text-base">{isEdit ? '编辑账号' : '添加账号'}</DialogTitle>
            <p className="text-muted-foreground text-xs">
              {isEdit
                ? '未修改的密码 / 2FA / 其他凭据保持原值，不会重新加密；备注以明文保存'
                : '密码可为空（如第三方登录账号）；密码、2FA 与其他凭据在浏览器本地加密，备注明文保存'}
            </p>
          </DialogHeader>

          {loading ? (
            <div className="flex items-center justify-center py-10">
              <Spinner className="text-muted-foreground size-6" />
            </div>
          ) : (
            <div className="no-scrollbar flex max-h-[65vh] flex-col gap-5 overflow-y-auto pr-1">
              {decryptWarning ? <p className="text-destructive text-xs">{decryptWarning}</p> : null}

              <DialogSection icon={<User />} title="基础信息">
                <BasicInfoFields
                  values={form}
                  onChange={updateField}
                  errors={errors}
                  platformOptions={platformOptions}
                  disabled={busy}
                />
              </DialogSection>

              <DialogSection icon={<KeyRound />} title="两步验证">
                <TotpFields values={form} onChange={updateField} errors={errors} disabled={busy} />
              </DialogSection>

              <DialogSection icon={<ListPlus />} title="其他凭据" hint="随「保存账号」一起提交">
                <OtherCredentialsFields
                  drafts={otherDrafts}
                  errors={otherErrors}
                  disabled={busy}
                  onAdd={handleAddOtherDraft}
                  onUpdate={handleUpdateOtherDraft}
                  onRemove={handleRemoveOtherDraft}
                />
              </DialogSection>

              <DialogSection icon={<Share2 />} title="授权关系" hint="随「保存账号」一起提交">
                <AuthorizationDraftList
                  drafts={authorizationDrafts}
                  errors={authorizationErrors}
                  excludeAccountId={accountId}
                  disabled={busy}
                  onAdd={handleAddDraft}
                  onUpdate={handleUpdateDraft}
                  onRemove={handleRemoveDraft}
                />
              </DialogSection>

              <DialogSection icon={<FileText />} title="备注">
                {notesMigrationPending ? (
                  <p className="text-muted-foreground text-xs">
                    备注待迁移：旧备注仍加密且无法解密，本次保存不会覆盖；重新解锁后会自动重试迁移。
                  </p>
                ) : null}
                <NotesField values={form} onChange={updateField} disabled={busy} />
              </DialogSection>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
              取消
            </Button>
            <Button onClick={() => void handleSubmit()} disabled={busy}>
              {submitting && <Spinner />}
              {submitting ? '保存中…' : '保存账号'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }
);
