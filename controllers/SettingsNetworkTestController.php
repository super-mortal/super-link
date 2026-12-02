<?php

namespace Controllers;

use Config;
use Framework\ControllerInterface;
use Framework\Exceptions\ValidationException;
use Framework\Responses\ResponseInterface;
use Utils\GitHelper;
use function Framework\success;

/**
 * 「设置 → 网络」的测试连接（PRD refinements-v0.1.3 R15）
 *
 * 历史实现只对「加速前缀 + https://github.com」发一次 HEAD，与真实 clone 的
 * git 协议路径完全不同源（代理通常不处理首页 HEAD、直接回 403 / 404，真实仓库
 * 却能 clone），导致测试结果与用途严重背离。现改为对固定公开仓库执行
 * `git ls-remote --heads`：只列远端 refs、不下载工作区，与 clone 使用同一套
 * 加速前缀（insteadOf）与出站代理（http.proxy / https.proxy）叠加规则。
 *
 * - 探测仓库固定为 PROBE_REPOSITORY（本项目仓库），不接受任意 URL（避免被当作 SSRF 探测器）；
 * - direct 只探直连、proxy 只探加速前缀（未填前缀返回不可用说明）、auto 两项都探；
 * - 探测参数优先取请求体（允许测试未保存的表单值），缺省回落 Config 已保存值；
 * - 响应保留旧字段 reachable / target / elapsed_ms / error（取结论项），旧前端不崩；
 * - 探测不创建任何本地目录或缓存，错误已翻译为可读文案。
 */
class SettingsNetworkTestController implements ControllerInterface
{
	const PROBE_REPOSITORY = 'https://github.com/super-mortal/super-link.git';
	const TIMEOUT_SECONDS = 12;

	public function __invoke(array $input): ResponseInterface
	{
		$mode = is_string($input['mode'] ?? null) ? strtolower(trim($input['mode'])) : '';
		if (!in_array($mode, ['auto', 'proxy', 'direct'], true)) {
			throw new ValidationException('访问策略无效，仅支持 auto / proxy / direct', 400);
		}

		$prefix = $this->resolvePrefix($input);
		$outbound_proxy = $this->resolveOutboundProxy($input);

		$results = ['direct' => null, 'proxy' => null];

		if ($mode !== 'proxy') {
			$results['direct'] = $this->runProbe('direct', '', $outbound_proxy);
		}

		if ($mode !== 'direct') {
			if ($prefix === '') {
				// 始终使用代理却没填前缀：不发探测命令，直接给出不可用说明；
				// auto 未填前缀时没有代理路径可探测，保持 null
				$results['proxy'] = $mode === 'proxy'
					? $this->unavailableProbe('proxy', self::PROBE_REPOSITORY, '当前为「始终使用代理」，请先填写加速代理前缀')
					: null;
			} else {
				$results['proxy'] = $this->runProbe('proxy', $prefix, $outbound_proxy);
			}
		}

		// 兼容字段取「结论项」：auto 有代理结果时取 proxy，否则取 direct
		$conclusion = $results['direct'] ?? $results['proxy'];
		if ($mode === 'auto' && $results['proxy'] !== null) {
			$conclusion = $results['proxy'];
		}

		return success('测试完成', [
			'method' => 'git-ls-remote',
			'results' => $results,
			'reachable' => $conclusion['reachable'] ?? false,
			'target' => $conclusion['target'] ?? self::PROBE_REPOSITORY,
			'elapsed_ms' => $conclusion['elapsed_ms'] ?? 0,
			'exit_code' => $conclusion['exit_code'] ?? 0,
			'error' => $conclusion['error'] ?? null,
		]);
	}

	/**
	 * 加速前缀：请求体优先（允许测试未保存的表单值），缺省回落已保存配置
	 */
	private function resolvePrefix(array $input): string
	{
		if (!array_key_exists('proxy_prefix', $input)) {
			return Config::getGithubProxyPrefix();
		}

		$raw = is_string($input['proxy_prefix']) ? trim($input['proxy_prefix']) : '';
		if ($raw === '') {
			return '';
		}

		$normalized = Config::normalizeGithubProxyPrefix($raw);
		if ($normalized === null) {
			throw new ValidationException('代理地址必须以 https:// 开头，且不能包含用户名、密码、查询参数或片段', 400);
		}

		return $normalized;
	}

	/**
	 * 出站代理：类型 / 地址分别以请求体为准，缺省回落已保存配置
	 *
	 * 返回 null 表示不带代理（类型 none 或地址为空）。校验口径与
	 * SettingsNetworkUpdateController 一致，避免「测通但保存后行为不同」。
	 */
	private function resolveOutboundProxy(array $input): ?string
	{
		$type = array_key_exists('outbound_proxy_type', $input)
			? $this->normalizeOutboundProxyType($input['outbound_proxy_type'])
			: Config::getOutboundProxyType();

		if ($type === 'none') {
			return null;
		}

		if (!array_key_exists('outbound_proxy_url', $input)) {
			$url = Config::getOutboundProxyUrl();
			return $url === '' ? null : $url;
		}

		$url = is_string($input['outbound_proxy_url']) ? trim($input['outbound_proxy_url']) : '';
		if ($url === '') {
			// 表单还没填地址时按无代理探测，不阻断测试
			return null;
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
	 * 执行单条探测；target 为界面上展示的实际路径（带前缀时前缀 + 仓库地址）
	 */
	private function runProbe(string $kind, string $prefix, ?string $outbound_proxy): array
	{
		$result = (new GitHelper())->probeLsRemote(
			self::PROBE_REPOSITORY,
			$prefix,
			$outbound_proxy,
			self::TIMEOUT_SECONDS
		);

		return [
			'kind' => $kind,
			'target' => $prefix === '' ? self::PROBE_REPOSITORY : $prefix . self::PROBE_REPOSITORY,
			'reachable' => $result['reachable'],
			'elapsed_ms' => $result['elapsed_ms'],
			'exit_code' => $result['exit_code'],
			'error' => $result['error'],
		];
	}

	/**
	 * 未实际执行探测时的占位结果（exit_code 用 -1 表示未运行）
	 */
	private function unavailableProbe(string $kind, string $target, string $error): array
	{
		return [
			'kind' => $kind,
			'target' => $target,
			'reachable' => false,
			'elapsed_ms' => 0,
			'exit_code' => -1,
			'error' => $error,
		];
	}
}
