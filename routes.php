<?php

use Controllers\AccountGroupsDeleteController;
use Controllers\AccountGroupsGetController;
use Controllers\AccountGroupsPatchController;
use Controllers\AccountGroupsPostController;
use Controllers\AccountsAuthorizationsCreateController;
use Controllers\AccountsAuthorizationsDeleteController;
use Controllers\AccountsAuthorizationsUpdateController;
use Controllers\AccountsCreateController;
use Controllers\AccountsDeleteController;
use Controllers\AccountsDetailGetController;
use Controllers\AccountsGetController;
use Controllers\AccountsStatsGetController;
use Controllers\AccountsUpdateController;
use Controllers\AgentConnectController;
use Controllers\AgentReportController;
use Controllers\AppInfoController;
use Controllers\AppUpdateController;
use Controllers\AuthLoginController;
use Controllers\AuthLogoutController;
use Controllers\BackupBookmarksGetController;
use Controllers\BackupBookmarksRestoreController;
use Controllers\BackupServersGetController;
use Controllers\BackupServersRestoreController;
use Controllers\BackupSkillsGetController;
use Controllers\BackupSkillsRestoreController;
use Controllers\ExportDataController;
use Controllers\ImportBookmarksController;
use Controllers\ImportDataController;
use Controllers\ImportPocketController;
use Controllers\InstallAgentController;
use Controllers\InstallAgentGuideController;
use Controllers\ItemsCreateController;
use Controllers\ItemsDeleteController;
use Controllers\ItemsFetchMetadataController;
use Controllers\ItemsGetController;
use Controllers\ItemsTagsUpdateController;
use Controllers\ItemsUpdateController;
use Controllers\NotesDeleteController;
use Controllers\NotesGetController;
use Controllers\NotesPatchController;
use Controllers\NotesPostController;
use Controllers\ServerGroupsDeleteController;
use Controllers\ServerGroupsGetController;
use Controllers\ServerGroupsPatchController;
use Controllers\ServerGroupsPostController;
use Controllers\ServersDeleteController;
use Controllers\ServersDetailController;
use Controllers\ServersGetController;
use Controllers\ServersMetricsController;
use Controllers\ServersPatchController;
use Controllers\ServersPostController;
use Controllers\ServersTokenController;
use Controllers\SetupDatabaseController;
use Controllers\SettingsNetworkGetController;
use Controllers\SettingsNetworkTestController;
use Controllers\SettingsNetworkUpdateController;
use Controllers\SkillsCheckUpdatesController;
use Controllers\SkillsDeleteController;
use Controllers\SkillsDetailController;
use Controllers\SkillsExportController;
use Controllers\SkillsGetController;
use Controllers\SkillsInstallController;
use Controllers\SkillsInstallStatusController;
use Controllers\SkillsTagsUpdateController;
use Controllers\SkillsUpdateController;
use Controllers\SkillsUploadController;
use Controllers\TagsController;
use Controllers\TagsCreateController;
use Controllers\TagsDeleteController;
use Controllers\TagsUpdateColorController;
use Controllers\TagsUpdateController;
use Controllers\TagsUpdatePinnedController;
use Controllers\TodosClearDoneController;
use Controllers\TodosDeleteController;
use Controllers\TodosGetController;
use Controllers\TodosPatchController;
use Controllers\TodosPostController;
use Controllers\UrlMetadataController;
use Controllers\UserCreateController;
use Controllers\UserDeleteController;
use Controllers\UserGetController;
use Controllers\UserPasswordUpdateController;
use Controllers\UserUsernameUpdateController;
use Controllers\VaultChangeMasterController;
use Controllers\VaultExportController;
use Controllers\VaultImportController;
use Controllers\VaultMetaGetController;
use Controllers\VaultResetController;
use Controllers\VaultSetupController;

return [
	'api' => [
		'items' => [
			'/' => [
				'GET' => ItemsGetController::class,
				'POST' => ItemsCreateController::class,
				'PATCH' => ItemsUpdateController::class,
			],
			'delete' => [
				'POST' => ItemsDeleteController::class,
			],
			'fetch-metadata' => [
				'POST' => ItemsFetchMetadataController::class,
			],
			'tags' => [
				'PATCH' => ItemsTagsUpdateController::class,
			],
		],
		'skills' => [
			'/' => [
				'GET' => SkillsGetController::class,
			],
			'check-updates' => [
				'POST' => SkillsCheckUpdatesController::class,
			],
			'delete' => [
				'POST' => SkillsDeleteController::class,
			],
			'detail' => [
				'GET' => SkillsDetailController::class,
			],
			'export' => [
				'GET' => SkillsExportController::class,
			],
			'install' => [
				'POST' => SkillsInstallController::class,
				// 安装任务状态（refinements-v0.1.2 §4.4 方案 B）：dev-spec §4.1 约定
				// GET /api/skills/install/status?task-id=；用户态端点，需登录
				'status' => [
					'GET' => SkillsInstallStatusController::class,
				],
			],
			// 同一状态控制器的等价路径：任务书使用 /api/skills/install-status?id=，
			// 两条路径都注册，控制器同时接受 task-id / task_id / id 参数
			'install-status' => [
				'GET' => SkillsInstallStatusController::class,
			],
			'tags' => [
				'PATCH' => SkillsTagsUpdateController::class,
			],
			'update' => [
				'POST' => SkillsUpdateController::class,
			],
			'upload' => [
				'POST' => SkillsUploadController::class,
			],
		],
		'tags' => [
			'/' => [
				'GET' => TagsController::class,
				'POST' => TagsCreateController::class,
				'DELETE' => TagsDeleteController::class,
			],
			'update' => [
				'PATCH' => TagsUpdateController::class,
			],
			'update-pinned' => [
				'PATCH' => TagsUpdatePinnedController::class,
			],
			'update-color' => [
				'PATCH' => TagsUpdateColorController::class,
			],
		],
		// 待办（PRD docs/prd/todo.md §6.2）：普通用户态模块，沿用会话认证 +
		// 写操作 CSRF 校验，不加入任何认证 / CSRF / migrate / session 跳过名单。
		// 列表 / 新增 / 切换完成挂在 /api/todos，删除与清空已完成各占子路径
		// （Router 无路径参数，id 一律走请求体）
		'todos' => [
			'/' => [
				'GET' => TodosGetController::class,
				'POST' => TodosPostController::class,
				'PATCH' => TodosPatchController::class,
			],
			'delete' => [
				'POST' => TodosDeleteController::class,
			],
			'clear-done' => [
				'POST' => TodosClearDoneController::class,
			],
		],
		// 记事（refinements-v0.1.3 R8）：待办模块内第二个页签的数据层，属普通用户态
		// 接口，沿用会话认证 + 写操作 CSRF 校验，不加入任何认证 / CSRF / migrate /
		// session 跳过名单。列表 / 新增 / 更新挂在 /api/notes，删除占子路径
		// （Router 无路径参数，id 一律走请求体）
		'notes' => [
			'/' => [
				'GET' => NotesGetController::class,
				'POST' => NotesPostController::class,
				'PATCH' => NotesPatchController::class,
			],
			'delete' => [
				'POST' => NotesDeleteController::class,
			],
		],
		'settings' => [
			'user' => [
				'GET' => UserGetController::class,
				'POST' => UserCreateController::class,
				'DELETE' => UserDeleteController::class,
			],
			'username' => [
				'PATCH' => UserUsernameUpdateController::class,
			],
			'password' => [
				'PATCH' => UserPasswordUpdateController::class,
			],
			// GitHub 网络访问三档设置（PRD O-5）：设置页「网络」分区，
			// 保存进 app_settings 表；测试连接只做 HEAD 探测
			'network' => [
				'GET' => SettingsNetworkGetController::class,
				'POST' => SettingsNetworkUpdateController::class,
				'test' => [
					'POST' => SettingsNetworkTestController::class,
				],
			],
		],
		'auth' => [
			'login' => [
				'POST' => AuthLoginController::class,
			],
			'logout' => [
				'POST' => AuthLogoutController::class
			],
		],
		// 账号库元信息（PRD §8.1）：只处理 KDF 参数与密文，不返回任何账号明文
		'vault' => [
			'meta' => [
				'GET' => VaultMetaGetController::class,
			],
			'setup' => [
				'POST' => VaultSetupController::class,
			],
			'change-master' => [
				'POST' => VaultChangeMasterController::class,
			],
			'reset' => [
				'POST' => VaultResetController::class,
			],
			// 加密备份：导出只出密文（响应体即 .slvault 文件内容）；
			// 导入为 multipart 上传（file + mode），主密码校验在浏览器完成
			'export' => [
				'GET' => VaultExportController::class,
			],
			'import' => [
				'POST' => VaultImportController::class,
			],
		],
		// 账号（PRD §8.2）：密码 / TOTP / 其他凭据只以密文流转，备注为明文列（R88）
		'accounts' => [
			'/' => [
				'GET' => AccountsGetController::class,
				'POST' => AccountsCreateController::class,
				'PATCH' => AccountsUpdateController::class,
			],
			'detail' => [
				'GET' => AccountsDetailGetController::class,
			],
			// 锁定态只读统计（R91）：只返回计数，不返回任何账号内容，
			// 与 /vault/meta 一样属于用户态接口，无需额外的认证 / CSRF 豁免
			'stats' => [
				'GET' => AccountsStatsGetController::class,
			],
			'delete' => [
				'POST' => AccountsDeleteController::class,
			],
			// 授权关系（PRD §8.2）：新增走 /authorizations，更新与删除各占一个子路径。
			// 更新不并入新增端点做 upsert —— 路径即语义，避免编辑弹窗残留 id 时静默覆盖别的记录
			'authorizations' => [
				'POST' => AccountsAuthorizationsCreateController::class,
				'update' => [
					'POST' => AccountsAuthorizationsUpdateController::class,
				],
				'delete' => [
					'POST' => AccountsAuthorizationsDeleteController::class,
				],
			],
		],
		// 账号分组字典 CRUD（refinements-v0.1.2 §3.2）：列表 / 新增 / 重命名挂在
		// /api/account-groups，删除走 /api/account-groups/delete（POST，与其它资源
		// 的删除端点一致）；id 一律请求体传递（Router 无路径参数）。四个端点均为
		// 用户态，凭会话认证并沿用账号库「未初始化 / 未解锁」判定（409 请先设置主密码）
		'account-groups' => [
			'/' => [
				'GET' => AccountGroupsGetController::class,
				'POST' => AccountGroupsPostController::class,
				'PATCH' => AccountGroupsPatchController::class,
			],
			'delete' => [
				'POST' => AccountGroupsDeleteController::class,
			],
		],
		// 服务器监控（PRD docs/prd/server.md）：用户态管理接口（会话认证）。
		// 列表 / 新增 / 更新挂在 /api/servers，删除走 /api/servers/delete（POST，与
		// items / accounts / skills 的删除端点一致）；id 一律查询串或 body 传递
		// （Router 无路径参数，PRD §6 已按该惯例定稿）。agent 态端点见下方
		// agent 分组与顶层 content 键，均已加入认证 / CSRF / session / migrate
		// 跳过名单
		'servers' => [
			'/' => [
				'GET' => ServersGetController::class,
				'POST' => ServersPostController::class,
				'PATCH' => ServersPatchController::class,
			],
			'delete' => [
				'POST' => ServersDeleteController::class,
			],
			// 详情 / 历史指标 / 重置 Token（PRD §6）：id 与 range 均走查询串，
			// 与 detail= 的 accounts / skills 端点惯例一致；token 为 POST
			// （写操作，需 CSRF 头），响应含 Token 明文且 no-store
			'detail' => [
				'GET' => ServersDetailController::class,
			],
			'metrics' => [
				'GET' => ServersMetricsController::class,
			],
			'token' => [
				'POST' => ServersTokenController::class,
			],
			// 分组字典 CRUD（refinements-v0.1.2 §3.2）：列表 / 新增 / 重命名挂在
			// /api/servers/groups，删除走 /api/servers/groups/delete（POST，与其它
			// 资源的删除端点一致）；id 一律请求体传递（Router 无路径参数）
			'groups' => [
				'/' => [
					'GET' => ServerGroupsGetController::class,
					'POST' => ServerGroupsPostController::class,
					'PATCH' => ServerGroupsPatchController::class,
				],
				'delete' => [
					'POST' => ServerGroupsDeleteController::class,
				],
			],
		],
		// agent 态端点（PRD docs/prd/server.md §5.2 / §5.6）：被监控机调用，
		// 凭 X-Agent-Token 认证。connect 为长轮询（请求保持数十秒，Hub 经此
		// 下发采集指令），report 回传快照。两者均已加入 bootstrap 的 session
		// 跳过、DatabaseMigrations 的 migrate 跳过，以及认证 / CSRF 中间件
		// 豁免名单（类文件由后续任务创建，::class 不会触发 autoload）
		'agent' => [
			'connect' => [
				'GET' => AgentConnectController::class,
			],
			'report' => [
				'POST' => AgentReportController::class,
			],
		],
		'setup' => [
			'database' => [
				'POST' => SetupDatabaseController::class
			],
		],
		'export' => [
			'data' => [
				'GET' => ExportDataController::class,
			],
		],
		// 备份（refinements.md §4）：新格式按模块拆分，响应体即备份文件内容
		// （data() 裸对象 + no-store），不走 success 包裹；恢复端点为 POST
		// /api/backup/<module>/restore（multipart 上传，默认登录态 + CSRF 校验）。
		// 旧 GET /api/export/data 保留并复用同一份字段映射（见其上方的兼容说明）
		'backup' => [
			'bookmarks' => [
				'GET' => BackupBookmarksGetController::class,
				'restore' => [
					'POST' => BackupBookmarksRestoreController::class,
				],
			],
			// Skill 备份只含 GitHub 来源清单（skipped.upload 记录被跳过的本地上传数）；
			// 服务器备份含 Token 哈希 / 盐（恢复后 agent 免重装），故两端点均 no-store。
			// Skill 恢复按 source_url 重新安装最新版本（同名 github 更新 / upload 跳过），
			// 单条失败不中断整批；dry_run 只读预检，不产生副作用
			'skills' => [
				'GET' => BackupSkillsGetController::class,
				'restore' => [
					'POST' => BackupSkillsRestoreController::class,
				],
			],
			// 服务器恢复原样写回 Token 哈希 / 盐（Hub 地址不变时 agent 免重装）；
			// merge 同名跳过，overwrite 同名更新并清理备份外服务器，dry_run 只读预检
			'servers' => [
				'GET' => BackupServersGetController::class,
				'restore' => [
					'POST' => BackupServersRestoreController::class,
				],
			],
		],
		'import' => [
			'pocket' => [
				'POST' => ImportPocketController::class,
			],
			'bookmarks' => [
				'POST' => ImportBookmarksController::class,
			],
			'data' => [
				'POST' => ImportDataController::class,
			],
		],
		'url' => [
			'fetch-metadata' => [
				'POST' => UrlMetadataController::class,
			],
		],
		'app-info' => [
			'GET' => AppInfoController::class,
		],
		'app' => [
			'update' => [
				'POST' => AppUpdateController::class,
			],
		],
	],
	// 安装脚本文本路由（PRD docs/prd/server.md §5.2 / §6）：Apache 把 /content/*
	// 与 /api/* 一并转发到 index.php，SCRIPT_URL 原样参与路由匹配，所以这是
	// 顶层键而非 api 子键。被监控机 curl 下载安装脚本、未登录也要可访问，
	// 故已加入认证 / CSRF 跳过名单与 bootstrap 的 session 跳过
	'content' => [
		'install-agent' => [
			'GET' => InstallAgentController::class,
		],
		// AI 安装指南（refinements-v0.1.3-3 R68 / D5）：与安装脚本同一 /content/* 形态，
		// 带 .md 便于 AI 识别；无鉴权、不含 Token，供被监控机上的 AI 未登录读取
		'install-agent-guide.md' => [
			'GET' => InstallAgentGuideController::class,
		],
	],
];
