<?php

namespace Controllers;

use Config;
use Framework\ControllerInterface;
use Framework\Exceptions\DataWriteException;
use Framework\Exceptions\ValidationException;
use Framework\Responses\ResponseInterface;
use Framework\ServiceContainer;
use Models\Repository;
use function Framework\success;

/**
 * 保存「设置 → 网络」的 GitHub 访问配置（PRD optimization.md O-5，refinements-v0.1.3 R19）
 *
 * 校验与 Config 读取端的归一化规则保持一致：非法输入直接 400 拒绝，不写库；
 * 读取端还会再兜底一次（回退直连并写 error_log），双保险避免坏配置让应用不可用。
 * R19 新增出站代理类型 / 地址两个字段，保存后响应与原字段一起返回（附加字段不破坏旧前端契约）。
 */
class SettingsNetworkUpdateController implements ControllerInterface
{

	public function __invoke(array $input): ResponseInterface
	{
		$mode = $this->normalizeMode($input['mode'] ?? null);
		$prefix = $this->normalizePrefix($input['proxy_prefix'] ?? null);
		$update_check = filter_var($input['update_check'] ?? true, FILTER_VALIDATE_BOOLEAN);
		$outbound_proxy_type = $this->normalizeOutboundProxyType($input['outbound_proxy_type'] ?? null);
		$outbound_proxy_url = $this->normalizeOutboundProxyUrl($input['outbound_proxy_url'] ?? null, $outbound_proxy_type);

		$repository = ServiceContainer::get(Repository::class);
		$saved = $repository->setAppSetting(Config::SETTING_KEY_GITHUB_ACCESS_MODE, $mode)
			&& $repository->setAppSetting(Config::SETTING_KEY_GITHUB_PROXY_PREFIX, $prefix)
			&& $repository->setAppSetting(Config::SETTING_KEY_APP_UPDATE_CHECK, $update_check ? '1' : '0')
			&& $repository->setAppSetting(Config::SETTING_KEY_OUTBOUND_PROXY_TYPE, $outbound_proxy_type)
			&& $repository->setAppSetting(Config::SETTING_KEY_OUTBOUND_PROXY_URL, $outbound_proxy_url);

		if (!$saved) {
			throw new DataWriteException('网络设置保存失败，请检查数据库文件是否可写');
		}

		// 同一请求内的后续读取（例如保存后立刻安装 Skill）要立刻看到新值
		Config::clearSettingsCache();

		return success('网络设置已保存', [
			'mode' => $mode,
			'proxy_prefix' => $prefix,
			'update_check' => $update_check,
			'outbound_proxy_type' => $outbound_proxy_type,
			'outbound_proxy_url' => $outbound_proxy_url,
		]);
	}

	private function normalizeMode(mixed $raw): string
	{
		$mode = is_string($raw) ? strtolower(trim($raw)) : '';
		if (!in_array($mode, ['auto', 'proxy', 'direct'], true)) {
			throw new ValidationException('访问策略无效，仅支持 auto / proxy / direct', 400);
		}

		return $mode;
	}

	private function normalizePrefix(mixed $raw): string
	{
		$prefix = is_string($raw) ? trim($raw) : '';
		if ($prefix === '') {
			return '';
		}

		$normalized = Config::normalizeGithubProxyPrefix($prefix);
		if ($normalized === null) {
			throw new ValidationException('代理地址必须以 https:// 开头，且不能包含用户名、密码、查询参数或片段', 400);
		}

		return $normalized;
	}

	/**
	 * 出站代理类型（R19）：白名单校验，非法值直接 400
	 *
	 * 与 Config 读取端「回落 none」的兜底不同——保存端必须让用户看到具体错误。
	 * 字段缺省（旧前端保存其他设置时）按 none 处理，避免旧版本被 400 挡住。
	 */
	private function normalizeOutboundProxyType(mixed $raw): string
	{
		if ($raw === null) {
			return 'none';
		}

		$type = is_string($raw) ? strtolower(trim($raw)) : '';
		if (!in_array($type, ['none', 'http', 'socks5'], true)) {
			throw new ValidationException('出站代理类型无效，仅支持 none / http / socks5', 400);
		}

		return $type;
	}

	/**
	 * 出站代理地址（R19）：scheme 白名单 + 类型一致性校验
	 *
	 * 选中代理类型时地址必填；地址协议必须与类型匹配（http 类型用 http/https，
	 * socks5 类型用 socks5/socks5h——socks5 会被规范为 socks5h），避免保存后
	 * git / Guzzle 实际行为与界面展示不一致。密码明文存 DB，属个人自用取舍。
	 */
	private function normalizeOutboundProxyUrl(mixed $raw, string $type): string
	{
		$url = is_string($raw) ? trim($raw) : '';
		if ($url === '') {
			if ($type !== 'none') {
				throw new ValidationException('已选择出站代理类型，请填写代理地址', 400);
			}

			return '';
		}

		$normalized = Config::normalizeOutboundProxyUrl($url);
		if ($normalized === null) {
			throw new ValidationException('代理地址只支持 http://、https://、socks5:// 或 socks5h://，且不能包含查询参数或片段', 400);
		}

		if ($type === 'http'
			&& !str_starts_with($normalized, 'http://')
			&& !str_starts_with($normalized, 'https://')) {
			throw new ValidationException('代理类型为 HTTP 时，地址必须以 http:// 或 https:// 开头', 400);
		}

		if ($type === 'socks5' && !str_starts_with($normalized, 'socks5h://')) {
			throw new ValidationException('代理类型为 SOCKS5 时，地址必须以 socks5:// 或 socks5h:// 开头', 400);
		}

		return $normalized;
	}
}
