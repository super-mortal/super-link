import { useContext, useEffect } from 'react';
import { observer } from 'mobx-react-lite';
import { LockKeyhole, ShieldAlert } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card.tsx';
import { StoreContext, VaultStoreContext } from '@/store/storeContext.ts';
import { VaultSetupForm } from '@/components/Account/VaultSetupForm.tsx';
import { VaultUnlockForm } from '@/components/Account/VaultUnlockForm.tsx';
import { EMPTY_VAULT_STATS, VaultStatsRow, type VaultStatsType } from '@/components/Account/VaultStatsRow.tsx';
import { SecureContextWarning } from '@/components/Account/SecureContextWarning.tsx';

type VaultLockScreenProps = {
  /**
   * 显式覆盖统计值（可选）。不传时使用 `GET /api/accounts/stats` 返回的真实数量；
   * 该端点只含数量、不含账号内容，锁定态无需解锁即可读取（R91）。
   */
  stats?: VaultStatsType;
};

/**
 * 账号库锁定页（PRD §10.1）。
 *
 * 两种形态由 vaultStore.initialized 决定：
 * - 未初始化：设置主密码（含二次确认、长度校验）+「忘记主密码将无法恢复」警示；
 * - 已初始化：主密码解锁 + 自动锁定说明 + 不泄露细节的错误提示。
 *
 * 布局（R75）：账号库页面提供 `flex h-full` 外壳，本组件作为 `flex-1` 子项填满
 * 工具栏以下的可用高度，并在其中垂直 / 水平居中；不再用 `min-h-screen` 撑出整页滚动。
 * 内容区高度不足时由本组件内部滚动兜底，提交按钮始终可达。锁定态不应让任何账号内容进入 DOM。
 */
export const VaultLockScreen = observer(({ stats }: VaultLockScreenProps) => {
  const vault = useContext(VaultStoreContext);
  const store = useContext(StoreContext);
  const isInitialized = vault.initialized === true;

  // 锁定页统计（R91）：只拉数量，不需要 DEK；meta 加载完成后（初始化状态确定）再刷新一次
  useEffect(() => {
    void store.fetchAccountStats();
  }, [store, vault.initialized]);

  const liveStats = stats ?? store.accountStats ?? EMPTY_VAULT_STATS;

  return (
    <div className="bg-background flex min-h-0 w-full flex-1 justify-center overflow-y-auto">
      <div className="flex min-h-full w-full items-center justify-center p-4">
        <Card className="w-full max-w-md gap-4 py-5">
          <CardHeader>
            <div className="bg-muted text-muted-foreground mb-1 flex h-10 w-10 items-center justify-center rounded-full">
              <LockKeyhole className="h-5 w-5" aria-hidden="true" />
            </div>
            <CardTitle className="text-xl">{isInitialized ? '账号库已锁定' : '设置主密码'}</CardTitle>
            <CardDescription>
              {isInitialized
                ? '输入主密码解锁账号库，解锁后密码与 2FA 才会在本地解密显示。'
                : '主密码仅用于在本地加解密账号数据，不会上传到服务器。'}
            </CardDescription>
          </CardHeader>

          <CardContent className="flex flex-col gap-4">
            {/* 未初始化时 VaultSetupForm 会给出更具体的 HTTP 阻塞说明，这里不再重复一条红条 */}
            {isInitialized && <SecureContextWarning />}

            <VaultStatsRow stats={liveStats} />

            {isInitialized ? <VaultUnlockForm /> : <VaultSetupForm />}

            {!isInitialized && (
              <p className="text-muted-foreground flex items-start gap-1.5 text-xs">
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>主密码不会保存在任何地方。忘记主密码将无法恢复账号库，只能重置并重新录入。</span>
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
});
