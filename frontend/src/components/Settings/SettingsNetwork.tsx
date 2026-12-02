import { observer } from 'mobx-react-lite';
import * as React from 'react';
import { Check } from 'lucide-react';
import { toast } from 'sonner';

import { StoreContext } from '@/store/storeContext.ts';
import { Button } from '@/components/ui/button.tsx';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card.tsx';
import { Checkbox } from '@/components/ui/checkbox.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Label } from '@/components/ui/label.tsx';
import { Spinner } from '@/components/ui/spinner.tsx';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group.tsx';
import {
  GithubAccessModeType,
  NetworkProbeResultType,
  NetworkTestResultType,
  OutboundProxyTypeType,
} from '@/lib/types.ts';
import { cn } from '@/lib/utils.ts';

/** 三档策略（PRD O-5）：与后端 Config::GITHUB_ACCESS_MODES 保持一致 */
const ACCESS_MODES: { id: GithubAccessModeType; title: string; desc: string }[] = [
  { id: 'auto', title: '自动（推荐）', desc: '优先直连，10 秒内失败后再尝试代理' },
  { id: 'proxy', title: '始终使用代理', desc: '所有 GitHub 请求都经代理访问' },
  { id: 'direct', title: '不使用代理', desc: '只直连 github.com，不使用代理' },
];

/**
 * 常用免费加速前缀（refinements-v0.1.3 R18）：只作点选入口，不写默认值。
 * 完整形式与后端 Config::normalizeGithubProxyPrefix 一致（https + 末尾 /），
 * 第三方代理可能失效，失效时用户可更换或留空直连。
 */
const PROXY_PRESETS = ['https://ghfast.top/', 'https://gh-proxy.org/', 'https://gh-proxy.com/'] as const;

/** 出站代理类型（R19）：与后端 Config::OUTBOUND_PROXY_TYPES 一致 */
const OUTBOUND_PROXY_TYPES: { id: OutboundProxyTypeType; title: string; placeholder: string }[] = [
  { id: 'none', title: '不使用', placeholder: '' },
  { id: 'http', title: 'HTTP', placeholder: 'http://host:8080' },
  { id: 'socks5', title: 'SOCKS5', placeholder: 'socks5://host:1080' },
];

const OUTBOUND_PROXY_SCHEMES = ['http:', 'https:', 'socks5:', 'socks5h:'];

/** 测试目标固定为本项目仓库（R73 / D2），与后端 SettingsNetworkTestController::PROBE_REPOSITORY 一致 */
const PROBE_TARGET = 'https://github.com/super-mortal/super-link.git';

/** 展示用简短名称：https://ghfast.top/ → ghfast.top */
const presetLabel = (prefix: string) => prefix.replace(/^https:\/\//i, '').replace(/\/$/, '');

/** 安全解析 URL，非法时返回 null（不用正则硬拼，避免误判 host / 凭据 / 路径） */
const parseUrl = (value: string): URL | null => {
  try {
    return new URL(value);
  } catch {
    return null;
  }
};

/**
 * 加速前缀校验：与后端 normalizeGithubProxyPrefix 对齐——
 * https、必须有 host、不允许用户名 / 密码 / query / fragment（空值视为未配置）。
 */
const isValidProxyPrefix = (value: string): boolean => {
  if (value === '') {
    return true;
  }

  const url = parseUrl(value);
  return (
    url !== null &&
    url.protocol === 'https:' &&
    url.hostname !== '' &&
    url.username === '' &&
    url.password === '' &&
    url.search === '' &&
    url.hash === ''
  );
};

/**
 * 出站代理地址校验：与后端 SettingsNetworkUpdateController::normalizeOutboundProxyUrl 对齐。
 * 返回错误文案，null 表示通过。
 */
const validateOutboundProxyUrl = (value: string, type: OutboundProxyTypeType): string | null => {
  if (type === 'none') {
    return null;
  }
  if (value === '') {
    return '已选择出站代理类型，请填写代理地址';
  }

  const url = parseUrl(value);
  if (url === null || url.hostname === '') {
    return '代理地址格式不正确，请填写完整地址（如 http://host:8080）';
  }

  const scheme = url.protocol.toLowerCase();
  if (!OUTBOUND_PROXY_SCHEMES.includes(scheme)) {
    return '代理地址只支持 http://、https://、socks5:// 或 socks5h://';
  }
  if (url.search !== '' || url.hash !== '') {
    return '代理地址不能包含查询参数或片段';
  }
  if (url.pathname !== '' && url.pathname !== '/') {
    return '代理地址不能包含路径';
  }
  if (type === 'http' && scheme !== 'http:' && scheme !== 'https:') {
    return '代理类型为 HTTP 时，地址必须以 http:// 或 https:// 开头';
  }
  if (type === 'socks5' && scheme !== 'socks5:' && scheme !== 'socks5h:') {
    return '代理类型为 SOCKS5 时，地址必须以 socks5:// 或 socks5h:// 开头';
  }

  return null;
};

/** 超时判定与后端 probeLsRemote 一致：退出码 124 / 137 或错误信息为「超时（N 秒）」 */
const isProbeTimeout = (probe: NetworkProbeResultType) =>
  probe.exit_code === 124 || probe.exit_code === 137 || (probe.error ?? '').startsWith('超时');

/** 单路探测结果卡（直连 / 加速代理共用，避免两份 JSX） */
const ProbeResult = ({
  label,
  emptyText,
  probe,
}: {
  label: string;
  emptyText: string;
  probe: NetworkProbeResultType | null;
}) => {
  if (probe === null) {
    return (
      <div className="rounded-lg border border-dashed p-3">
        <p className="text-sm font-medium">{label}</p>
        <p className="text-muted-foreground mt-1 text-xs">{emptyText}</p>
      </div>
    );
  }

  const timedOut = isProbeTimeout(probe);
  const status = probe.reachable ? '可用' : timedOut ? '超时' : '不可用';
  const tone = probe.reachable
    ? 'text-green-600 dark:text-green-400'
    : timedOut
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-destructive';

  return (
    <div className="rounded-lg border p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">{label}</p>
        <span className={cn('text-xs font-medium', tone)}>{status}</span>
      </div>
      <p className="text-muted-foreground mt-1 text-xs break-all">{probe.target}</p>
      <p className="text-muted-foreground text-xs">耗时 {probe.elapsed_ms} ms</p>
      {probe.error !== null && <p className={cn('mt-1 text-xs', tone)}>{probe.error}</p>}
    </div>
  );
};

export const SettingsNetwork = observer(() => {
  const store = React.useContext(StoreContext);

  const settings = store.networkSettings;
  const [mode, setMode] = React.useState<GithubAccessModeType>('auto');
  const [proxyPrefix, setProxyPrefix] = React.useState('');
  const [updateCheck, setUpdateCheck] = React.useState(true);
  const [outboundType, setOutboundType] = React.useState<OutboundProxyTypeType>('none');
  const [outboundUrl, setOutboundUrl] = React.useState('');
  const [isSaving, setIsSaving] = React.useState(false);
  const [isPrefixTesting, setIsPrefixTesting] = React.useState(false);
  const [isOutboundTesting, setIsOutboundTesting] = React.useState(false);
  const [prefixTestResult, setPrefixTestResult] = React.useState<NetworkTestResultType | null>(null);
  const [outboundTestResult, setOutboundTestResult] = React.useState<NetworkProbeResultType | null>(null);

  React.useEffect(() => {
    store.fetchNetworkSettings();
  }, [store]);

  // 服务端生效值（数据库设置或环境变量默认值）到达后同步表单；保存后的响应也会走到这里
  React.useEffect(() => {
    if (!settings) {
      return;
    }
    setMode(settings.mode);
    setProxyPrefix(settings.proxy_prefix);
    setUpdateCheck(settings.update_check);
    setOutboundType(settings.outbound_proxy_type);
    setOutboundUrl(settings.outbound_proxy_url);
    setPrefixTestResult(null);
    setOutboundTestResult(null);
  }, [settings]);

  /** 加速前缀校验，返回归一化后的值；失败时 toast 并返回 null */
  const validatePrefix = (): string | null => {
    const prefix = proxyPrefix.trim();
    if (!isValidProxyPrefix(prefix)) {
      toast.error('加速前缀必须以 https:// 开头，且不能包含用户名、密码、查询参数或片段', {
        position: 'top-center',
      });
      return null;
    }

    return prefix;
  };

  /** 出站代理校验，返回待提交地址（类型为「不使用」时为空串）；失败时 toast 并返回 null */
  const validateOutbound = (): string | null => {
    // 类型为「不使用」时清空地址，避免旧地址残留在库里
    const value = outboundType === 'none' ? '' : outboundUrl.trim();
    const error = validateOutboundProxyUrl(value, outboundType);
    if (error !== null) {
      toast.error(error, { position: 'top-center' });
      return null;
    }

    return value;
  };

  const handleSave = async () => {
    const prefix = validatePrefix();
    if (prefix === null) {
      return;
    }
    const outboundValue = validateOutbound();
    if (outboundValue === null) {
      return;
    }

    setIsSaving(true);
    try {
      await store.saveNetworkSettings({
        mode,
        proxy_prefix: prefix,
        update_check: updateCheck,
        outbound_proxy_type: outboundType,
        outbound_proxy_url: outboundValue,
      });
    } finally {
      setIsSaving(false);
    }
  };

  /** 加速前缀卡：按当前访问策略探测直连 / 加速代理两路，结果只落在本卡 */
  const handlePrefixTest = async () => {
    const prefix = validatePrefix();
    if (prefix === null) {
      return;
    }
    // 「始终使用代理」没有前缀时后端只能给出不可用说明，这里提前拦截（PRD 效果表）
    if (mode === 'proxy' && prefix === '') {
      toast.error('「始终使用代理」需要先填写加速代理前缀', { position: 'top-center' });
      return;
    }
    const outboundValue = validateOutbound();
    if (outboundValue === null) {
      return;
    }

    setIsPrefixTesting(true);
    setPrefixTestResult(null);
    try {
      const result = await store.testNetworkConnection({
        mode,
        proxy_prefix: prefix,
        outbound_proxy_type: outboundType,
        outbound_proxy_url: outboundValue,
      });
      if (result) {
        setPrefixTestResult(result);
      }
    } finally {
      setIsPrefixTesting(false);
    }
  };

  /**
   * 出站代理卡：以 direct 模式携带当前出站代理调用同一测试端点，
   * 只取 direct 结果（即经出站代理访问 GitHub），结果只落在本卡。
   */
  const handleOutboundTest = async () => {
    const outboundValue = validateOutbound();
    if (outboundValue === null) {
      return;
    }

    setIsOutboundTesting(true);
    setOutboundTestResult(null);
    try {
      const result = await store.testNetworkConnection({
        mode: 'direct',
        proxy_prefix: '',
        outbound_proxy_type: outboundType,
        outbound_proxy_url: outboundValue,
      });
      if (result?.results.direct) {
        setOutboundTestResult(result.results.direct);
      }
    } finally {
      setIsOutboundTesting(false);
    }
  };

  const activeOutboundType = OUTBOUND_PROXY_TYPES.find((item) => item.id === outboundType);
  // 与后端 normalizeGithubProxyPrefix 对齐：非空前缀统一补末尾 /，保证展示地址与实际探测一致
  const effectivePrefix = proxyPrefix.trim();
  const normalizedPrefix = effectivePrefix === '' ? '' : `${effectivePrefix.replace(/\/+$/, '')}/`;
  const proxyTestTarget = `${normalizedPrefix}${PROBE_TARGET}`;

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">GitHub 访问策略</CardTitle>
          <CardDescription>影响 Skill 安装、检查更新与应用版本检查；不影响书签与账号库接口。</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {ACCESS_MODES.map((item) => {
            const active = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setMode(item.id)}
                className={cn(
                  'flex items-start gap-3 rounded-lg border p-3 text-left transition',
                  active ? 'border-primary bg-primary/5' : 'border-border hover:bg-accent/50'
                )}
              >
                <span
                  className={cn(
                    'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border',
                    active ? 'border-primary bg-primary text-primary-foreground' : 'border-border'
                  )}
                >
                  {active && <Check className="size-3" />}
                </span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-sm font-medium">{item.title}</span>
                  <span className="text-muted-foreground text-xs leading-relaxed">{item.desc}</span>
                </span>
              </button>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">加速前缀</CardTitle>
          <CardDescription>
            地址改写（加速前缀）：只改写 github.com / codeload.github.com 的下载地址（git insteadOf），不改变网络出口；
            与下方出站代理可叠加。留空时「自动」模式只直连；「始终使用代理」必须填写。预设为第三方代理，可能失效，
            失效时请更换或留空直连。
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground text-xs">常用预设</span>
            {PROXY_PRESETS.map((preset) => {
              const active = proxyPrefix.trim() === preset;
              return (
                <Button
                  key={preset}
                  type="button"
                  size="xs"
                  variant={active ? 'default' : 'outline'}
                  aria-pressed={active}
                  disabled={mode === 'direct'}
                  onClick={() => {
                    setProxyPrefix(preset);
                    setPrefixTestResult(null);
                  }}
                >
                  {presetLabel(preset)}
                </Button>
              );
            })}
          </div>
          <Input
            value={proxyPrefix}
            onChange={(event) => setProxyPrefix(event.target.value)}
            placeholder="https://你的代理域名/"
            autoComplete="off"
            spellCheck={false}
            disabled={mode === 'direct'}
          />
          <div className="rounded-lg border border-dashed p-3 text-xs">
            <p className="text-muted-foreground">测试目标（固定仓库，不支持任意 URL）</p>
            <p className="mt-0.5 font-medium break-all">{PROBE_TARGET}</p>
            <p className="text-muted-foreground mt-2">代理拼接后的实际地址</p>
            <p className="mt-0.5 break-all">{proxyTestTarget}</p>
          </div>
          {prefixTestResult && (
            <div className="flex flex-col gap-2">
              <div className="grid gap-2 sm:grid-cols-2">
                <ProbeResult
                  label="直连"
                  emptyText={mode === 'proxy' ? '当前档位只探测代理' : '本次未探测'}
                  probe={prefixTestResult.results.direct}
                />
                <ProbeResult
                  label="加速代理"
                  emptyText={mode === 'direct' ? '当前档位不探测代理' : '未填写加速前缀，未探测代理'}
                  probe={prefixTestResult.results.proxy}
                />
              </div>
              <p className="text-muted-foreground text-xs leading-relaxed">
                测试基于本项目仓库的 git ls-remote，与真实 clone 使用同一套地址改写与出站代理；测试的是 GitHub
                主机与代理链路，Skill
                安装使用的是同一套网络路径。若失败，请先确认加速前缀是否可用，必要时更换预设或留空直连。
              </p>
            </div>
          )}
        </CardContent>
        <CardFooter>
          <Button variant="outline" onClick={handlePrefixTest} disabled={isPrefixTesting}>
            {isPrefixTesting && <Spinner />}
            测试连接（git ls-remote，不下载仓库）
          </Button>
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">出站代理</CardTitle>
          <CardDescription>
            网络代理（出站代理）：网络层代理，作用于 git、GitHub API（版本检查 / Release 说明）与更新调用；
            与上方加速前缀（地址改写）可叠加。允许 user:pass 认证，密码以明文保存在本地数据库。保存后生效。
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label>代理类型</Label>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={outboundType}
              onValueChange={(value) => {
                if (value) {
                  setOutboundType(value as OutboundProxyTypeType);
                  setOutboundTestResult(null);
                }
              }}
            >
              {OUTBOUND_PROXY_TYPES.map((item) => (
                <ToggleGroupItem key={item.id} value={item.id}>
                  {item.title}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="outbound-proxy-url">代理地址</Label>
            <Input
              id="outbound-proxy-url"
              value={outboundUrl}
              onChange={(event) => setOutboundUrl(event.target.value)}
              placeholder={activeOutboundType?.placeholder || 'http://host:8080'}
              autoComplete="off"
              spellCheck={false}
              disabled={outboundType === 'none'}
            />
            <p className="text-muted-foreground text-xs leading-relaxed">
              {outboundType === 'none'
                ? '当前不使用出站代理。'
                : `示例：${outboundType === 'socks5' ? 'socks5://host:1080' : 'http://host:8080'}；socks5 会以 socks5h 使用（DNS 交给代理解析）。`}
            </p>
          </div>
          <div className="rounded-lg border border-dashed p-3 text-xs">
            <p className="text-muted-foreground">测试目标（固定仓库，不支持任意 URL）</p>
            <p className="mt-0.5 font-medium break-all">{PROBE_TARGET}</p>
            <p className="text-muted-foreground mt-2">以 direct 模式携带当前出站代理访问；未配置代理时为直连。</p>
          </div>
          {outboundTestResult && (
            <ProbeResult
              label={outboundType === 'none' ? '直连' : '经出站代理'}
              emptyText="本次未测试"
              probe={outboundTestResult}
            />
          )}
        </CardContent>
        <CardFooter>
          <Button variant="outline" onClick={handleOutboundTest} disabled={isOutboundTesting}>
            {isOutboundTesting && <Spinner />}
            测试连接（经出站代理，git ls-remote）
          </Button>
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">版本检查</CardTitle>
          <CardDescription>关闭后不再请求 api.github.com，关于页只显示本地版本。</CardDescription>
        </CardHeader>
        <CardContent>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={updateCheck} onCheckedChange={(value) => setUpdateCheck(value === true)} />
            启用版本检查
          </label>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button onClick={handleSave} disabled={isSaving}>
          {isSaving && <Spinner />}
          保存设置
        </Button>
      </div>
    </div>
  );
});
