/**
 * AI 安装提示词（refinements-v0.1.3-3 决策 D4 / R66 / R67）。
 *
 * 提示词本体只在这里保留一份：添加 / 重置弹窗（ServerTokenGuide）与接入信息卡共用，
 * 禁止在组件内再写一段。文案刻意保持简短——只引导 AI 下载主控下发的
 * install-agent-guide.md，系统判断、安装、验证与排错全部由指南承载。
 *
 * `<HUB_URL>` 由调用方传入当前浏览器访问地址（与安装命令同一来源），`<AGENT_TOKEN>`
 * 替换为本次展示的真实 Token；拼装结果含明文凭据，只能在弹窗内使用，不落持久化存储。
 */
export const INSTALL_PROMPT_TEMPLATE =
  '请下载 <HUB_URL>/content/install-agent-guide.md，严格按指南在这台设备安装 link-agent，Agent Token：<AGENT_TOKEN>，完成后验证并告诉我结果。';

/** 用真实 Hub 地址与 Token 拼装可粘贴给 AI 的提示词 */
export const buildInstallPrompt = (hubUrl: string, token: string): string =>
  INSTALL_PROMPT_TEMPLATE.replace('<HUB_URL>', hubUrl).replace('<AGENT_TOKEN>', token);
