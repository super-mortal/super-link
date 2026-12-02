<?php

namespace Controllers;

use Framework\ControllerInterface;
use Framework\Responses\ResponseInterface;
use Framework\ServiceContainer;
use Models\Repository;
use Utils\VaultMetaPayload;
use function Framework\success;

class AccountsStatsGetController implements ControllerInterface
{
	/**
	 * GET /api/accounts/stats
	 *
	 * 锁定态只读统计（R91）：只返回账号总数 / 已开 2FA 数 / 平台数，
	 * 不含任何账号元数据、备注、密文或明文。账号库未解锁时前端也要展示这三个数字，
	 * 所以这里不做任何解锁校验（服务端本来也没有 DEK），也不要求 vault_meta 已初始化：
	 * 未初始化时计数为 0，前端仍可正常渲染锁定页。
	 */
	public function __invoke(array $input): ResponseInterface
	{
		// 计数虽不含账号内容，仍按账号接口统一口径禁止缓存
		VaultMetaPayload::noStore();

		$repository = ServiceContainer::get(Repository::class);
		$stats = $repository->getAccountStats();

		return success('获取账号库统计成功', [
			'total' => (int)$stats['total'],
			'totp_enabled' => (int)$stats['totpEnabled'],
			'platform_count' => (int)$stats['platformCount'],
		]);
	}
}
