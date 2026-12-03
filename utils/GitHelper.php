<?php

namespace Utils;

use Config;
use Framework\Exceptions\DataWriteException;

class GitHelper
{
	const CLONE_TIMEOUT_SECONDS = 300;
	const FETCH_TIMEOUT_SECONDS = 20;
	const PULL_TIMEOUT_SECONDS = 20;
	// R15：「测试连接」探测超时（只列远端 refs，不下载工作区）
	const PROBE_TIMEOUT_SECONDS = 12;
	// O-5：auto 档位下直连尝试用较短超时，失败后再走代理（沿用上面的完整超时），
	// 避免用户等待「10 秒 + 5 分钟」
	const DIRECT_TIMEOUT_SECONDS = 10;
	const ERROR_OUTPUT_LIMIT = 500;
	const TIMEOUT_EXIT_CODE = 124;
	const KILLED_BY_KILL_EXIT_CODE = 137;
	// O-5：代理前缀只改写这两类原始地址，git 配置无法借此访问其他主机（SSRF 防护）；
	// 调用方传入的地址均已校验为 https://github.com（SkillInstaller::normalizeGithubUrl）
	const PROXIED_ORIGINS = [
		'https://github.com/',
		'https://codeload.github.com/',
	];

	public function cloneDepth1(string $url, string $dest): void
	{
		$this->runWithNetworkStrategy(
			['git', 'clone', '--depth', '1', '--', $url, $dest],
			self::CLONE_TIMEOUT_SECONDS,
			'clone'
		);
	}

	public function head(string $dest): string
	{
		return trim($this->run(
			['git', '-C', $dest, 'rev-parse', 'HEAD'],
			self::FETCH_TIMEOUT_SECONDS,
			'rev-parse'
		));
	}

	/**
	 * Fetch the remote default branch head and return its full SHA.
	 *
	 * The installed clone is single-branch (`clone --depth 1`), so the default
	 * refspec only ever advances the default branch; FETCH_HEAD therefore is the
	 * upstream head — the same ref resetToFetched() moves the work tree to.
	 */
	public function fetchHead(string $dest): string
	{
		$this->runWithNetworkStrategy(
			['git', '-C', $dest, 'fetch', '--depth', '1', 'origin'],
			self::FETCH_TIMEOUT_SECONDS,
			'fetch'
		);

		return trim($this->run(
			['git', '-C', $dest, 'rev-parse', 'FETCH_HEAD'],
			self::FETCH_TIMEOUT_SECONDS,
			'rev-parse'
		));
	}

	/**
	 * Hard reset to the last fetched head.
	 *
	 * `pull --ff-only` aborts when the local branch diverged (or when untracked
	 * files collide); reset is deterministic and repeatable for an installed
	 * skill, whose local edits are not meant to survive an update.
	 */
	public function resetToFetched(string $dest): void
	{
		$this->run(
			['git', '-C', $dest, 'reset', '--hard', 'FETCH_HEAD'],
			self::PULL_TIMEOUT_SECONDS,
			'reset'
		);
	}

	/**
	 * 「测试连接」探测（refinements-v0.1.3 R15）：git ls-remote --heads <repo>
	 *
	 * 只列出远端 refs、不下载工作区，与 clone / fetch 共用 withTransportOptions，
	 * 因此加速前缀（insteadOf）与出站代理（http.proxy / https.proxy）的叠加语义
	 * 完全一致——探测通过即代表同一路径的真实 clone 可用。ls-remote 不创建任何
	 * 本地目录或缓存。
	 *
	 * 失败不抛异常：测试结果本身就要展示「可用 / 不可用 / 超时」，由调用方组装响应；
	 * 错误已翻译为可读文案，不返回 git 原始长输出。
	 *
	 * @param string $repository_url 固定探测仓库（调用方保证不是任意用户输入）
	 * @return array{reachable: bool, exit_code: int, elapsed_ms: int, error: ?string}
	 */
	public function probeLsRemote(
		string $repository_url,
		string $prefix,
		?string $outbound_proxy,
		int $timeout_seconds = self::PROBE_TIMEOUT_SECONDS
	): array
	{
		// `--` 终止选项解析，仓库地址作为位置参数传入（参数仍逐个 escapeshellarg）
		$args = $this->withTransportOptions(['git', 'ls-remote', '--heads', '--', $repository_url], $prefix, $outbound_proxy);

		$started_at = microtime(true);
		$result = $this->execute($args, $timeout_seconds);
		$elapsed_ms = (int)round((microtime(true) - $started_at) * 1000);

		if ($result['exit_code'] === self::TIMEOUT_EXIT_CODE || $result['exit_code'] === self::KILLED_BY_KILL_EXIT_CODE) {
			return [
				'reachable' => false,
				'exit_code' => $result['exit_code'],
				'elapsed_ms' => $elapsed_ms,
				'error' => sprintf('超时（%d 秒）', $timeout_seconds),
			];
		}

		if ($result['exit_code'] !== 0) {
			return [
				'reachable' => false,
				'exit_code' => $result['exit_code'],
				'elapsed_ms' => $elapsed_ms,
				'error' => $this->describeProbeFailure($result['output']),
			];
		}

		return [
			'reachable' => true,
			'exit_code' => 0,
			'elapsed_ms' => $elapsed_ms,
			'error' => null,
		];
	}

	/**
	 * 把探测失败输出翻译成用户可读的短原因（R15：不返回 git 原始长输出）
	 */
	private function describeProbeFailure(string $output): string
	{
		$needle = strtolower($output);

		if (str_contains($needle, 'could not resolve host')
			|| str_contains($needle, 'temporary failure in name resolution')
			|| str_contains($needle, 'name or service not known')) {
			return 'DNS 解析失败';
		}
		if (str_contains($needle, 'ssl certificate problem') || str_contains($needle, 'certificate verify failed')) {
			return 'TLS 证书校验失败';
		}
		if (str_contains($needle, 'connection timed out') || str_contains($needle, 'timed out')) {
			return '连接超时';
		}
		if (str_contains($needle, 'connection refused')
			|| str_contains($needle, 'failed to connect')
			|| str_contains($needle, 'network is unreachable')
			|| str_contains($needle, 'proxy')) {
			return '无法连接到 GitHub（直连或代理不可用）';
		}
		if (str_contains($needle, 'repository not found')
			|| str_contains($needle, 'authentication failed')
			|| str_contains($needle, 'could not read username')) {
			return '仓库不存在或没有公开访问权限';
		}

		return '探测失败，请检查网络或代理设置';
	}

	/**
	 * 按「设置 → 网络」的策略执行会访问 GitHub 的 git 命令（O-5，refinements-v0.1.3 R19）
	 *
	 * - direct：不使用加速前缀；
	 * - proxy：始终使用加速前缀，未配置前缀时直接报错、不发请求；
	 * - auto：先以短超时直连，失败后使用加速前缀重试；未配置前缀时退化为纯直连。
	 *
	 * 叠加语义（R19）：加速前缀（git -c url.<prefix>.insteadOf）与出站代理
	 * （git -c http.proxy / https.proxy）是两套独立配置、可同时生效——direct 只表示
	 * 「不用加速前缀」，**不代表绕过出站代理**；只要设置里选了出站代理，
	 * 所有档位的 git 网络命令都会带上代理参数。
	 *
	 * 数据库 source_url 与 .git/config 里始终是原始 GitHub 地址，代理只作为传输层
	 * 前缀（git -c url.<prefix>.insteadOf），换代理或去掉代理都继续可用。
	 *
	 * @param array $args 完整 git 命令（首元素为 git）
	 */
	private function runWithNetworkStrategy(array $args, int $timeout_seconds, string $operation): void
	{
		$mode = Config::getGithubAccessMode();
		$prefix = Config::getGithubProxyPrefix();
		// 出站代理独立于三档策略：null 表示未启用 / 未配置，命令保持原样
		$outbound_proxy = Config::getOutboundProxyForCurl();

		if ($mode === 'proxy' && $prefix === '') {
			throw new DataWriteException('[SL-IO-0004] 当前为「始终使用代理」但未配置代理地址，请在「设置 → 网络」填写后重试');
		}

		if ($mode === 'direct' || $prefix === '') {
			// direct 仍带出站代理（如有），只是不加加速前缀
			$this->run($this->withTransportOptions($args, '', $outbound_proxy), $timeout_seconds, $operation);
			return;
		}

		if ($mode === 'proxy') {
			$this->run($this->withTransportOptions($args, $prefix, $outbound_proxy), $timeout_seconds, $operation);
			return;
		}

		// auto：直连失败（超时 / 连接错误）才走代理。仓库不存在一类的确定性错误也会重试一次，
		// 代理侧会给出同样的失败原因；两次都失败时以代理侧错误为准并注明已尝试的路径
		try {
			$this->run($this->withTransportOptions($args, '', $outbound_proxy), self::DIRECT_TIMEOUT_SECONDS, $operation);
		} catch (DataWriteException $direct_error) {
			try {
				$this->run($this->withTransportOptions($args, $prefix, $outbound_proxy), $timeout_seconds, $operation);
			} catch (DataWriteException $proxy_error) {
				throw new DataWriteException(
					$proxy_error->getMessage() . '（自动模式已依次尝试直连与代理）',
					500,
					$proxy_error
				);
			}
		}
	}

	/**
	 * 给 git 命令注入传输层参数：加速前缀改写 + 出站代理
	 *
	 * - 加速前缀：每条 insteadOf 对应一个受支持的原始地址（PROXIED_ORIGINS），同前缀的
	 *   多条规则 git 会全部应用；insteadOf 是「用 base 替换匹配前缀」，base 必须保留完整
	 *   origin（`{$prefix}{$origin}`），否则会丢掉 `https://github.com/` 变成代理站点下的
	 *   短路径（R86）；
	 * - 出站代理：http.proxy / https.proxy 同时指向同一个代理地址（socks5 已规范为 socks5h）。
	 * 两者独立判断、可同时注入；$args[0] 约定为 git，其余参数原样跟随。
	 */
	private function withTransportOptions(array $args, string $prefix, ?string $outbound_proxy): array
	{
		$options = [];

		if ($prefix !== '') {
			foreach (self::PROXIED_ORIGINS as $origin) {
				$options[] = '-c';
				$options[] = "url.{$prefix}{$origin}.insteadOf={$origin}";
			}
		}

		if ($outbound_proxy !== null && $outbound_proxy !== '') {
			$options[] = '-c';
			$options[] = "http.proxy={$outbound_proxy}";
			$options[] = '-c';
			$options[] = "https.proxy={$outbound_proxy}";
		}

		if ($options === []) {
			return $args;
		}

		return ['git', ...$options, ...array_slice($args, 1)];
	}

	/**
	 * Execute a git command with a hard timeout.
	 *
	 * Every argument is escaped individually, so callers may pass raw user input
	 * (repository URL) without opening a shell injection hole.
	 *
	 * @return string Combined stdout/stderr of the command.
	 */
	private function run(array $args, int $timeout_seconds, string $operation): string
	{
		$result = $this->execute($args, $timeout_seconds);
		$output_text = $result['output'];
		$exit_code = $result['exit_code'];

		if ($exit_code === self::TIMEOUT_EXIT_CODE || $exit_code === self::KILLED_BY_KILL_EXIT_CODE) {
			// O-5 错误信息改造：超时不再只报「超时」，补充可操作建议
			throw new DataWriteException(sprintf(
				'[SL-IO-0004] git %s 超时（%d 秒）；连接超时，可在「设置 → 网络」配置代理，或改用上传压缩包安装',
				$operation,
				$timeout_seconds
			));
		}

		if ($exit_code !== 0) {
			throw new DataWriteException(sprintf(
				'[SL-IO-0004] git %s 执行失败（exit code %d）：%s%s',
				$operation,
				$exit_code,
				$this->summarize($output_text),
				$this->suggestAction($output_text)
			));
		}

		return $output_text;
	}

	/**
	 * 执行 git 命令并返回退出码与合并输出（不抛异常）
	 *
	 * GIT_TERMINAL_PROMPT=0 防止缺少凭据时阻塞在 stdin 直到超时；
	 * 参数逐个 escapeshellarg，调用方可安全传入仓库地址。
	 *
	 * @return array{exit_code: int, output: string}
	 */
	private function execute(array $args, int $timeout_seconds): array
	{
		// GIT_TERMINAL_PROMPT=0 keeps a missing credential from blocking on stdin
		// until the timeout fires; `timeout` is the only watchdog available here.
		$command = sprintf(
			'GIT_TERMINAL_PROMPT=0 GIT_ASKPASS=/bin/true timeout -k 5 %d %s 2>&1',
			$timeout_seconds,
			implode(' ', array_map('escapeshellarg', $args))
		);

		$output = [];
		$exit_code = 0;
		exec($command, $output, $exit_code);

		return [
			'exit_code' => $exit_code,
			'output' => trim(implode("\n", $output)),
		];
	}

	/**
	 * 按 git 输出补充可操作建议（O-5 错误信息改造）
	 *
	 * 保留 SL-IO-0004 错误码不变，只把笼统失败细化成「原因 + 处理建议」，
	 * 让用户知道可以配置代理或改用上传压缩包，而不是只看到 exit code。
	 */
	private function suggestAction(string $output): string
	{
		$needle = strtolower($output);

		if (str_contains($needle, 'could not resolve host')
			|| str_contains($needle, 'temporary failure in name resolution')
			|| str_contains($needle, 'name or service not known')) {
			return '；DNS 解析失败，请检查服务器网络与 DNS，或在「设置 → 网络」配置代理';
		}
		if (str_contains($needle, 'ssl certificate problem') || str_contains($needle, 'certificate verify failed')) {
			return '；TLS 证书校验失败，请检查服务器系统时间与 CA 证书';
		}
		if (str_contains($needle, 'connection timed out')
			|| str_contains($needle, 'connection refused')
			|| str_contains($needle, 'failed to connect')
			|| str_contains($needle, 'network is unreachable')) {
			return '；无法连接到 GitHub，可在「设置 → 网络」配置代理，或改用上传压缩包安装';
		}
		if (str_contains($needle, 'repository not found')
			|| str_contains($needle, 'authentication failed')
			|| str_contains($needle, 'could not read username')) {
			return '；仓库不存在或没有公开访问权限（不支持私有仓库）';
		}

		return '；请检查服务器网络，或在「设置 → 网络」配置代理后重试';
	}

	private function summarize(string $output): string
	{
		if ($output === '') {
			return '无输出';
		}

		// Never leak the server absolute path to the client.
		$output = str_replace(ROOT_DIR, '<root>', $output);
		$output = str_replace(["\r\n", "\r"], ' ', $output);

		return mb_substr($output, 0, self::ERROR_OUTPUT_LIMIT);
	}
}
