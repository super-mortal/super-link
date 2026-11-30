import { NavigateOptions, useSearchParams } from 'react-router-dom';

/**
 * 列表页 URL 参数清空口径（refinements-v0.1.3 R16 / R11）：
 * `page` / `search` / `sort` / `order` / `tag` 一律置空，配合 `{ replace: true }` 使用。
 * 首帧恢复板块与后续切换模块共用同一份口径，避免把旧模块的列表状态带进新模块。
 */
export const LIST_URL_PARAMS_RESET: Record<string, null> = {
  page: null,
  search: null,
  sort: null,
  order: null,
  tag: null,
};

export const useUrlState = () => {
  const [searchParams, setSearchParams] = useSearchParams();

  const setUrlState = (updates: Record<string, string | number | null>, options?: NavigateOptions) => {
    setSearchParams(
      (prev) => {
        Object.entries(updates).forEach(([key, value]) => {
          if (value === null || value === '') {
            prev.delete(key);
          } else {
            prev.set(key, `${value}`);
          }
        });

        return prev;
      },
      options ?? { replace: false }
    );
  };

  return { searchParams, setUrlState };
};
