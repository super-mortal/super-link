import { makeAutoObservable } from 'mobx';
import { toast } from 'sonner';
import { API_ENDPOINTS } from './api';
import {
  AccountDetailType,
  AccountListParamsType,
  AccountPlatformCountType,
  AccountType,
  AccountVaultStatsType,
  AuthorizationInputType,
  AccountAuthorizationType,
  AccountInputType,
  BackupModuleType,
  BackupRestoreModeType,
  BackupRestoreResultType,
  CreateUserType,
  GroupDictItemType,
  ItemType,
  LoginType,
  ModuleKey,
  NetworkSettingsType,
  NetworkTestResultType,
  NoteType,
  ServerCreateResultType,
  ServerDetailType,
  ServerGroupCountsType,
  ServerInputType,
  ServerItemType,
  ServerListParamsType,
  ServerMetricsSeriesType,
  ServerOrderType,
  ServerRangeType,
  ServerSortType,
  ServerTokenResponseType,
  ServerUpdateType,
  ServerWithStatusType,
  SkillDetailType,
  SkillInstallTaskType,
  SkillType,
  SkillUpdateResultType,
  SkillUpdateType,
  TagFilterType,
  TagsObjectType,
  TagType,
  TodoPaneType,
  TodoType,
  UpdatePasswordType,
  UpdateUsernameType,
  UserType,
  VaultImportModeType,
  VaultMetaPayloadType,
  VaultMetaType,
  VaultSetupErrorType,
} from '@/lib/types.ts';
import { DEFAULT_MODULE } from '@/lib/modules.ts';
import { SERVER_STATUS_ORDER } from '@/lib/serverFormat.ts';
import { clearAgentTokens, rememberAgentToken } from '@/lib/agentTokenCache.ts';
import { getCookie, writeActiveModule } from '@/lib/utils.ts';
import { preferencesStore } from './preferencesStore.ts';

/**
 * 标签字典按模块隔离（PRD O-9）：只有书签 / Skill 两本标签字典，
 * 账号库没有标签入口，兜底按 bookmarks 处理。
 */
const tagModuleOf = (module: ModuleKey): 'bookmarks' | 'skills' => (module === 'skills' ? 'skills' : 'bookmarks');

/**
 * ensure* 的在途请求表（refinements-v0.1.3 R20）：侧栏与页面常在同一帧请求同一份数据，
 * 按资源 key 复用同一个 Promise，避免重复请求与 loading 抖动；请求结束即移除，
 * 失败不缓存，下次进入会重新尝试。
 */
const inflightRequests = new Map<string, Promise<unknown>>();

const dedupeRequest = <T>(key: string, run: () => Promise<T>): Promise<T> => {
  const running = inflightRequests.get(key);
  if (running !== undefined) {
    return running as Promise<T>;
  }

  const request = run().finally(() => inflightRequests.delete(key));
  inflightRequests.set(key, request);
  return request;
};

/**
 * 账号列表查询签名（refinements-v0.1.3 R20）：`ensureAccountsLoaded` 用它判断
 * 「缓存是否就是当前筛选条件的结果」。只有参数完全一致且已加载过才复用缓存，
 * 否则按签名各自去重请求，避免筛选条件下误用旧缓存、或被另一组参数的结果覆盖。
 */
const buildAccountQuerySignature = (params: AccountListParamsType): string =>
  [
    params.search ?? '',
    params.platform ?? '',
    params.group ?? '',
    params.sort ?? '',
    params.order ?? '',
    params.page ?? '',
    params.perPage ?? '',
  ].join('|');

/**
 * 把账号库初始化的请求失败归为「网络」或「服务端」（refinements-v0.1.2 §4.3）。
 * fetch 本身失败会抛 TypeError（Failed to fetch / NetworkError），此时没有后端 message；
 * 其余失败由 runRequest 抛出后端 message，原样透传给表单展示，便于用户定位并重试。
 */
const describeVaultSetupFailure = (failure: unknown): VaultSetupErrorType => {
  if (failure instanceof TypeError) {
    return { kind: 'network', message: '网络连接失败，请检查网络后重试' };
  }
  if (failure instanceof Error && failure.message.trim() !== '') {
    return { kind: 'server', message: failure.message };
  }
  return { kind: 'server', message: '初始化账号库失败，请稍后重试' };
};

/**
 * 更新成功的一次性结果键。
 * ReleaseNotesDialog 在检测到新版本、刷新页面前写入 { from, to }，
 * 刷新后由 getAppInfo() 消费并提示，读取后立即删除，避免重复弹窗。
 */
export const UPDATE_RESULT_KEY = 'super-link:update-result';

/** 「更新到最新」网络失败的统一文案（refinements-v0.1.3 R14） */
const NETWORK_UPDATE_FAILURE_MESSAGE = '网络或代理不可达，请检查网络，或前往「设置 → 网络」调整代理后重试';

/**
 * 「更新到最新」失败归类（refinements-v0.1.3 R14）。
 * 只有纯网络类失败才改写成「网络或代理不可达」并给出设置入口，其余错误透传后端原文：
 * - SL-IO-0004：git fetch / clone 的超时、连接失败与 HTTP 403（GitHub 或代理拒绝）；
 * - TypeError：fetch 本身失败（断网 / 代理中断），此时后端没有 message 可透传。
 */
const isNetworkUpdateFailure = (failure: unknown): boolean => {
  if (failure instanceof TypeError) {
    return true;
  }

  if (!(failure instanceof Error)) {
    return false;
  }

  const message = failure.message;

  return (
    message.includes('[SL-IO-0004]') ||
    /\b403\b/.test(message) ||
    /超时|timed? ?out|ETIMEDOUT|Failed to fetch|NetworkError|Load failed/i.test(message)
  );
};

class MainStore {
  prefStore: typeof preferencesStore;
  items: ItemType[] = [];
  skills: SkillType[] = [];
  /* 缓存感知加载态（refinements-v0.1.3 R20）：完成过一次成功拉取后，页面直接渲染缓存、不闪骨架 */
  itemsLoaded = false;
  skillsLoaded = false;
  /** 当前模块：书签 / Skill。标签筛选随模块切换重置 */
  module: ModuleKey = DEFAULT_MODULE;
  /** 当前模块的标签字典（PRD O-9 起按模块隔离，不再全局一份） */
  tags: TagsObjectType = [];
  user: UserType | null = null;
  isAuthRequired = null;
  isSetupRequired = null;
  isSettingsModalOpen: boolean = false;
  preSelectedItemSettingsModal: string | null = null;
  tagFilter: TagFilterType = null; // Default to null for no tag selected. 'none' for without any tags
  isItemModalOpen: boolean = false;
  isInstallSkillDialogOpen: boolean = false;
  modalOpenItemID: number | null = null;
  appInfo: {
    installed_version: string | null;
    latest_version: string | null;
    update_available: boolean | null;
    /**
     * 最新 GitHub Release 的说明信息（O-4）：随 app-info 一起下发，与版本号共用 12 小时缓存。
     * GitHub 不可达、release 未填写说明或后端较旧没有该字段时为 null，前端按降级处理。
     */
    latest_release?: {
      name: string | null;
      body: string | null;
      published_at: string | null;
      html_url: string | null;
    } | null;
  } | null = null;
  /**
   * 「设置 → 网络」的 GitHub 访问配置（O-5）：三档策略 + 代理前缀 + 版本检查开关。
   * 打开设置对话框时拉取，保存后以响应刷新；null 表示尚未加载。
   */
  networkSettings: NetworkSettingsType | null = null;

  /* ----------------------------- 待办（PRD docs/prd/todo.md §6.3，模块隔离） ----------------------------- */
  /**
   * 待办列表：独立集合，与书签 / Skill / 账号库 / 服务器完全隔离。
   * 后端全量返回（首版不分页、不分段），分段 / 搜索 / 侧栏筛选都在前端做。
   */
  todos: TodoType[] = [];
  todosLoading = false;
  /** 是否已完成一次成功拉取：task16 缓存加载态使用，避免切模块重复闪骨架 */
  todosLoaded = false;
  /** 侧栏第二区筛选：null 默认（未完成 + 已完成），open / done 只可看单一集合 */
  todoFilter: 'open' | 'done' | null = null;
  /**
   * 记事页签（refinements-v0.1.3 R8）：待办模块内的「待办 / 随手记」切换。
   * 放 store 而不是组件 state，是因为侧栏要据此隐藏「概览」分区；
   * 页签切换保持 todoFilter，只有 setModule 才一起重置（定死口径）。
   */
  todoPane: TodoPaneType = 'todos';

  /* ----------------------------- 记事（refinements-v0.1.3 R8，模块隔离） ----------------------------- */
  /**
   * 记事列表：独立集合，与待办 / 书签 / Skill / 账号库完全隔离。
   * 后端全量返回（created_at DESC），搜索与视图切换都在前端做。
   */
  notes: NoteType[] = [];
  notesLoading = false;
  /** 是否已完成一次成功拉取：task16 缓存加载态使用，避免切页签重复闪骨架 */
  notesLoaded = false;

  /* ----------------------------- 账号库（PRD §5.1.1 模块隔离） ----------------------------- */
  /**
   * 账号列表数据：独立集合，绝不复用书签 / Skill 的 items / skills。
   * 锁定态也保留这份元数据——侧栏平台计数需要在未解锁时可见（PRD §10.1）；
   * 密文只在详情接口按需拉取，解密结果进 vaultSession 内存缓存，不进本 store。
   */
  accounts: AccountType[] = [];
  /** 是否已完成一次成功拉取（R20 缓存加载态）：有缓存时账号库直接渲染，不闪骨架 */
  accountsLoaded = false;
  /** 最近一次成功拉取对应的查询签名（R20，见 buildAccountQuerySignature） */
  accountQuerySignature = '';
  /** 账号分组字典：来自服务端 GET /api/account-groups（含每组账号数），不再从账号列表派生 */
  accountGroups: GroupDictItemType[] = [];
  /**
   * 会话内出现过的平台（R32）：与 `PLATFORM_PRESETS` 固定预设合并后作为平台输入候选。
   *
   * `accounts` 是「带筛选条件的结果」，直接派生会把候选缩小到当前筛选的平台；
   * 因此每次 fetchAccounts 成功都把当次结果的平台合并进这个累积集合（只增不减）。
   * 前端没有平台字典接口（后端也未提供），已删除账号的平台会残留到本次会话刷新，
   * 属可接受的会话内行为。
   */
  seenPlatforms: string[] = [];
  /** 列表查询总数（后端返回的 total），随 fetchAccounts 更新 */
  accountTotal = 0;
  /**
   * 全量平台计数（R91）：来自列表接口的 `platform_counts`，始终按全体账号聚合。
   * 即使列表带了 search / platform 筛选，这份计数也不收缩，侧栏因此保持稳定。
   */
  accountPlatformCounts: AccountPlatformCountType[] = [];
  /** 锁定页只读统计（R91）：GET /api/accounts/stats，只含数量，不含账号内容 */
  accountStats: AccountVaultStatsType | null = null;
  /** 最近一次拉取的账号详情（含授权关系）；仅内存态，不进 URL / 存储 */
  currentAccount: AccountDetailType | null = null;
  /** 最近一次列表查询参数：写操作后按同一条件刷新，避免筛选 / 排序被重置 */
  accountListParams: AccountListParamsType = {};

  /* ----------------------------- 服务器监控（PRD §5.1 / §5.5，模块隔离） ----------------------------- */
  /**
   * 服务器列表数据：独立集合，与书签 / Skill / 账号库完全隔离（PRD §5.1.1 同款模块隔离）。
   * 后端返回搜索 / 分组 / 排序条件下的全量结果，分页由前端做（与账号库一致）。
   */
  servers: ServerItemType[] = [];
  /** 列表 / 分组字典各自是否完成过一次成功拉取（R20）：两者都就绪才算「可渲染」 */
  serversLoaded = false;
  serverGroupsLoaded = false;
  /** 列表查询总数（后端返回的 total），随 fetchServers 更新 */
  serverTotal = 0;
  /** 侧栏分组计数：键为字典里的全部分组名称（为 0 也返回），按搜索命中全集统计，不受分组筛选影响 */
  serverGroups: ServerGroupCountsType = {};
  /** 服务器分组字典（GET /api/servers/groups，含每组服务器数）：设置页与表单下拉使用 */
  serverGroupDict: GroupDictItemType[] = [];
  /** 最近一次拉取的服务器详情（含最新 Docker 快照）；仅内存态，不进 URL / 存储 */
  currentServer: ServerDetailType | null = null;
  /** 最近一次历史指标序列（详情页图表用）；仅内存态 */
  serverMetrics: ServerMetricsSeriesType | null = null;
  /** 加载态三者相互独立：详情页指标 30s 轮询不应让整页转圈 */
  serversLoading = false;
  serverDetailLoading = false;
  serverMetricsLoading = false;
  /** 最近一次列表查询参数：写操作后按同一条件刷新，避免筛选 / 排序被重置（同 accountListParams） */
  serverListParams: ServerListParamsType = {};

  constructor(prefStore) {
    this.prefStore = prefStore;
    makeAutoObservable(this); // Makes state observable and actions transactional
    this.getAppInfo();
  }

  runRequest = (
    endpoint: string,
    method: string,
    bodyData: object | FormData,
    defaultErrorMessage: string,
    skipSuccessMessage: boolean = false,
    skipErrorMessage: boolean = false,
    // 可选失败回调：供需要展示可归因错误（网络 / 服务端 message）的调用方读取原始失败原因，
    // 不改变现有 toast 行为（refinements-v0.1.2 §4.3）
    onError?: (reason: unknown) => void,
    // 可选取消信号（R92）：预检 / 恢复弹窗关闭或切换模块时中止在途请求
    signal?: AbortSignal
  ) => {
    const options = {
      method: method,
      headers: {
        Accept: 'application/json',
        'X-CSRF-TOKEN': getCookie('CSRF-TOKEN'),
      },
      ...(signal ? { signal } : {}),
    };

    if (!(bodyData instanceof FormData)) {
      options['headers']['Content-Type'] = 'application/json';
    }
    if (method !== 'GET' && method !== 'HEAD') {
      options['body'] = bodyData instanceof FormData ? bodyData : JSON.stringify(bodyData);
    }

    // 只有写操作（POST/PATCH/PUT/DELETE）才弹成功提示；GET/HEAD 是页面加载时的静默读取
    const isMutation = method !== 'GET' && method !== 'HEAD';

    return fetch(endpoint, options)
      .then((response) => {
        if (response.ok) {
          return response.json();
        }

        if (response.status === 424) {
          this.setIsSetupRequired(true);
          this.setIsAuthRequired(false);
        } else if (response.status === 401) {
          this.setIsSetupRequired(false);
          this.setIsAuthRequired(true);
        }

        return response.json().then((data) => {
          throw new Error(data.message || `HTTP error! status: ${response.status}`);
        });
      })
      .then((data) => {
        if (typeof data.message !== 'undefined' && !skipSuccessMessage && isMutation) {
          toast.success(data.message, { position: 'top-center' });
        }
        return data;
      })
      .catch((reason) => {
        // 主动取消（AbortController）不是失败：不弹错误 toast，交给调用方按「已取消」丢弃
        if ((reason as { name?: string } | null)?.name === 'AbortError') {
          return null;
        }

        onError?.(reason);
        if (!skipErrorMessage) {
          toast.error(reason instanceof Error ? reason.message : defaultErrorMessage, {
            position: 'top-center',
          });
        }

        return null;
      });
  };
  setIsSetupRequired = (val: boolean) => {
    this.isSetupRequired = val;
  };
  setTagFilter = (val: TagFilterType) => {
    this.tagFilter = val;
  };
  setModule = (key: ModuleKey) => {
    this.module = key;
    // 记住上次停留的板块（refinements-v0.1.3 R16），刷新时由 Dashboard 首帧恢复
    writeActiveModule(key);
    // 模块切换后旧的标签筛选与批量选择都不再适用
    this.tagFilter = null;
    // 侧栏待办概览的「未完成 / 已完成」筛选只在待办模块内有效，切换即回到默认视图
    this.todoFilter = null;
    // 页签同理：离开记事模块后重新进入默认落在「待办」页签
    this.todoPane = 'todos';
  };

  get itemListFilters() {
    const tagFilter = this.tagFilter;
    const responseOutput = (val: any) => ({
      tags: val,
    });

    if (tagFilter === null || tagFilter === 'none') {
      return responseOutput(tagFilter);
    }

    if (!this.prefStore.includeNestedTagItems) {
      return responseOutput([tagFilter]);
    }

    const selectedTag = this.tags[tagFilter] ?? null;
    // Tag doesn't exist. This can happen when user manually changes URL to a non existing tag ID or when the selected tag has been deleted since the last load.
    if (!selectedTag) {
      return responseOutput([tagFilter]);
    }

    const childTagIDs = this.tagsArray
      .filter((tag) => tag.fullPathIDs.startsWith(`${selectedTag.fullPathIDs}/`) && tag.id !== selectedTag.id)
      .map((tag) => tag.id);

    return responseOutput([selectedTag.id, ...childTagIDs]);
  }

  setUser = (user: UserType) => {
    this.user = user;
  };

  unsetUser = () => {
    this.user = null;
  };
  setTags = (tags: TagsObjectType) => {
    const renderTagSegment = (tag: TagType) => {
      let fullPath = '';
      let fullPathIDs = '';
      if (tag.parent !== 0) {
        const parentTag = tags[tag.parent];
        if (parentTag) {
          const paths = renderTagSegment(parentTag);
          fullPath += paths.fullPath + '/';
          fullPathIDs += paths.fullPathIDs + '/';
        }
      }
      fullPath += tag.title.replaceAll('/', '\\/');
      fullPathIDs += String(tag.id);
      return { fullPath, fullPathIDs };
    };

    for (const tagID in tags) {
      const tag = tags[tagID];
      const { fullPath, fullPathIDs } = renderTagSegment(tag);
      tag.fullPath = fullPath;
      tag.fullPathIDs = fullPathIDs;
      tag.pinned = !!tag.pinned;
    }

    this.tags = tags as TagsObjectType;
  };
  get tagsArray() {
    const tagsArray = Object.values(this.tags) as TagType[];

    tagsArray.sort((a, b) => {
      return a.fullPath.localeCompare(b.fullPath);
    });

    return tagsArray;
  }
  setIsAuthRequired = (val: boolean) => {
    // 会话失效（401 / 退出登录）时清空会话内 Token 明文，避免换会话后仍能读到上一会话凭据
    if (val) {
      clearAgentTokens();
    }
    this.isAuthRequired = val;
  };
  /**
   * 当前模块的标签字典（PRD O-9：书签 / Skill 各自一份）。
   * 拉取与创建都带 module，默认取当前模块；写操作后按同一 module 刷新。
   */
  fetchTags = async (module: ModuleKey = this.module) => {
    return this.runRequest(API_ENDPOINTS.tags.list(tagModuleOf(module)), 'GET', {}, '获取标签失败').then((data) => {
      if (data === null) {
        return;
      }
      this.setTags(data);
    });
  };
  createTag = async (title: string, module: ModuleKey = this.module): Promise<number | null> => {
    const response = await this.runRequest(
      API_ENDPOINTS.tags.create,
      'POST',
      { title, module: tagModuleOf(module) },
      '创建标签失败'
    );

    if (response === null || !response?.data?.tag_id) {
      return null;
    }

    await this.fetchTags();

    return response.data.tag_id;
  };
  onDeleteTag = async (tagID: number) => {
    return this.runRequest(API_ENDPOINTS.tags.deleteTag(tagID), 'DELETE', {}, '删除标签失败').finally(() => {
      this.fetchTags();
      this.fetchItems();
    });
  };
  updateTag = async (tagID: number, parent: number, title: string, description: string) => {
    const response = await this.runRequest(
      API_ENDPOINTS.tags.update(tagID),
      'PATCH',
      { parent, title, description },
      '更新标签失败'
    );

    if (response === null) {
      return false;
    }

    this.fetchTags();
    return true;
  };
  onChangeTagColor = async (tagID: number, color: string) => {
    return this.runRequest(API_ENDPOINTS.tags.updateColor(tagID), 'PATCH', { color }, '更新标签颜色失败').finally(
      () => {
        const tag = { ...this.tags[tagID], color };
        this.tags = { ...this.tags, [tagID]: tag };
      }
    );
  };
  updateTagPinned = async (tagID: number, pinned: boolean) => {
    const response = await this.runRequest(
      API_ENDPOINTS.tags.updatePinned(tagID),
      'PATCH',
      { pinned },
      '更新标签置顶状态失败'
    );
    if (response === null) {
      return false;
    }

    const tag = { ...this.tags[tagID], pinned };
    this.tags = { ...this.tags, [tagID]: tag };
    return true;
  };

  setItems = (val: ItemType[]) => {
    this.items = val;
  };
  openItemEditModal = (itemID: number) => {
    this.isItemModalOpen = true;
    this.modalOpenItemID = itemID;
  };
  openItemCreateModal = () => {
    this.isItemModalOpen = true;
    this.modalOpenItemID = null;
  };
  closeModal = () => {
    this.isItemModalOpen = false;
    this.modalOpenItemID = null;
  };
  setIsItemModalOpen = (val: boolean) => {
    this.isItemModalOpen = val;
  };
  setIsSettingsModalOpen = (val: boolean) => {
    this.isSettingsModalOpen = val;
  };
  openInstallSkillDialog = () => {
    this.isInstallSkillDialogOpen = true;
  };
  closeInstallSkillDialog = () => {
    this.isInstallSkillDialogOpen = false;
  };
  setPreSelectedItemSettingsModal = (val: string) => {
    this.preSelectedItemSettingsModal = val;
  };
  /**
   * 打开设置弹窗并定位到指定分区（refinements-v0.1.3 R14，如网络失败时的「去设置 → 网络」）。
   * SettingsDialog 在 isSettingsModalOpen 为 true 时才挂载，因此先写 preSelected 再打开即可生效。
   */
  openSettings = (section: string | null = null) => {
    this.preSelectedItemSettingsModal = section;
    this.isSettingsModalOpen = true;
  };
  fetchItems = async () => {
    return await this.runRequest(API_ENDPOINTS.items.list, 'GET', {}, '获取项目失败').then((data) => {
      if (data === null) {
        return;
      }
      this.setItems(data);
      this.itemsLoaded = true;
    });
  };
  /** 书签列表的 ensure 入口（R20）：已加载 / 正在加载时不再重复请求 */
  ensureBookmarksLoaded = (): Promise<unknown> => {
    if (this.itemsLoaded) {
      return Promise.resolve();
    }
    return dedupeRequest('bookmarks', () => this.fetchItems());
  };
  deleteItems = async (itemIds: number[]) => {
    return await this.runRequest(
      API_ENDPOINTS.items.deleteItems,
      'POST',
      {
        'item-ids': itemIds,
      },
      '删除项目失败'
    );
  };
  refetchItemsMetadata = async (itemIds: number[]) => {
    return await this.runRequest(
      API_ENDPOINTS.items.refetchItemsMetadata,
      'POST',
      {
        'item-ids': itemIds,
      },
      '获取元数据失败'
    );
  };
  updateItemsTags = async ({
    itemIds,
    newSelectedTagsAll,
    newSelectedTagsSome,
  }: {
    itemIds: number[];
    newSelectedTagsAll: string[];
    newSelectedTagsSome: string[];
  }) => {
    return await this.runRequest(
      API_ENDPOINTS.items.updateItemsTags,
      'PATCH',
      {
        'item-ids': itemIds,
        'tag-ids-all': newSelectedTagsAll.map((id) => parseInt(id, 10)),
        'tag-ids-some': newSelectedTagsSome.map((id) => parseInt(id, 10)),
      },
      '更新项目标签失败'
    );
  };
  createItem = async (data: ItemType, skipSuccessMessage: boolean = false) => {
    data.url = encodeURI(decodeURI(data.url));

    const response = await this.runRequest(
      API_ENDPOINTS.items.createItem,
      'POST',
      data,
      '创建项目失败',
      skipSuccessMessage
    );

    if (!response) {
      return false;
    }

    this.fetchTags();
    this.fetchItems();
    return true;
  };
  updateItem = async (data: ItemType, itemId) => {
    data.url = encodeURI(decodeURI(data.url));

    const response = await this.runRequest(API_ENDPOINTS.items.updateItem(itemId), 'PATCH', data, '更新项目失败');
    if (!response) {
      return false;
    }

    this.fetchTags();
    this.fetchItems();
    return true;
  };

  setSkills = (val: SkillType[]) => {
    this.skills = val;
  };
  fetchSkills = async () => {
    return await this.runRequest(API_ENDPOINTS.skills.list, 'GET', {}, '获取 Skill 列表失败').then((response) => {
      if (response === null) {
        return;
      }
      this.setSkills((response?.data?.skills ?? []) as SkillType[]);
      this.skillsLoaded = true;
    });
  };
  /** Skill 列表的 ensure 入口（R20）：侧栏徽章与列表页共用，避免同帧重复请求 */
  ensureSkillsLoaded = (): Promise<unknown> => {
    if (this.skillsLoaded) {
      return Promise.resolve();
    }
    return dedupeRequest('skills', () => this.fetchSkills());
  };
  /** 新装 Skill 卡片高亮：标记 justInstalled，2s 后自动清除（纯前端态） */
  markSkillJustInstalled = (id: number) => {
    this.setSkills(this.skills.map((skill) => ({ ...skill, justInstalled: skill.id === id })));

    window.setTimeout(() => {
      this.setSkills(
        this.skills.map((skill) => (skill.justInstalled ? { ...skill, justInstalled: undefined } : skill))
      );
    }, 2000);
  };
  /**
   * 启动 GitHub 安装任务（refinements-v0.1.2 §4.4 方案 B）。
   * 契约变化：POST /api/skills/install 不再同步返回 skill，而是 `{ task, task_id }`；
   * 本方法只负责建任务，进度与最终结果由调用方轮询 fetchSkillInstallTask，
   * 成功后由调用方刷新列表（避免这里再弹一条「任务已创建」的成功 toast 干扰进度态）。
   */
  installSkill = async ({ url }: { url: string }): Promise<SkillInstallTaskType | null> => {
    const response = await this.runRequest(API_ENDPOINTS.skills.install, 'POST', { url }, '安装 Skill 失败', true);

    if (response === null) {
      return null;
    }

    return (response?.data?.task ?? null) as SkillInstallTaskType | null;
  };
  uploadSkill = async (file: File): Promise<SkillType | null> => {
    const formData = new FormData();
    formData.append('file', file);

    const response = await this.runRequest(API_ENDPOINTS.skills.upload, 'POST', formData, '上传 Skill 失败');

    if (response === null) {
      return null;
    }

    const installed = (response?.data?.skill ?? null) as SkillType | null;
    await this.fetchSkills();
    if (installed) {
      this.markSkillJustInstalled(installed.id);
    }
    return installed;
  };
  deleteSkills = async (ids: number[]) => {
    const response = await this.runRequest(API_ENDPOINTS.skills.deleteSkills, 'POST', { ids }, '删除 Skill 失败');

    if (response === null) {
      return false;
    }

    const deletedIDs: number[] = Array.isArray(response?.data?.ids) ? (response.data.ids as number[]) : ids;
    const deletedIDSet = new Set(deletedIDs);
    this.skills = this.skills.filter((skill) => !deletedIDSet.has(skill.id));

    this.fetchSkills();
    return true;
  };
  updateSkillTags = async (ids: number[], tags: number[]) => {
    const response = await this.runRequest(API_ENDPOINTS.skills.tags, 'PATCH', { ids, tags }, '更新 Skill 标签失败');

    if (response === null) {
      return false;
    }

    this.fetchSkills();
    return true;
  };
  /**
   * 检查更新。传 ids 只检查所选项，不传则检查全部 GitHub 来源 Skill。
   * 后端整批返回成功（单个失败进 failed），所以成功提示由调用方按 updates 决定。
   */
  checkSkillUpdates = async (ids?: number[]): Promise<SkillUpdateType[] | null> => {
    const targetIDs = Array.isArray(ids) && ids.length > 0 ? ids : null;
    const response = await this.runRequest(
      API_ENDPOINTS.skills.checkUpdates,
      'POST',
      targetIDs ? { ids: targetIDs } : {},
      '检查 Skill 更新失败',
      true
    );

    if (response === null) {
      return null;
    }

    const updates = (response?.data?.updates ?? []) as SkillUpdateType[];
    const updatedIDSet = new Set(updates.map((update) => update.id));
    // 只覆盖本次检查过的行，批量检查不能把未参与检查的 hasUpdate 清掉
    const checkedIDSet = targetIDs === null ? null : new Set(targetIDs);

    this.skills = this.skills.map((skill) =>
      checkedIDSet === null || checkedIDSet.has(skill.id) ? { ...skill, hasUpdate: updatedIDSet.has(skill.id) } : skill
    );

    return updates;
  };
  /**
   * 更新到最新（refinements-v0.1.3 R14）。
   * 成功提示沿用后端 message（「已更新 …」/「已是最新版本」）；失败在这里统一归类并弹一次 toast，
   * 调用方只按 { ok, updated, reason } 消费，不重复提示。
   */
  updateSkill = async (id: number): Promise<SkillUpdateResultType> => {
    let failure: unknown = null;

    const response = await this.runRequest(
      API_ENDPOINTS.skills.update,
      'POST',
      { id },
      '更新 Skill 失败',
      false,
      true,
      (reason) => {
        failure = reason;
      }
    );

    if (response === null) {
      if (isNetworkUpdateFailure(failure)) {
        toast.error(NETWORK_UPDATE_FAILURE_MESSAGE, {
          position: 'top-center',
          action: { label: '去设置 → 网络', onClick: () => this.openSettings('network') },
        });

        return { ok: false, updated: false, reason: 'network', message: NETWORK_UPDATE_FAILURE_MESSAGE };
      }

      const message = failure instanceof Error && failure.message.trim() !== '' ? failure.message : '更新 Skill 失败';
      toast.error(message, { position: 'top-center' });

      return { ok: false, updated: false, reason: 'server', message };
    }

    const updated = Number(response?.data?.updated ?? 0) > 0;

    // 只有真的更新了才需要刷新列表（未更新的行没有变化，省一次请求）
    if (updated) {
      this.fetchSkills();
    }

    return {
      ok: true,
      updated,
      reason: null,
      message: typeof response?.message === 'string' ? response.message : null,
    };
  };
  exportSkill = async (id: number) => {
    const skill = this.skills.find((item) => item.id === id);
    const fileName = `${skill?.name ?? `skill-${id}`}.zip`;

    /** 下载走二进制通道，不走 runRequest（JSON 专用）；错误分支要尽量把带码的 message 透传给用户 */
    const readErrorMessage = async (response: Response): Promise<string> => {
      const fallback = '导出 Skill 失败';

      try {
        const data = await response.clone().json();
        if (typeof data?.message === 'string' && data.message !== '') {
          return data.message;
        }
      } catch {
        // Accept 是 application/zip，框架异常出口返回的是错误页 HTML，改从文本里抠错误码
      }

      try {
        const text = await response.text();
        const matched = text.match(/\[SL-[A-Z]+-\d{4}\][^<]*/);
        if (matched) {
          return matched[0].trim();
        }
      } catch {
        // 读取失败就回落默认文案
      }

      return fallback;
    };

    try {
      const response = await fetch(API_ENDPOINTS.skills.exportSkill(id), {
        method: 'GET',
        headers: {
          Accept: 'application/zip',
          'X-CSRF-TOKEN': getCookie('CSRF-TOKEN'),
        },
      });

      if (!response.ok) {
        toast.error(await readErrorMessage(response), { position: 'top-center' });
        return false;
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      toast.success('Skill 已成功导出', { position: 'top-center' });
      return true;
    } catch {
      toast.error('导出 Skill 失败', { position: 'top-center' });
      return false;
    }
  };
  fetchSkillDetail = async (id: number): Promise<SkillDetailType | null> => {
    const response = await this.runRequest(API_ENDPOINTS.skills.detail(id), 'GET', {}, '获取 Skill 详情失败');

    if (response === null) {
      return null;
    }

    return (response?.data ?? null) as SkillDetailType | null;
  };

  /* ----------------------------- 待办数据（PRD docs/prd/todo.md §6.2 / §6.3） ----------------------------- */

  /**
   * 待办列表（GET /api/todos）：data() 裸数组，按 created_at DESC 全量返回。
   * 失败时保留上一次的数据（不清空已有列表），只由 runRequest 弹错误 toast。
   */
  fetchTodos = async (): Promise<TodoType[] | null> => {
    this.todosLoading = true;

    try {
      const data = await this.runRequest(API_ENDPOINTS.todos.list, 'GET', {}, '获取待办失败');

      if (data === null) {
        return null;
      }

      const todos = (Array.isArray(data) ? data : []) as TodoType[];
      this.todos = todos;
      this.todosLoaded = true;

      return todos;
    } finally {
      this.todosLoading = false;
    }
  };

  /** 待办列表的 ensure 入口（R20）：侧栏徽章与待办外壳共用，避免重复请求 */
  ensureTodosLoaded = (): Promise<unknown> => {
    if (this.todosLoaded) {
      return Promise.resolve();
    }
    return dedupeRequest('todos', () => this.fetchTodos());
  };

  /**
   * 新增待办（POST /api/todos）：服务端返回完整行（含 created_at），
   * 直接 unshift 到顶部即可与「最新在上」一致，不整表重拉。
   */
  createTodo = async (text: string): Promise<TodoType | null> => {
    const response = await this.runRequest(API_ENDPOINTS.todos.create, 'POST', { text }, '添加待办失败');

    if (response === null) {
      return null;
    }

    const todo = (response?.data?.todo ?? null) as TodoType | null;
    if (todo === null) {
      return null;
    }

    this.todos = [todo, ...this.todos];

    return todo;
  };

  /**
   * 切换完成状态（PATCH /api/todos，只传 { id, done }，不支持改文字）。
   * 乐观更新 + 失败回滚：勾选要即时反馈（行立刻移入 / 移出已完成区），
   * 但请求失败时不能留下「看起来已完成、库里没有」的残留，因此整体还原上一次数组。
   * 成功后用服务端返回的行就地替换，确保 done_at / updated_at 以服务端为准。
   * 勾选完成刻意不弹成功 toast（PRD §5.5：行消失 + 计数变化即为反馈）。
   */
  updateTodo = async (id: number, done: boolean): Promise<boolean> => {
    const previous = this.todos;
    this.todos = this.todos.map((todo) => (todo.id === id ? { ...todo, done } : todo));

    const response = await this.runRequest(API_ENDPOINTS.todos.update, 'PATCH', { id, done }, '更新待办失败', true);

    if (response === null) {
      this.todos = previous;
      return false;
    }

    const todo = (response?.data?.todo ?? null) as TodoType | null;
    if (todo !== null) {
      this.todos = this.todos.map((item) => (item.id === todo.id ? todo : item));
    }

    return true;
  };

  /** 删除单条待办（POST /api/todos/delete，id 走请求体）：先本地移除，失败回滚 */
  deleteTodo = async (id: number): Promise<boolean> => {
    const previous = this.todos;
    this.todos = this.todos.filter((todo) => todo.id !== id);

    const response = await this.runRequest(API_ENDPOINTS.todos.delete, 'POST', { id }, '删除待办失败');

    if (response === null) {
      this.todos = previous;
      return false;
    }

    return true;
  };

  /** 清除已完成（POST /api/todos/clear-done）：先本地过滤掉 done 行，失败回滚 */
  clearDoneTodos = async (): Promise<boolean> => {
    const previous = this.todos;
    this.todos = this.todos.filter((todo) => !todo.done);

    const response = await this.runRequest(API_ENDPOINTS.todos.clearDone, 'POST', {}, '清除已完成待办失败');

    if (response === null) {
      this.todos = previous;
      return false;
    }

    return true;
  };

  /* ----------------------------- 记事数据（refinements-v0.1.3 R8） ----------------------------- */

  /**
   * 记事列表（GET /api/notes）：data() 裸数组，按 created_at DESC 全量返回。
   * 口径同 fetchTodos：失败时保留上一次的数据，只由 runRequest 弹错误 toast。
   */
  fetchNotes = async (): Promise<NoteType[] | null> => {
    this.notesLoading = true;

    try {
      const data = await this.runRequest(API_ENDPOINTS.notes.list, 'GET', {}, '获取随手记失败');

      if (data === null) {
        return null;
      }

      const notes = (Array.isArray(data) ? data : []) as NoteType[];
      this.notes = notes;
      this.notesLoaded = true;

      return notes;
    } finally {
      this.notesLoading = false;
    }
  };

  /** 记事列表的 ensure 入口（R20）：页签内进入时复用缓存与在途请求 */
  ensureNotesLoaded = (): Promise<unknown> => {
    if (this.notesLoaded) {
      return Promise.resolve();
    }
    return dedupeRequest('notes', () => this.fetchNotes());
  };

  /**
   * 新增随手记（POST /api/notes）：服务端返回完整行（含 created_at / 派生标题），
   * 直接 unshift 到顶部即可与「最新在上」一致，不整表重拉。
   * title 为空时后端按内容首行派生，这里原样传空串，不在前端另算一份。
   */
  createNote = async (title: string, content: string): Promise<NoteType | null> => {
    const response = await this.runRequest(API_ENDPOINTS.notes.create, 'POST', { title, content }, '保存随手记失败');

    if (response === null) {
      return null;
    }

    const note = (response?.data?.note ?? null) as NoteType | null;
    if (note === null) {
      return null;
    }

    this.notes = [note, ...this.notes];

    return note;
  };

  /**
   * 编辑随手记（PATCH /api/notes，{ id, title, content }）。
   * 乐观更新 + 失败回滚：先就地替换，失败还原上一次数组；
   * 成功后用服务端返回的行替换，确保 updated_at / 派生标题以服务端为准。
   */
  updateNote = async (id: number, title: string, content: string): Promise<boolean> => {
    const previous = this.notes;
    this.notes = this.notes.map((note) => (note.id === id ? { ...note, title, content } : note));

    const response = await this.runRequest(
      API_ENDPOINTS.notes.update,
      'PATCH',
      { id, title, content },
      '更新随手记失败'
    );

    if (response === null) {
      this.notes = previous;
      return false;
    }

    const note = (response?.data?.note ?? null) as NoteType | null;
    if (note !== null) {
      this.notes = this.notes.map((item) => (item.id === note.id ? note : item));
    }

    return true;
  };

  /** 删除随手记（POST /api/notes/delete，id 走请求体）：先本地移除，失败回滚 */
  deleteNote = async (id: number): Promise<boolean> => {
    const previous = this.notes;
    this.notes = this.notes.filter((note) => note.id !== id);

    const response = await this.runRequest(API_ENDPOINTS.notes.delete, 'POST', { id }, '删除随手记失败');

    if (response === null) {
      this.notes = previous;
      return false;
    }

    return true;
  };

  /* ----------------------------- 账号库数据（PRD §8.2） ----------------------------- */

  setAccounts = (val: AccountType[]) => {
    this.accounts = val;
  };

  /** 把一次列表结果的平台去重合并进「已见平台」（R32 累积候选，筛选态同样合并） */
  mergeSeenPlatforms = (accounts: AccountType[]) => {
    const merged = new Set(this.seenPlatforms);
    for (const account of accounts) {
      const platform = account.platform?.trim();
      if (platform) {
        merged.add(platform);
      }
    }
    if (merged.size !== this.seenPlatforms.length) {
      this.seenPlatforms = [...merged].sort((a, b) => a.localeCompare(b));
    }
  };

  clearCurrentAccount = () => {
    this.currentAccount = null;
  };

  /**
   * 账号列表（GET /api/accounts）。
   *
   * 不传分页参数时后端返回全量（与 Skill 列表一致），侧栏平台计数正是从全量数据派生，
   * 因此默认不传分页；调用方显式传入 platform / group / search 时，
   * total 与 accounts 都只覆盖过滤后的结果。
   */
  fetchAccounts = async (params: AccountListParamsType = {}): Promise<AccountType[] | null> => {
    const query = new URLSearchParams();

    if (params.search) {
      query.set('search', params.search);
    }
    if (params.platform) {
      query.set('platform', params.platform);
    }
    if (params.group) {
      query.set('group', String(params.group));
    }
    if (params.sort) {
      query.set('sort', params.sort);
    }
    if (params.order) {
      query.set('order', params.order);
    }
    if (params.page) {
      query.set('page', String(params.page));
    }
    if (params.perPage) {
      query.set('per-page', String(params.perPage));
    }

    const queryString = query.toString();
    const endpoint = queryString === '' ? API_ENDPOINTS.accounts.list : `${API_ENDPOINTS.accounts.list}?${queryString}`;
    // 先记下查询条件：后续写操作按同一条件刷新，避免用户眼前的筛选 / 排序被重置
    this.accountListParams = params;

    const response = await this.runRequest(endpoint, 'GET', {}, '获取账号列表失败');

    if (response === null) {
      return null;
    }

    const accounts = (response?.data?.accounts ?? []) as AccountType[];
    this.setAccounts(accounts);
    // R32：平台候选按会话累积，带筛选的请求同样合并，避免候选被当前筛选缩小
    this.mergeSeenPlatforms(accounts);
    this.accountTotal = Number(response?.data?.total ?? accounts.length);
    // R91：平台计数由后端按全量账号聚合，带筛选的响应里这份计数同样完整
    this.accountPlatformCounts = (response?.data?.platform_counts ?? []) as AccountPlatformCountType[];
    this.accountsLoaded = true;
    // 记录本次成功结果的查询签名：ensureAccountsLoaded 据此判断缓存能否复用
    this.accountQuerySignature = buildAccountQuerySignature(params);
    // 分组字典改由服务端字典接口提供（refinements-v0.1.2 §3.2）：随列表静默刷新一次，
    // 账号库未初始化时后端 409 不弹错误 toast，失败时保留上一次的字典
    void this.fetchAccountGroups();

    return accounts;
  };

  /**
   * 账号库锁定页统计（GET /api/accounts/stats，R91）。
   *
   * 只返回总数 / 已开 2FA 数 / 平台数，不含任何账号内容；服务端本来也没有 DEK，
   * 所以锁定态可以直接拉取，不需要解锁。失败静默（保留上一次统计），
   * 由锁定页回落到 0，不打断解锁流程。
   */
  fetchAccountStats = async (): Promise<AccountVaultStatsType | null> => {
    const response = await this.runRequest(API_ENDPOINTS.accounts.stats, 'GET', {}, '获取账号库统计失败', true, true);

    if (response === null) {
      return null;
    }

    const data = response?.data ?? {};
    this.accountStats = {
      total: Number(data.total ?? 0),
      totpEnabled: Number(data.totp_enabled ?? 0),
      platforms: Number(data.platform_count ?? 0),
    };

    return this.accountStats;
  };

  /**
   * 账号列表的 ensure 入口（R20）。
   *
   * 调用分工（避免页面与侧栏互相覆盖）：
   * - 已解锁时由 `AccountVaultList` 按 URL 筛选条件（search / platform / sort / order）调用；
   * - 锁定态页面不挂列表，由 `AppSidebar` 调用无参版本，保证侧栏平台计数仍可见（PRD §10.1）。
   *
   * 缓存复用：已加载且查询签名与参数完全一致时直接返回，不再发请求；
   * 不同签名按 `accounts:<签名>` 各自去重，同一条件的并发调用只发一次。
   * 调用方必须先确认账号库已初始化（`vault.initialized === true`），未初始化时后端 409。
   */
  ensureAccountsLoaded = (params: AccountListParamsType = {}): Promise<unknown> => {
    const signature = buildAccountQuerySignature(params);
    if (this.accountsLoaded && this.accountQuerySignature === signature) {
      return Promise.resolve();
    }

    return dedupeRequest(`accounts:${signature}`, () => this.fetchAccounts(params));
  };

  /**
   * 账号分组字典（GET /api/account-groups）。
   *
   * 字典由后端 LEFT JOIN 计数，为 0 的分组也会返回（设置页要展示并允许删除）；
   * 拉取静默（不弹成功 / 失败 toast）：账号库未解锁时后端 409，交给页面自己的锁定态说明。
   */
  fetchAccountGroups = async (): Promise<GroupDictItemType[]> => {
    const response = await this.runRequest(API_ENDPOINTS.accountGroups.list, 'GET', {}, '获取账号分组失败', true, true);

    if (response === null) {
      return this.accountGroups;
    }

    this.accountGroups = (response?.data?.groups ?? []) as GroupDictItemType[];

    return this.accountGroups;
  };

  /** 新增账号分组（POST /api/account-groups）：重名由后端 400，toast 走统一请求层 */
  createAccountGroup = async (name: string): Promise<boolean> => {
    const response = await this.runRequest(API_ENDPOINTS.accountGroups.create, 'POST', { name }, '创建账号分组失败');

    if (response === null) {
      return false;
    }

    await this.fetchAccountGroups();

    return true;
  };

  /** 重命名账号分组（PATCH /api/account-groups）：只改字典行，账号按 group_id 关联、无需级联更新 */
  renameAccountGroup = async (id: number, name: string): Promise<boolean> => {
    const response = await this.runRequest(
      API_ENDPOINTS.accountGroups.update,
      'PATCH',
      { id, name },
      '重命名账号分组失败'
    );

    if (response === null) {
      return false;
    }

    await this.fetchAccountGroups();

    return true;
  };

  /** 删除账号分组（POST /api/account-groups/delete）：非空分组与最后一个分组由后端 400 拦截 */
  deleteAccountGroup = async (id: number): Promise<boolean> => {
    const response = await this.runRequest(API_ENDPOINTS.accountGroups.delete, 'POST', { id }, '删除账号分组失败');

    if (response === null) {
      return false;
    }

    await this.fetchAccountGroups();

    return true;
  };

  /** 账号详情（含授权关系）；密文原样交给调用方解密，本 store 不做任何解密 */
  fetchAccountDetail = async (id: number): Promise<AccountDetailType | null> => {
    const response = await this.runRequest(API_ENDPOINTS.accounts.detail(id), 'GET', {}, '获取账号详情失败');

    if (response === null) {
      return null;
    }

    const account = (response?.data?.account ?? null) as AccountDetailType | null;
    this.currentAccount = account;

    return account;
  };

  /**
   * 旧备注迁移专用：拉全量账号（带 secrets 密文），不改动当前列表状态。
   *
   * 不能复用 fetchAccounts()——它会把带筛选的列表覆盖成全量结果（R20 的缓存语义）。
   * 静默失败：迁移是后台行为，网络异常时保留密文并在界面显示「备注待迁移」即可。
   */
  fetchAccountsForNotesMigration = async (): Promise<AccountType[] | null> => {
    const response = await this.runRequest(API_ENDPOINTS.accounts.list, 'GET', {}, '获取账号列表失败', true, true);

    if (response === null) {
      return null;
    }

    return (response?.data?.accounts ?? []) as AccountType[];
  };

  /**
   * 旧备注迁移写回（R88）：把解密后的明文备注 PATCH 回 notes 列。
   * 后端收到 notes 时会同时清空 notes_ct / notes_iv，迁移一次即收敛。
   */
  migrateAccountNote = async (id: number, notes: string): Promise<boolean> => {
    const response = await this.runRequest(
      API_ENDPOINTS.accounts.update,
      'PATCH',
      { id, notes },
      '更新账号备注失败',
      true,
      true
    );

    return response !== null;
  };

  createAccount = async (payload: AccountInputType): Promise<AccountType | null> => {
    const response = await this.runRequest(API_ENDPOINTS.accounts.create, 'POST', payload, '创建账号失败');

    if (response === null) {
      return null;
    }

    // 刷新列表：侧栏平台计数与列表排序都要按新数据重算
    await this.fetchAccounts(this.accountListParams);

    return (response?.data?.account ?? null) as AccountType | null;
  };

  /**
   * 更新账号（PATCH 部分更新：未传字段保持原值）。
   *
   * skipSuccessMessage 供「新建后补写密文」使用：那一跳是创建流程的第二步，
   * 再弹一次「账号更新成功」会让用户困惑，此时只保留创建的提示。
   */
  updateAccount = async (
    id: number,
    payload: Partial<AccountInputType>,
    skipSuccessMessage: boolean = false
  ): Promise<boolean> => {
    // id 放请求体：后端从「JSON 体 + 查询参数」的合并入参里读 id
    const response = await this.runRequest(
      API_ENDPOINTS.accounts.update,
      'PATCH',
      { id, ...payload },
      '更新账号失败',
      skipSuccessMessage
    );

    if (response === null) {
      return false;
    }

    await this.fetchAccounts(this.accountListParams);

    return true;
  };

  deleteAccounts = async (ids: number[]): Promise<boolean> => {
    const response = await this.runRequest(API_ENDPOINTS.accounts.delete, 'POST', { ids }, '删除账号失败');

    if (response === null) {
      return false;
    }

    await this.fetchAccounts(this.accountListParams);

    return true;
  };

  /**
   * 授权关系增改删。授权数据只存在于账号详情里（列表不返回），
   * 所以这里不做列表刷新，由详情页按需重新拉取。
   */
  createAuthorization = async (payload: AuthorizationInputType): Promise<AccountAuthorizationType | null> => {
    const response = await this.runRequest(
      API_ENDPOINTS.accounts.authorizations.create,
      'POST',
      payload,
      '创建授权失败'
    );

    if (response === null) {
      return null;
    }

    return (response?.data?.authorization ?? null) as AccountAuthorizationType | null;
  };

  updateAuthorization = async (id: number, payload: Partial<AuthorizationInputType>): Promise<boolean> => {
    const response = await this.runRequest(
      API_ENDPOINTS.accounts.authorizations.update,
      'POST',
      { id, ...payload },
      '更新授权失败'
    );

    return response !== null;
  };

  deleteAuthorization = async (ids: number[]): Promise<boolean> => {
    const response = await this.runRequest(
      API_ENDPOINTS.accounts.authorizations.delete,
      'POST',
      { ids },
      '删除授权失败'
    );

    return response !== null;
  };

  /* ----------------------------- 服务器监控数据（PRD §6 用户态接口） ----------------------------- */

  setServers = (val: ServerItemType[]) => {
    this.servers = val;
  };

  /**
   * 服务器列表（GET /api/servers）。
   *
   * 不传参数时后端返回全量；显式传入 search / group / sort / order 时下推后端
   * （与账号库 fetchAccounts 带参一致——后端在内存里完成筛选与排序后返回全量结果，
   * 分页由前端做）。分组计数按搜索命中全集统计，不受分组筛选影响（后端口径），
   * 侧栏因此能在筛选某一分组时仍看到其他分组的计数。
   */
  fetchServers = async (params: ServerListParamsType = {}): Promise<ServerItemType[] | null> => {
    const query = new URLSearchParams();

    if (params.search) {
      query.set('search', params.search);
    }
    if (params.group) {
      query.set('group', params.group);
    }
    if (params.sort) {
      query.set('sort', params.sort);
    }
    if (params.order) {
      query.set('order', params.order);
    }

    const queryString = query.toString();
    const endpoint = queryString === '' ? API_ENDPOINTS.servers.list : `${API_ENDPOINTS.servers.list}?${queryString}`;
    // 先记下查询条件：后续写操作按同一条件刷新，避免用户眼前的筛选 / 排序被重置
    this.serverListParams = params;
    this.serversLoading = true;

    try {
      const response = await this.runRequest(endpoint, 'GET', {}, '获取服务器列表失败');

      if (response === null) {
        return null;
      }

      const servers = (response?.data?.servers ?? []) as ServerItemType[];
      this.setServers(servers);
      this.serverTotal = Number(response?.data?.total ?? servers.length);
      this.serverGroups = (response?.data?.groups ?? {}) as ServerGroupCountsType;
      this.serversLoaded = true;

      return servers;
    } finally {
      this.serversLoading = false;
    }
  };

  /**
   * 服务器列表 + 分组字典的 ensure 入口（R20）：侧栏计数与列表页共用同一次在途请求。
   * 服务器状态由 agent 实时上报，这里**不做已加载短路**——每次进入路由都刷新一次，
   * 但同一帧内的并发调用仍只发一次请求。
   */
  ensureServersLoaded = (): Promise<unknown> => {
    return Promise.all([
      dedupeRequest('servers', () => this.fetchServers(this.serverListParams)),
      dedupeRequest('serverGroups', () => this.fetchServerGroups()),
    ]);
  };

  /**
   * 客户端筛选排序（PRD §5.5 工具栏 / 侧栏）：在已加载的全量数据上本地完成，
   * 与账号库平台 / 分组过滤同一处理方式——同等条件也可下推后端（fetchServers 带参），
   * 这里提供本地版本供即时过滤（搜索输入不必每敲一个字都发一次请求）。
   *
   * 口径与后端 ServersGetController::sortServers 逐条对齐：
   * - 搜索覆盖名称 / 备注 / IP，不区分大小写；
   * - 状态排序「在线优先」：online > offline > pending > paused，缺省 asc；
   * - CPU / 内存无快照数据（等待连接）按 -1 参与比较，排在有数据的之后；
   * - 同键时按 id 倒序兜底，保证列表刷新时顺序稳定、可复现。
   */
  filterServers = (params: ServerListParamsType = {}): ServerItemType[] => {
    const keyword = (params.search ?? '').trim().toLowerCase();

    const filtered = this.servers.filter((server) => {
      if (params.group && server.group !== params.group) {
        return false;
      }
      if (keyword === '') {
        return true;
      }
      return (
        server.name.toLowerCase().includes(keyword) ||
        server.note.toLowerCase().includes(keyword) ||
        server.ip_address.toLowerCase().includes(keyword)
      );
    });

    const sort: ServerSortType = params.sort ?? 'id';
    // 缺省方向：状态按「在线优先」升序，其余倒序（与后端 parseSort 一致）
    const order: ServerOrderType = params.order ?? (sort === 'status' ? 'asc' : 'desc');
    const direction = order === 'asc' ? 1 : -1;

    return filtered.sort((left, right) => {
      let result: number;
      switch (sort) {
        case 'name':
          result = left.name.localeCompare(right.name, undefined, { sensitivity: 'base' });
          break;
        case 'group':
          result = left.group.localeCompare(right.group, undefined, { sensitivity: 'base' });
          break;
        case 'status':
          result = SERVER_STATUS_ORDER.indexOf(left.status) - SERVER_STATUS_ORDER.indexOf(right.status);
          break;
        case 'cpu':
          result = (left.latest?.cpu ?? -1) - (right.latest?.cpu ?? -1);
          break;
        case 'mem':
          result = (left.latest?.mem_used ?? -1) - (right.latest?.mem_used ?? -1);
          break;
        case 'last_report_at':
          result = String(left.last_report_at ?? '').localeCompare(String(right.last_report_at ?? ''));
          break;
        case 'created_at':
          result = String(left.created_at ?? '').localeCompare(String(right.created_at ?? ''));
          break;
        case 'updated_at':
          result = String(left.updated_at ?? '').localeCompare(String(right.updated_at ?? ''));
          break;
        default:
          result = left.id - right.id;
          break;
      }

      // 同键按 id 倒序兜底（新服务器在前），与后端一致
      return result === 0 ? right.id - left.id : direction * result;
    });
  };

  /**
   * 新增服务器（POST /api/servers）。
   * 返回体含 Token 明文与安装命令——仅此一次完整展示（PRD §5.6 / D6：丢失只能重置）。
   * 同时把明文记入会话内内存缓存（R66 方案 C），本次会话进入详情页可直接复制；
   * **不得**写入任何持久化存储。
   */
  createServer = async (payload: ServerInputType): Promise<ServerCreateResultType | null> => {
    const response = await this.runRequest(API_ENDPOINTS.servers.create, 'POST', payload, '创建服务器失败');

    if (response === null) {
      return null;
    }

    const server = response?.data?.server as ServerWithStatusType;
    const token = response?.data?.token as string;
    const installCommand = response?.data?.install_command as string;
    rememberAgentToken(server.id, token);

    await this.fetchServers(this.serverListParams);

    return { server, token, install_command: installCommand };
  };

  /**
   * 更新服务器（PATCH 部分更新：未传字段保持原值，后端 parsePatch 语义）。
   * id 走查询串（框架会把 $_GET 合并进入参），字段走请求体。
   * 成功后按当前查询条件刷新列表：暂停 / 恢复会改变状态判定与排序位置，
   * 与账号库 updateAccount 同一处理方式。
   *
   * options.silent：跳过通用成功 toast（runRequest 的 skipSuccessMessage）。暂停 / 恢复
   * 专用——状态已由按钮文案、状态徽章与提示条三处表达，再弹顶部 toast 会遮挡详情页头部
   * （refinements §4.2）；失败 toast 不受影响。
   */
  updateServer = async (
    id: number,
    payload: ServerUpdateType,
    options: { silent?: boolean } = {}
  ): Promise<boolean> => {
    const response = await this.runRequest(
      API_ENDPOINTS.servers.update(id),
      'PATCH',
      payload,
      '更新服务器失败',
      options.silent === true
    );

    if (response === null) {
      return false;
    }

    await this.fetchServers(this.serverListParams);

    return true;
  };

  /** 删除服务器（POST /api/servers/delete）：连同历史数据一并级联删除，二次确认由弹窗完成 */
  deleteServer = async (id: number): Promise<boolean> => {
    const response = await this.runRequest(API_ENDPOINTS.servers.delete(id), 'POST', {}, '删除服务器失败');

    if (response === null) {
      return false;
    }

    await this.fetchServers(this.serverListParams);

    return true;
  };

  /** 服务器详情：基本信息 + 系统信息 + 连接状态 + 最新 Docker 快照（GET /api/servers/detail） */
  fetchServerDetail = async (id: number): Promise<ServerDetailType | null> => {
    this.serverDetailLoading = true;

    try {
      const response = await this.runRequest(API_ENDPOINTS.servers.detail(id), 'GET', {}, '获取服务器详情失败');

      if (response === null) {
        return null;
      }

      const detail = (response?.data ?? null) as ServerDetailType | null;
      this.currentServer = detail;

      return detail;
    } finally {
      this.serverDetailLoading = false;
    }
  };

  /**
   * 历史指标序列（GET /api/servers/metrics）。
   * range 必传且限白名单四档（后端对缺失 / 非法值一律 400：静默回落默认档会让图表
   * 展示错范围的数据，比报错更难排查）；30d 档为服务端小时聚合，与明细档字段同构。
   */
  fetchServerMetrics = async (id: number, range: ServerRangeType): Promise<ServerMetricsSeriesType | null> => {
    this.serverMetricsLoading = true;

    try {
      const response = await this.runRequest(API_ENDPOINTS.servers.metrics(id, range), 'GET', {}, '获取服务器指标失败');

      if (response === null) {
        return null;
      }

      const series = (response?.data ?? null) as ServerMetricsSeriesType | null;
      this.serverMetrics = series;

      return series;
    } finally {
      this.serverMetricsLoading = false;
    }
  };

  /**
   * 重置 Agent Token（POST /api/servers/token）：旧 Token 立即失效，新明文仅此次返回。
   * 响应体含凭据材料，后端已置 no-store；返回值只进调用方内存态，同时记入会话内缓存
   * （R66 方案 C）供接入信息卡直接复制，不写入 localStorage 等持久化存储。
   */
  resetServerToken = async (id: number): Promise<ServerTokenResponseType | null> => {
    const response = await this.runRequest(API_ENDPOINTS.servers.token(id), 'POST', {}, '重置 Token 失败');

    if (response === null) {
      return null;
    }

    const token = response?.data?.token as string;
    rememberAgentToken(id, token);

    return {
      token,
      install_command: response?.data?.install_command as string,
    };
  };

  /* ----------------------------- 服务器分组字典（refinements-v0.1.2 §3.2） ----------------------------- */

  /**
   * 服务器分组字典（GET /api/servers/groups）：返回 { id, name, sort, count }[]。
   * 静默拉取（不弹 toast）——侧栏 / 表单在页面加载时顺带刷新，失败保留上次字典。
   */
  fetchServerGroups = async (): Promise<GroupDictItemType[] | null> => {
    const response = await this.runRequest(API_ENDPOINTS.servers.groups, 'GET', {}, '获取服务器分组失败', true, true);

    if (response === null) {
      return null;
    }

    const groups = (response?.data?.groups ?? []) as GroupDictItemType[];
    this.serverGroupDict = groups;
    this.serverGroupsLoaded = true;

    return groups;
  };

  /** 新增服务器分组（POST /api/servers/groups）：重名由后端 400 */
  createServerGroup = async (name: string): Promise<boolean> => {
    const response = await this.runRequest(API_ENDPOINTS.servers.groups, 'POST', { name }, '创建服务器分组失败');

    if (response === null) {
      return false;
    }

    await this.fetchServerGroups();
    // 分组计数随字典变化，列表按当前筛选条件刷新一次（与其它服务器写操作一致）
    await this.fetchServers(this.serverListParams);

    return true;
  };

  /** 重命名服务器分组（PATCH /api/servers/groups）：后端单事务同步字典与 servers.group_name */
  renameServerGroup = async (id: number, name: string): Promise<boolean> => {
    const response = await this.runRequest(API_ENDPOINTS.servers.groups, 'PATCH', { id, name }, '重命名服务器分组失败');

    if (response === null) {
      return false;
    }

    await this.fetchServerGroups();
    // 服务器按名称存分组，重命名后列表里的分组名与计数都要重拉
    await this.fetchServers(this.serverListParams);

    return true;
  };

  /** 删除服务器分组（POST /api/servers/groups/delete）：非空分组由后端 400 拦截；最后一个空分组可删 */
  deleteServerGroup = async (id: number): Promise<boolean> => {
    // 删除前先记下分组名：若侧栏正筛掉该分组，删除后要回落为全部（否则列表会一直为空）
    const deletedName = this.serverGroupDict.find((group) => group.id === id)?.name ?? null;
    const response = await this.runRequest(API_ENDPOINTS.servers.deleteGroup, 'POST', { id }, '删除服务器分组失败');

    if (response === null) {
      return false;
    }

    await this.fetchServerGroups();

    const nextParams = { ...this.serverListParams };
    if (deletedName !== null && nextParams.group === deletedName) {
      delete nextParams.group;
    }
    await this.fetchServers(nextParams);

    return true;
  };

  /**
   * Skill 安装任务状态（GET /api/skills/install/status?task-id=）。
   * 安装改为「建任务 + 异步 worker」后，进度轮询走这里（task15 消费）；
   * 轮询期间失败不弹 toast（skipSuccessMessage / skipErrorMessage 都开），
   * 由弹窗按最后一次成功响应决定展示，避免网络抖动刷屏。
   */
  fetchSkillInstallTask = async (taskId: number): Promise<SkillInstallTaskType | null> => {
    const response = await this.runRequest(
      API_ENDPOINTS.skills.installStatus(taskId),
      'GET',
      {},
      '获取 Skill 安装进度失败',
      true,
      true
    );

    if (response === null) {
      return null;
    }

    return (response?.data?.task ?? null) as SkillInstallTaskType | null;
  };

  getUser = async (noErrorEmit: boolean = false) => {
    const response = await this.runRequest(
      API_ENDPOINTS.settings.getUser,
      'GET',
      {},
      '获取用户信息失败',
      true,
      noErrorEmit
    );
    if (response === null) {
      return null;
    }

    if (!response?.data?.user) {
      return false;
    }

    this.setUser(response.data.user);
    return true;
  };

  createUser = async (values: CreateUserType) => {
    const response = await this.runRequest(API_ENDPOINTS.settings.create, 'POST', values, '创建用户失败');

    if (response === null || !response?.data?.user) {
      return false;
    }

    this.setUser(response.data.user);
    this.getAppInfo();
    return true;
  };

  updateUsername = async (values: UpdateUsernameType) => {
    const response = await this.runRequest(API_ENDPOINTS.settings.userName, 'PATCH', values, '更新用户名失败');

    if (response === null) {
      return false;
    }

    this.setUser({ ...this.user, ...{ username: values.username } });
    return true;
  };

  updatePassword = async (values: UpdatePasswordType) => {
    const response = await this.runRequest(API_ENDPOINTS.settings.password, 'PATCH', values, '更新密码失败');
    if (response === null) {
      return false;
    }
    return true;
  };

  deleteUser = () => {
    return this.runRequest(API_ENDPOINTS.settings.delete, 'DELETE', {}, '删除用户失败').then((response) => {
      if (response === null) {
        return;
      }
      this.unsetUser();
    });
  };
  logOut = () => {
    return this.runRequest(API_ENDPOINTS.auth.logout, 'POST', {}, '退出登录失败').then((response) => {
      if (response === null) {
        return;
      }
      this.setIsAuthRequired(true);
    });
  };

  login = async (values: LoginType) => {
    const response = await this.runRequest(API_ENDPOINTS.auth.login, 'POST', values, '登录失败');

    if (response === null || !response?.data?.user) {
      return;
    }

    this.setIsAuthRequired(false);
    this.setUser(response.data.user);
    this.getAppInfo();
  };
  initializeDatabase = async () => {
    return this.runRequest(API_ENDPOINTS.setup.setup, 'POST', {}, '初始化数据库失败').then((response) => {
      if (response === null) {
        return false;
      }
      this.setIsAuthRequired(false);
      this.setIsSetupRequired(false);
      return true;
    });
  };
  importPocketBookmarks = async (selectedFile: File) => {
    return await this.importBookmarks(selectedFile, 'pocket-zip', API_ENDPOINTS.importBookmarks.pocket);
  };

  importBrowserBookmarks = async (selectedFile: File) => {
    return await this.importBookmarks(
      selectedFile,
      'bookmark-file-html',
      API_ENDPOINTS.importBookmarks.browser,
      'browser'
    );
  };

  importRaindropIoBookmarks = async (selectedFile: File) => {
    return await this.importBookmarks(
      selectedFile,
      'bookmark-file-html',
      API_ENDPOINTS.importBookmarks.browser,
      'Raindrop.io'
    );
  };

  importBookmarks = async (selectedFile: File, inputName: string, endpointUrl: string, importSourceName?: string) => {
    const formData = new FormData();
    formData.append(inputName, selectedFile);
    if (importSourceName) {
      formData.append('import-source-name', importSourceName);
    }

    return await this.runRequest(endpointUrl, 'POST', formData, '导入书签失败').then((response) => {
      if (response === null) {
        return false;
      }
      this.setIsSettingsModalOpen(false);
      this.fetchItems();
      this.fetchTags();
      return true;
    });
  };

  exportData = async () => {
    const response = await this.runRequest(API_ENDPOINTS.exportData, 'GET', {}, '导出数据失败', true, false);

    if (response === null || !response.data) {
      return false;
    }

    const blob = new Blob([JSON.stringify(response.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `super-link-backup-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    toast.success('数据已成功导出', { position: 'top-center' });
    return true;
  };

  importData = async (selectedFile: File) => {
    const formData = new FormData();
    formData.append('backup-json', selectedFile);

    return await this.runRequest(API_ENDPOINTS.importData, 'POST', formData, '导入数据失败').then((response) => {
      if (response === null) return false;
      this.fetchItems();
      this.fetchTags();
      return true;
    });
  };

  /* ----------------------------- 备份 / 恢复（refinements §4） ----------------------------- */

  /**
   * 导出模块备份（GET /api/backup/<module>）。
   *
   * 响应体本身就是备份文件内容（后端 data() 裸对象 + no-store），拉到后直接序列化落盘，
   * 文件名与后端 BackupPayload::fileName 同规则：super-link-<module>-YYYYMMDD.json（本地日期）。
   * 成功不弹 toast——导出是设置页里的显式操作，成功文案归 UI 层（同 exportVault）。
   */
  exportBackup = async (module: BackupModuleType): Promise<boolean> => {
    const response = await this.runRequest(API_ENDPOINTS.backup.export[module], 'GET', {}, '导出备份失败', true, false);

    if (response === null) {
      return false;
    }

    const now = new Date();
    const pad = (value: number) => String(value).padStart(2, '0');
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;

    const blob = new Blob([JSON.stringify(response, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `super-link-${module}-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    return true;
  };

  /**
   * 预检恢复（POST /api/backup/<module>/restore，dry_run=1）：只读分类，不写库。
   * 返回后端 data（dry_run / mode / summary / items），由 UI 渲染逐条预览。
   */
  previewRestore = async (
    module: BackupModuleType,
    file: File,
    mode: BackupRestoreModeType,
    signal?: AbortSignal
  ): Promise<BackupRestoreResultType | null> => this.restoreRequest(module, file, mode, true, signal);

  /**
   * 执行恢复（POST /api/backup/<module>/restore）。
   * 成功 / 失败提示统一走后端 message（runRequest：成功弹 success、失败弹 error），
   * 不在这里吞异常；返回逐条结果与 summary 供 UI 展示。
   */
  restoreBackup = async (
    module: BackupModuleType,
    file: File,
    mode: BackupRestoreModeType,
    signal?: AbortSignal
  ): Promise<BackupRestoreResultType | null> => this.restoreRequest(module, file, mode, false, signal);

  /** 预检 / 执行共用的 multipart 上传（字段名与后端一致：file / mode / dry_run） */
  restoreRequest = async (
    module: BackupModuleType,
    file: File,
    mode: BackupRestoreModeType,
    dryRun: boolean,
    signal?: AbortSignal
  ): Promise<BackupRestoreResultType | null> => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('mode', mode);
    // 只在预检时传：后端 filter_var 认 '1' / 'true'，缺省按 false（执行）处理
    if (dryRun) {
      formData.append('dry_run', '1');
    }

    const response = await this.runRequest(
      API_ENDPOINTS.backup.restore[module],
      'POST',
      formData,
      dryRun ? '预检备份失败' : '恢复备份失败',
      false,
      false,
      undefined,
      signal
    );

    if (response === null) {
      return null;
    }

    const data = (response?.data ?? null) as
      | (BackupRestoreResultType & {
          new?: number;
          updated?: number;
          same?: number;
          skipped?: number;
          failed?: number;
        })
      | null;

    if (data === null) {
      return null;
    }

    // 预检按 refinements.md §4.5 返回扁平分类（{ new, same, skipped, ... }），
    // 执行返回 { items, summary }。这里统一补成 summary，UI 只认一种形状。
    // groups_created（服务器 / 账号库恢复自动建组数，refinements-v0.1.2 §3.4）在两种
    // 响应里都位于顶层，属于 BackupRestoreResultType 的可选字段，原样保留供 task9 展示。
    if (!data.summary) {
      data.summary = {
        new: data.new ?? 0,
        updated: data.updated,
        same: data.same ?? 0,
        skipped: data.skipped ?? 0,
        failed: data.failed ?? 0,
      };
    }

    // 归一化逐条列表：预检 / 执行响应缺 items 时兜底为空数组，
    // 避免 UI 读 preview.items.length 时因 undefined 崩溃（R92）
    if (!Array.isArray(data.items)) {
      data.items = [];
    }

    return data;
  };

  /**
   * 账号库元信息（GET /api/vault/meta）。
   * 未初始化时后端返回 200 + initialized=false，所以这里不做「无数据即错误」判断；
   * 网络/服务端异常返回 null，由 vaultStore 决定展示重试还是锁定页。
   */
  fetchVaultMeta = async (): Promise<VaultMetaType | null> => {
    const response = await this.runRequest(API_ENDPOINTS.vault.meta, 'GET', {}, '获取账号库信息失败', true, true);

    if (response === null) {
      return null;
    }

    return (response?.data ?? null) as VaultMetaType | null;
  };

  /**
   * 初始化账号库（首次设置主密码）。只上传 KDF 参数 + 盐 + 被包裹的 DEK，主密码不出浏览器。
   * 成功/失败提示由 vaultStore 统一处理（锁定页有自己的错误区，不用 toast）。
   *
   * 返回值：成功为 null，失败为带类型与具体 message 的归因（refinements-v0.1.2 §4.3），
   * 表单据此区分网络 / 服务端错误并允许重试，不再统一显示「请稍后重试」。
   */
  setupVault = async (payload: VaultMetaPayloadType): Promise<VaultSetupErrorType | null> => {
    let failure: unknown = null;
    const response = await this.runRequest(
      API_ENDPOINTS.vault.setup,
      'POST',
      payload,
      '初始化账号库失败',
      true,
      true,
      (reason) => {
        failure = reason;
      }
    );

    if (response !== null) {
      return null;
    }

    return describeVaultSetupFailure(failure);
  };

  /** 更换主密码：重新包裹同一把 DEK（旧主密码正确性由前端 GCM 校验判断） */
  changeMasterPassword = async (payload: VaultMetaPayloadType): Promise<boolean> => {
    const response = await this.runRequest(
      API_ENDPOINTS.vault.changeMaster,
      'POST',
      payload,
      '更换主密码失败',
      true,
      true
    );

    return response !== null;
  };

  /**
   * 重置账号库（删除 vault_meta，之后原密文永久不可解）。
   * 登录密码只在前端做二次确认，不发给服务端：后端 `VaultResetController` 明确不校验密码，
   * 只依赖登录态，避免密码校验逻辑出现两份实现。
   */
  resetVault = async (): Promise<boolean> => {
    const response = await this.runRequest(API_ENDPOINTS.vault.reset, 'POST', {}, '重置账号库失败', false, true);

    return response !== null;
  };

  /**
   * 导出加密备份 .slvault（GET /api/vault/export）。
   *
   * 后端返回的就是文件内容本身（裸 JSON，无 success 包裹），里面只有密文与 KDF 元信息；
   * 下载动作在前端完成（与 exportData 一致）：fetch 拿字节 -> Blob -> <a download>。
   * 成功后由调用方提示，这里不弹 toast——导入导出是设置页里的显式操作，文案归 UI 层。
   */
  exportVault = async (): Promise<boolean> => {
    const response = await this.runRequest(API_ENDPOINTS.vault.export, 'GET', {}, '导出账号库失败', true, false);

    if (response === null) {
      return false;
    }

    const blob = new Blob([JSON.stringify(response)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `super-link-vault-${new Date().toISOString().split('T')[0].replace(/-/g, '')}.slvault`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    return true;
  };

  /**
   * 导入加密备份 .slvault（POST /api/vault/import，multipart：file + mode）。
   *
   * 与 Skill 上传 / 书签导入同一套上传方式；mode 决定合并（merge）还是覆盖（replace）。
   * 主密码校验不在这里——由调用方先用 lib/vaultBackup.ts 在本地验完再上传。
   * 成功 / 失败提示走后端 message（runRequest 默认行为），调用方只需处理成功后的锁定与刷新。
   *
   * 返回本次自动新建的分组数（`groups_created`，refinements-v0.1.2 §3.4，与服务器恢复同口径），
   * 供导入完成提示展示「新增 N 个分组」；失败返回 null（与 runRequest 的 null 语义一致）。
   */
  importVault = async (selectedFile: File, mode: VaultImportModeType): Promise<number | null> => {
    const formData = new FormData();
    formData.append('file', selectedFile);
    formData.append('mode', mode);

    const response = await this.runRequest(API_ENDPOINTS.vault.import, 'POST', formData, '导入账号库失败');

    if (response === null) {
      return null;
    }

    return Number(response?.data?.groups_created ?? 0);
  };

  fetchUrlMetadata = async (url: string) => {
    return this.runRequest(
      '/api/url/fetch-metadata',
      'POST',
      { url: encodeURI(decodeURI(url)) },
      '从网址获取元数据失败'
    );
  };

  getAppInfo = async () => {
    const response = await this.runRequest(API_ENDPOINTS.appInfo, 'GET', {}, '获取应用信息失败', true, true);

    if (response === null || !response.data) {
      return;
    }

    this.appInfo = response.data;
    // 更新成功后的首次加载：消费一次性结果并提示
    this.consumeUpdateResult();
    return response.data;
  };

  /**
   * 消费「更新成功」的一次性结果。
   * 只有本次真正拉到的 installed_version 等于弹窗记录的目标版本才提示，
   * 防止刷新落空（例如用户手动刷新了中间态页面）造成虚假的成功提示。
   */
  consumeUpdateResult = () => {
    let raw: string | null = null;
    try {
      raw = sessionStorage.getItem(UPDATE_RESULT_KEY);
    } catch {
      return; // sessionStorage 不可用（隐私模式等）时静默跳过
    }
    if (!raw) {
      return;
    }

    try {
      sessionStorage.removeItem(UPDATE_RESULT_KEY);
    } catch {
      // 删除失败不影响后续判断，下次仍会因版本已更新而自然不再提示
    }

    let expected: { from?: string | null; to?: string | null } | null = null;
    try {
      expected = JSON.parse(raw);
    } catch {
      return;
    }

    const installed = this.appInfo?.installed_version ?? null;
    if (installed && expected?.to && installed === expected.to) {
      // 稍作延迟，确保初始化流程中 Toaster 已完成挂载，避免提示丢失
      window.setTimeout(() => {
        toast.success(`已更新到 v${installed}`, { position: 'top-center' });
      }, 300);
    }
  };

  updateApp = async () => {
    return this.runRequest(API_ENDPOINTS.updateApp, 'POST', {}, '触发更新失败');
  };

  /** O-5：拉取「设置 → 网络」配置。生效值由后端给出（数据库设置优先，环境变量仅初始默认值） */
  fetchNetworkSettings = async () => {
    const response = await this.runRequest(API_ENDPOINTS.settings.network, 'GET', {}, '获取网络设置失败', true, true);

    if (response === null || !response.data) {
      return;
    }

    this.networkSettings = response.data;
  };

  /** O-5：保存三档策略 / 代理前缀 / 版本检查开关，成功 toast 由 runRequest 统一弹出 */
  saveNetworkSettings = async (values: NetworkSettingsType): Promise<boolean> => {
    const response = await this.runRequest(API_ENDPOINTS.settings.network, 'POST', values, '保存网络设置失败');

    if (response === null) {
      return false;
    }

    this.networkSettings = response.data ?? { ...values };
    return true;
  };

  /**
   * O-5 / R15：测试连接（git ls-remote 双路探测）。不可达时后端同样返回
   * 200 + reachable=false，由调用方展示结果；只有参数校验失败才走错误 toast。
   * 请求体带出站代理字段，允许测试尚未保存的表单值。
   */
  testNetworkConnection = async (
    values: Pick<NetworkSettingsType, 'mode' | 'proxy_prefix' | 'outbound_proxy_type' | 'outbound_proxy_url'>
  ) => {
    const response = await this.runRequest(API_ENDPOINTS.settings.networkTest, 'POST', values, '测试连接失败', true);

    if (response === null || !response.data) {
      return null;
    }

    return response.data as NetworkTestResultType;
  };
}

export const mainStore = new MainStore(preferencesStore);
