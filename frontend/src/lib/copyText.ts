import { toast } from 'sonner';

/**
 * 明文复制入口（记事等非敏感文本，refinements-v0.1.3 R8）。
 *
 * 与账号库 `copySecret` 同一口径：toast 里绝不出现被复制的内容，避免明文进入通知中心
 * 与日志；失败（非安全上下文 / 权限被拒）时提示手动复制，不吞异常。默认提示「已复制」，
 * 调用方可传入更具体的成功文案（如接入信息卡的「安装命令已复制」），仍不带内容。
 * 单独命名 copyText 以区别于账号库的敏感凭据场景，避免调用方误以为是密文清理逻辑。
 */
export const copyText = async (value: string, successMessage = '已复制'): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(successMessage, { position: 'top-center' });
    return true;
  } catch {
    toast.error('复制失败，请手动复制', { position: 'top-center' });
    return false;
  }
};
