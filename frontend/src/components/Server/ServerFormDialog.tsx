import { useContext, useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { toast } from 'sonner';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import z from 'zod';
import { Server, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog.tsx';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Spinner } from '@/components/ui/spinner.tsx';
import { Textarea } from '@/components/ui/textarea.tsx';
import { ServerGroupSelect } from '@/components/Server/ServerGroupSelect.tsx';
import { ServerTokenGuide } from '@/components/Server/ServerTokenGuide.tsx';
import { StoreContext } from '@/store/storeContext.ts';
import { getDefaultServerGroupName, getServerGroupNames } from '@/lib/serverFormat.ts';
import type { ServerCreateResultType, ServerWithStatusType } from '@/lib/types.ts';

/**
 * 添加 / 编辑服务器弹窗（PRD §5.1「新增 / 编辑」，原型 openServerAddModal）。
 *
 * 添加与编辑复用同一弹窗：两边字段（名称 / 备注 / 分组）与校验完全一致，拆成两个只会让
 * zod schema 与提交逻辑复制两份（与 AccountDialog 同一取舍）。布局为单列「基础信息」分区
 * （R53），分组用 ServerGroupSelect（R35 / R59）。
 *
 * 添加成功后的「安装指引态」：Token 明文与含 Token 的一行安装命令只在**同一弹窗内**展示
 * 这一次（store.createServer 的返回即唯一一次完整凭据，PRD §5.6 / D6），关闭弹窗或卸载
 * 组件后内存态立即清理，不写入任何持久化存储；列表 / 详情 / toast 不出现 Token。
 */

/** 长度上限与后端 ServerPayload 对齐（190 / 2000）：前端先拦，少一次无效请求 */
const MAX_NAME_LENGTH = 190;
const MAX_NOTE_LENGTH = 2000;

const serverFormSchema = z.object({
  // trim 先于 min：空白字符名称在前端就被判空（后端同样拒绝）
  name: z
    .string()
    .trim()
    .min(1, { message: '服务器名称不能为空' })
    .max(MAX_NAME_LENGTH, { message: `服务器名称不能超过 ${MAX_NAME_LENGTH} 个字符` }),
  note: z.string().max(MAX_NOTE_LENGTH, { message: `备注不能超过 ${MAX_NOTE_LENGTH} 个字符` }),
  // 分组来自 server_groups 字典（refinements-v0.1.2 §3.1）：只校验非空，
  // 可选值由字典决定，是否在字典内由后端 400 兜底
  group: z.string().min(1, { message: '请选择分组' }),
});

type ServerFormValuesType = z.infer<typeof serverFormSchema>;

type ServerFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 编辑目标；null = 新建 */
  server?: ServerWithStatusType | null;
  /** 编辑保存成功后的回调（详情页重拉详情；列表页不传，store 已按当前条件刷新列表） */
  onSaved?: () => void | Promise<void>;
};

export const ServerFormDialog = observer(({ open, onOpenChange, server = null, onSaved }: ServerFormDialogProps) => {
  const store = useContext(StoreContext);
  const isEdit = server !== null;

  /**
   * 新建成功后的凭据材料（Token 明文 + 安装命令）：只存本组件内存态，弹窗关闭即清理，
   * 不落入 store observable 与 localStorage（PRD §5.6 / D6）。
   */
  const [created, setCreated] = useState<ServerCreateResultType | null>(null);
  const [submitting, setSubmitting] = useState(false);

  /**
   * 分组选项来自字典（refinements-v0.1.2 §3.1）：优先 store.serverGroupDict，
   * 字典尚未加载时回落列表接口返回的计数键（后端已按字典输出全部名称，键集合一致）。
   * 编辑目标的分组若不在字典里也保留，避免打开表单就丢失当前值。
   */
  const groupNames =
    store.serverGroupDict.length > 0 ? getServerGroupNames(store.serverGroupDict) : Object.keys(store.serverGroups);
  const currentGroup = server?.group ?? '';
  const defaultGroup = currentGroup || getDefaultServerGroupName(store.serverGroupDict) || groupNames[0] || '';
  const groupOptions = currentGroup && !groupNames.includes(currentGroup) ? [currentGroup, ...groupNames] : groupNames;

  const form = useForm<ServerFormValuesType>({
    resolver: zodResolver(serverFormSchema),
    defaultValues: {
      name: '',
      note: '',
      group: defaultGroup,
    },
  });

  const serverId = server?.id ?? null;
  // 每次打开重置：新建回空表单，编辑灌入当前值。只按 open 与目标 id 重置——详情页 30s
  // 轮询会生成新的 server 对象引用，把 server 纳入依赖会在用户编辑中途重置表单；
  // 关闭时清理安装指引态，Token 明文不等下次打开
  useEffect(() => {
    if (!open) {
      setCreated(null);
      return;
    }
    form.reset({
      name: server?.name ?? '',
      note: server?.note ?? '',
      group: server?.group ?? defaultGroup,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, serverId, form]);

  const handleSubmit = async (values: ServerFormValuesType) => {
    if (submitting) {
      return;
    }
    setSubmitting(true);

    try {
      if (isEdit && server) {
        const ok = await store.updateServer(server.id, {
          name: values.name,
          note: values.note,
          group: values.group,
        });
        // 失败时保持弹窗打开：store 已按后端 message toast，用户改完可直接重试
        if (!ok) {
          return;
        }
        toast.success('服务器已更新', { position: 'top-center' });
        onOpenChange(false);
        await onSaved?.();
        return;
      }

      const result = await store.createServer({
        name: values.name,
        note: values.note,
        group: values.group,
      });
      // 创建失败同样保持打开，避免用户重复点击产生第二台服务器
      if (!result) {
        return;
      }
      // 同一弹窗内切换到安装指引态：Token 明文只在这一个内存态里完整出现
      setCreated(result);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* 仅在「已创建 / Token 指引」态追加 overflow-x-hidden 兜底；表单态不加，
          以免裁切分组浮层（R55） */}
      <DialogContent className={created ? 'overflow-x-hidden sm:max-w-[600px]' : 'sm:max-w-[600px]'}>
        {created ? (
          <>
            <DialogHeader>
              <DialogTitle className="text-base">「{created.server.name}」已创建</DialogTitle>
              <DialogDescription>
                在被监控机器上执行下面的命令，Agent 安装后会自动连接 Hub 并保持长连接。
              </DialogDescription>
            </DialogHeader>

            <ServerTokenGuide token={created.token} installCommand={created.install_command} />

            <DialogFooter>
              <Button onClick={() => onOpenChange(false)}>完成</Button>
            </DialogFooter>
          </>
        ) : (
          <Form {...form}>
            <form onSubmit={form.handleSubmit(handleSubmit)} className="flex flex-col gap-4">
              <DialogHeader>
                <DialogTitle className="text-base">{isEdit ? '编辑服务器' : '添加服务器'}</DialogTitle>
                <DialogDescription>
                  {isEdit
                    ? '修改名称、备注或分组；未修改的字段保持原值'
                    : '添加后生成 Agent Token，在被监控机器上执行一行安装命令即可（自动识别架构、注册 systemd 服务）。'}
                </DialogDescription>
              </DialogHeader>

              <div className="flex flex-col gap-2.5">
                <div className="flex items-center gap-2">
                  <Server className="text-muted-foreground size-4" aria-hidden="true" />
                  <h3 className="text-[13px] font-semibold">基础信息</h3>
                </div>

                <div className="flex flex-col gap-4">
                  <FormField
                    control={form.control}
                    name="name"
                    render={({ field }) => (
                      <FormItem className="gap-1.5">
                        <FormLabel>
                          名称<span className="text-destructive"> *</span>
                        </FormLabel>
                        <FormControl>
                          <Input {...field} placeholder="如 Tokyo VPS" autoComplete="off" disabled={submitting} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="note"
                    render={({ field }) => (
                      <FormItem className="gap-1.5">
                        <FormLabel>备注</FormLabel>
                        <FormControl>
                          <Textarea
                            {...field}
                            rows={3}
                            maxLength={MAX_NOTE_LENGTH}
                            placeholder="用途、位置等（可选）"
                            disabled={submitting}
                            className="max-h-40 min-h-16"
                          />
                        </FormControl>
                        {/* 实时字数（R71）：与后端 ServerPayload::MAX_NOTE_LENGTH 对齐，防止提交后才报错 */}
                        <p className="text-muted-foreground text-right text-xs tabular-nums">
                          {field.value.length}/{MAX_NOTE_LENGTH}
                        </p>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="group"
                    render={({ field }) => (
                      <FormItem className="gap-1.5">
                        <FormLabel htmlFor="server-group">分组</FormLabel>
                        <ServerGroupSelect
                          id="server-group"
                          value={field.value}
                          groups={groupOptions}
                          onChange={field.onChange}
                          disabled={submitting}
                        />
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
              </div>

              {/* 凭据说明（R53）：编辑态提示 Token 不受影响，避免用户误以为改名 / 换组会轮换凭据 */}
              <p className="text-muted-foreground flex items-start gap-1.5 text-xs leading-relaxed">
                <ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {isEdit
                    ? 'Agent Token 不受本次修改影响；需要轮换请在详情页「重置 Token」。'
                    : '凭据只有 Agent Token：仅创建时完整展示一次，服务端只保存哈希，不需要 SSH 密码或密钥。'}
                </span>
              </p>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
                  取消
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting && <Spinner />}
                  {submitting ? (isEdit ? '保存中…' : '创建中…') : isEdit ? '保存修改' : '创建并生成 Token'}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        )}
      </DialogContent>
    </Dialog>
  );
});
