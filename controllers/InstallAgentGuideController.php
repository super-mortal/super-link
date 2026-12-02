<?php

namespace Controllers;

use Framework\ControllerInterface;
use Framework\Responses\ResponseInterface;
use RuntimeException;
use Utils\ServerInstallCommand;

/**
 * GET /content/install-agent-guide.md —— 下发 link-agent AI 安装指南
 * （PRD docs/prd/refinements-v0.1.3-3.md R68 / D5）
 *
 * 与 InstallAgentController 同一套内容路由机制：顶层 content 键、Apache 的
 * /content/* rewrite 转发到 index.php、SCRIPT_URL 原样参与路由匹配。指南供
 * 被监控机上的 AI 助手在未登录状态读取，因此已加入认证 / CSRF / migrate
 * 中间件豁免与 bootstrap 的 session 跳过；控制器内不调用 session API，也不
 * 依赖数据库。
 *
 * 响应：200，Content-Type: text/markdown; charset=utf-8，body 即仓库根
 * agent/install-agent-guide.md 的文本。禁止缓存：正文含按请求推导的 Hub 地址。
 *
 * 安全边界（公开端点，无任何认证）：
 * - 只返回静态指南 + 推导的 Hub 地址，指南正文不含任何 Token / 哈希 / 用户
 *   数据；Agent Token 由用户在 Hub 弹窗内提供，本端点永远接触不到；
 * - 注入值与 InstallAgentController 同一白名单校验，失败则不注入，指南中的
 *   __HUB_URL__ 原样保留（AI 读到占位符时会向用户确认 Hub 地址）。
 */
class InstallAgentGuideController implements ControllerInterface
{
	/**
	 * 指南内的 Hub 地址占位符（与安装脚本保持同一注入契约）
	 */
	private const HUB_URL_PLACEHOLDER = '__HUB_URL__';

	public function __invoke(array $input): ResponseInterface
	{
		$guide = $this->readGuide();

		// Hub 地址推导必须与安装命令 / 安装脚本注入保持同一份实现，否则 AI 按
		// 指南连的 Hub 可能与用户复制的安装命令不一致
		$hub_url = ServerInstallCommand::resolveHubUrl();

		// 与 InstallAgentController 相同的安全闸：只放行「协议://主机[:端口]」，
		// 拒绝可破坏 Markdown 内 shell 命令引用的字符；不放行即不注入
		if (1 === preg_match('#^https?://(\[[0-9A-Fa-f:.]+\]|[A-Za-z0-9._-]+)(:[0-9]{1,5})?$#', $hub_url)) {
			$guide = str_replace(self::HUB_URL_PLACEHOLDER, $hub_url, $guide);
		}

		// 正文直接输出；缓存头与 InstallAgentController / DataResponse 一致，
		// 避免浏览器或共享代理缓存另一台 Hub 的地址
		http_response_code(200);
		header('Content-Type: text/markdown; charset=utf-8');
		header('Cache-Control: no-cache, no-store, must-revalidate');
		header('Pragma: no-cache');
		echo $guide;

		// 响应体已输出完毕：返回空 yield() 的响应，避免框架再发一次头部
		return new class implements ResponseInterface {
			public function yield(): void
			{
				// 状态码 / 头部 / 响应体均由控制器直接输出
			}
		};
	}

	/**
	 * 读取仓库根 agent/install-agent-guide.md
	 *
	 * ROOT_DIR 指向项目根：宿主机即仓库根；镜像内由 Dockerfile.build stage 3
	 * COPY 到 /var/www/html/agent/ 下，与安装脚本同一目录。文件缺失 / 不可读
	 * 属于部署事故（如镜像漏 COPY），必须 500 + error_log 显式失败——静默返回
	 * 空指南会让 AI 拿不到任何执行步骤
	 */
	private function readGuide(): string
	{
		$guide_path = ROOT_DIR . '/agent/install-agent-guide.md';

		$guide = is_file($guide_path) && is_readable($guide_path)
			? file_get_contents($guide_path)
			: false;

		if (!is_string($guide) || '' === $guide) {
			error_log(sprintf('[InstallAgentGuide] 安装指南缺失或不可读：%s', $guide_path));

			throw new RuntimeException('安装指南缺失或读取失败，请检查 Hub 服务端部署（agent/install-agent-guide.md）');
		}

		return $guide;
	}
}
