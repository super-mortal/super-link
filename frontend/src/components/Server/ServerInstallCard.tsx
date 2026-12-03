import { useContext, useState, useSyncExternalStore } from 'react';
import { Copy, Sparkles } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog.tsx';
import { Button } from '@/components/ui/button.tsx';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card.tsx';
import { Spinner } from '@/components/ui/spinner.tsx';
import { StoreContext } from '@/store/storeContext.ts';
import { getAgentToken, subscribeAgentToken } from '@/lib/agentTokenCache.ts';
import { copySecret } from '@/lib/copySecret.ts';
import { buildInstallPrompt } from '@/lib/installPrompt.ts';
import type { ServerTokenResponseType, ServerWithStatusType } from '@/lib/types.ts';

/** 会话内没有明文时的掩码（R66：刷新 / 换会话后只显示掩码） */
const TOKEN_MASK = 'slk_••••••';

/** 一行安装命令：Hub 地址取浏览器实际访问地址，与后端请求推导同源 */
const buildInstallCommand = (hubUrl: string, token: string): string =>
  `curl -fsSL "${hubUrl}/content/install-agent" | sudo bash -s -- --hub-url "${hubUrl}" --token "${token}"`;

type CopyKindType = 'install' | 'prompt';

type ServerInstallCardProps = {
  server: ServerWithStatusType;
  /** 会话外确认重置成功后的回调：详情页复用重置成功弹窗展示新 Token 指引 */
  onResetForCopy?: (result: ServerTokenResponseType) => void;
};

/**
 * 接入信息卡（PRD §5.5 / D6 / R66 / §5 方案 A+C）。
 *
 * 会话内（本次刚添加 / 重置过）：内存里有真实 Token，代码块显示完整命令，两个按钮直接复制
 * 真实内容；会话外（刷新 / 换会话）：内存无 Token，代码块显示 `slk_••••••` 掩码，点击任一
 * 复制按钮先二次确认，确认后调用重置 Token 接口拿到新明文，复制完整内容并打开安装指引弹窗。
 *
 * 安全纪律：Token 明文只存前端内存（lib/agentTokenCache 模块级 Map），不写 localStorage /
 * sessionStorage / Cookie / 日志；toast 只提示复制结果，不带内容与 Token。服务端仍只存哈希。
 */
export const ServerInstallCard = ({ server, onResetForCopy }: ServerInstallCardProps) => {
  const store = useContext(StoreContext);
  const token = useSyncExternalStore(subscribeAgentToken, () => getAgentToken(server.id));
  const hubUrl = window.location.origin;
  const installCommand = buildInstallCommand(hubUrl, token ?? TOKEN_MASK);

  const [confirmKind, setConfirmKind] = useState<CopyKindType | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const copyContent = (kind: CopyKindType, realToken: string) => {
    if (kind === 'prompt') {
      void copySecret(buildInstallPrompt(hubUrl, realToken), 'AI 安装提示词已复制');
      return;
    }
    void copySecret(buildInstallCommand(hubUrl, realToken), '安装命令已复制');
  };

  const handleCopy = (kind: CopyKindType) => {
    if (token !== null) {
      copyContent(kind, token);
      return;
    }
    // 会话外没有明文：先确认重置，确认后再生成并复制完整内容
    setConfirmKind(kind);
  };

  const handleConfirmReset = async () => {
    if (confirmKind === null || submitting) {
      return;
    }
    setSubmitting(true);

    try {
      const result = await store.resetServerToken(server.id);
      // 失败时留在确认弹窗：store 已按后端 message toast，可直接重试
      if (!result) {
        return;
      }
      copyContent(confirmKind, result.token);
      setConfirmKind(null);
      onResetForCopy?.(result);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card>
      {/* 头部改为 flex-wrap：窄列时两个长文字按钮换行到下一行，标题不被 grid 右列挤成竖排（R79）；
          操作区占满剩余宽度、按钮等分，换行后不留下左侧空白 */}
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-base whitespace-nowrap">接入信息</CardTitle>
        <CardAction className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="flex-1 whitespace-nowrap"
            onClick={() => handleCopy('install')}
          >
            <Copy />
            复制安装命令
          </Button>
          <Button variant="outline" size="sm" className="flex-1 whitespace-nowrap" onClick={() => handleCopy('prompt')}>
            <Sparkles />
            复制 AI 提示词
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {/* 块级代码块 + 块内横向滚动：模板里的 Hub 地址可能很长，不能撑宽卡片（R55）；滚动条隐藏保持外观整洁 */}
        <code className="no-scrollbar bg-muted block max-w-full overflow-x-auto rounded-md px-3.5 py-3 font-mono text-xs leading-relaxed whitespace-nowrap">
          {installCommand}
        </code>
      </CardContent>

      <AlertDialog
        open={confirmKind !== null}
        onOpenChange={(open) => {
          if (!open && !submitting) {
            setConfirmKind(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>生成「{server.name}」的完整安装内容？</AlertDialogTitle>
            <AlertDialogDescription>
              Token 明文只展示一次，需要重置 Token 才能生成完整内容；重置后旧 Token 立即失效，已安装的 Agent
              需要重新安装。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={submitting}>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={submitting}
              onClick={(event) => {
                // 拦截默认关闭：重置失败时留在弹窗里重试
                event.preventDefault();
                void handleConfirmReset();
              }}
            >
              {submitting && <Spinner />}
              重置并复制
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
};
