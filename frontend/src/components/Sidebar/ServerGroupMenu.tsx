import * as React from 'react';
import { IconDotsVertical } from '@tabler/icons-react';
import { observer } from 'mobx-react-lite';
import { toast } from 'sonner';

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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog.tsx';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Label } from '@/components/ui/label.tsx';
import { Spinner } from '@/components/ui/spinner.tsx';
import { SidebarDotColorItems } from '@/components/Sidebar/SidebarDotColorMenu.tsx';
import { SIDEBAR_ROW_ACTION_CLASS } from '@/lib/sidebarRow.ts';
import type { GroupDictItemType } from '@/lib/types.ts';
import { StoreContext } from '@/store/storeContext.ts';
import { cn } from '@/lib/utils.ts';

type ServerGroupMenuProps = {
  /** 侧栏当前渲染的分组（取自 server_groups 字典，含 id 与计数） */
  group: GroupDictItemType;
};

/**
 * 服务器分组行的三点菜单（refinements-v0.1.3-2 R26）。
 *
 * 分组管理从设置页移到这里：重命名 / 删除 / 颜色。
 * - 重命名走 store.renameServerGroup（后端单事务同步字典与 servers.group_name）；
 * - 删除只在空分组时放开：非空分组与后端 400 同口径直接拒绝并提示数量，不发请求；
 *   只剩一个分组时禁用删除（后端同样 400），删除空分组需二次确认；
 * - 颜色子菜单与平台 / 分组行共用 SidebarDotColorItems，不复制调色板。
 *
 * 弹窗渲染在 DropdownMenu 之外：菜单关闭后 Dialog / AlertDialog 仍在，
 * 且避免 Radix 菜单收起时把弹窗一起卸载。
 */
export const ServerGroupMenu = observer(({ group }: ServerGroupMenuProps) => {
  const store = React.useContext(StoreContext);

  // 用字典里的最新行（重命名后名称 / 计数会变），字典缺失时回落传入值
  const currentGroup = store.serverGroupDict.find((item) => item.id === group.id) ?? group;
  const canDelete = store.serverGroupDict.length > 1;

  const [renamingOpen, setRenamingOpen] = React.useState(false);
  const [renameValue, setRenameValue] = React.useState(currentGroup.name);
  const [renaming, setRenaming] = React.useState(false);
  const [deletingOpen, setDeletingOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);

  const openRename = () => {
    setRenameValue(currentGroup.name);
    setRenamingOpen(true);
  };

  const handleRename = async (event: React.FormEvent) => {
    event.preventDefault();

    if (renaming) {
      return;
    }

    const name = renameValue.trim();
    if (name === '') {
      toast.error('请输入分组名', { position: 'top-center' });
      return;
    }
    // 名称没变直接关闭，不发一次无意义的 PATCH
    if (name === currentGroup.name) {
      setRenamingOpen(false);
      return;
    }

    setRenaming(true);
    try {
      const ok = await store.renameServerGroup(currentGroup.id, name);
      if (ok) {
        setRenamingOpen(false);
      }
    } finally {
      setRenaming(false);
    }
  };

  /** 删除前置拦截：最后一个分组 / 非空分组都不发请求，与服务端 400 同口径 */
  const requestDelete = () => {
    if (!canDelete) {
      toast.error('至少保留一个分组', { position: 'top-center' });
      return;
    }
    if (currentGroup.count > 0) {
      toast.error(`分组「${currentGroup.name}」下还有 ${currentGroup.count} 台服务器，请先移出后再删除`, {
        position: 'top-center',
      });
      return;
    }

    setDeletingOpen(true);
  };

  const handleDelete = async () => {
    if (deleting) {
      return;
    }

    setDeleting(true);
    try {
      const ok = await store.deleteServerGroup(currentGroup.id);
      // 失败时留在确认框里重试：错误提示由统一请求层按后端 message 弹出
      if (ok) {
        setDeletingOpen(false);
      }
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" className={cn(SIDEBAR_ROW_ACTION_CLASS, 'cursor-pointer')}>
            <IconDotsVertical />
            <span className="sr-only">更多</span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side="right" className="w-40 rounded-lg">
          <DropdownMenuItem onClick={openRename}>重命名</DropdownMenuItem>
          <DropdownMenuItem disabled={!canDelete} onClick={requestDelete}>
            删除
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <SidebarDotColorItems scope="group" name={currentGroup.name} />
        </DropdownMenuContent>
      </DropdownMenu>

      {/* 重命名弹窗：autoFocus + onFocus 选中全部原名，直接输入即替换；回车提交、Esc 取消 */}
      <Dialog open={renamingOpen} onOpenChange={(open) => !open && !renaming && setRenamingOpen(false)}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle className="text-base">重命名分组</DialogTitle>
            <DialogDescription>分组改名后，组内服务器自动跟随（{currentGroup.count} 台服务器）。</DialogDescription>
          </DialogHeader>

          <form className="flex flex-col gap-4" onSubmit={(event) => void handleRename(event)}>
            <div className="flex flex-col gap-2">
              <Label htmlFor="server-group-rename-input">分组名称</Label>
              <Input
                id="server-group-rename-input"
                value={renameValue}
                autoFocus
                onFocus={(event) => event.target.select()}
                onChange={(event) => setRenameValue(event.target.value)}
                autoComplete="off"
                spellCheck={false}
                disabled={renaming}
              />
            </div>

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setRenamingOpen(false)} disabled={renaming}>
                取消
              </Button>
              <Button type="submit" disabled={renaming}>
                {renaming && <Spinner />}
                保存
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* 删除空分组二次确认 */}
      <AlertDialog open={deletingOpen} onOpenChange={(open) => !open && !deleting && setDeletingOpen(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除分组「{currentGroup.name}」？</AlertDialogTitle>
            <AlertDialogDescription>该分组下没有服务器，删除后不可恢复。</AlertDialogDescription>
          </AlertDialogHeader>

          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 dark:bg-destructive/60 text-white shadow-xs"
              disabled={deleting}
              onClick={(event) => {
                // 拦截默认关闭：删除失败时要留在弹窗里重试
                event.preventDefault();
                void handleDelete();
              }}
            >
              {deleting && <Spinner />}
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
});
