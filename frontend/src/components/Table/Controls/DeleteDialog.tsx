import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog.tsx';
import React from 'react';

type DeleteDialogProps = {
  /** 确认删除的回调；异步实现允许返回 Promise */
  onConfirm: () => void | Promise<void>;
  itemsCount: number;
  /** 量词名词：书签为「项目」，Skill 为「Skill」，账号为「账号」 */
  noun?: string;
  /** 覆盖默认描述文案：账号删除需要额外说明会同时清除密码、2FA 与授权记录（PRD §10.3） */
  description?: string;
  /**
   * 受控模式（R83）：传入 open 时由调用方持有打开状态，不再渲染 AlertDialogTrigger。
   * 批量条用它绕开固定悬浮条里非受控触发链被卸载导致的「点了不弹」，点击删除必定打开弹窗。
   */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** 触发按钮 / 菜单项；受控模式下可省略 */
  children?: React.ReactNode;
};

export const DeleteDialog = ({
  onConfirm,
  itemsCount,
  noun = '项目',
  description,
  open,
  onOpenChange,
  children,
}: DeleteDialogProps) => {
  const isControlled = open !== undefined;

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      {!isControlled && <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>}
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>删除{itemsCount === 1 ? noun : `${itemsCount} 个${noun}`}？</AlertDialogTitle>
          <AlertDialogDescription>
            {description ?? `此操作无法撤销。${itemsCount === 1 ? `该${noun}` : `这些${noun}`}将被永久删除。`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex flex-col-reverse sm:flex-row">
          <AlertDialogCancel className="mt-2 sm:mt-0">取消</AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            className="bg-destructive hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 dark:bg-destructive/60 text-white shadow-xs"
          >
            删除
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
