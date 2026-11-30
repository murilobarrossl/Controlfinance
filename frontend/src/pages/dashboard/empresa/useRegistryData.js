import { useEffect, useState } from "react";
import { isAbortError } from "../../../api/client.js";
import useReportRefreshFailure from "../../../hooks/useRefreshFailure.js";
import { currentResult, failedRefresh, refreshKeyOf, resultFailed } from "../../../utils/refreshKey.js";

export function useDebounced(value, delay) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

export default function useRegistryData({ loadSummary, loadList, filters, refreshKey, bankRefreshKey = null, pageSize = 25, listError, summaryError: summaryErrorText }) {
  const filterKey = JSON.stringify(filters);
  const [pageState, setPageState] = useState({ filterKey, page: 1 });
  const page = pageState.filterKey === filterKey ? pageState.page : 1;
  // Fornecedores (sem bankRefreshKey) mantém o comportamento de antes: chave exata do resumo e lista anterior
  // esmaecida durante a troca de filtro ou página.
  const strict = bankRefreshKey !== null;
  const summaryKey = strict ? refreshKeyOf("summary", refreshKey) : String(refreshKey);
  const listKey = refreshKeyOf(`${filterKey}|${page}`, `${refreshKey}|${bankRefreshKey ?? ""}`);
  const [summaryResult, setSummaryResult] = useState(null);
  const [listResult, setListResult] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    loadSummary({ signal: controller.signal })
      .then((data) => setSummaryResult({ key: summaryKey, data, error: "" }))
      .catch((err) => {
        if (controller.signal.aborted || isAbortError(err)) return;
        setSummaryResult({ key: summaryKey, data: null, error: err.message || summaryErrorText });
      });
    return () => controller.abort();
  }, [loadSummary, summaryKey, summaryErrorText]);

  useEffect(() => {
    const controller = new AbortController();
    loadList({ ...JSON.parse(filterKey), page, pageSize }, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        const lastPage = Math.max(1, Math.ceil((data?.totalCount ?? 0) / pageSize));
        if (page > lastPage) {
          setPageState({ filterKey, page: lastPage });
          return;
        }
        setListResult({ key: listKey, local: refreshKey, data, error: "" });
      })
      .catch((err) => {
        if (controller.signal.aborted || isAbortError(err)) return;
        const failure = { key: listKey, local: refreshKey, data: null, error: err.message || listError };
        setListResult((prev) => (strict && prev?.local === refreshKey ? failedRefresh(prev, failure) : failure));
      });
    return () => controller.abort();
  }, [loadList, filterKey, page, pageSize, listKey, listError, refreshKey, strict]);

  const summaryShown = strict ? currentResult(summaryResult, summaryKey) : summaryResult?.key === summaryKey ? summaryResult : null;
  const sameSelection = currentResult(listResult, listKey);
  const current = sameSelection?.key === listKey ? sameSelection : null;
  const shown = strict ? sameSelection : current ?? (listResult?.data ? listResult : null);
  const totalCount = shown?.data?.totalCount ?? null;
  useReportRefreshFailure(strict && resultFailed(sameSelection));

  return {
    summary: summaryShown?.data ?? null,
    summaryError: summaryShown?.error ?? "",
    page,
    setPage: (next) => setPageState({ filterKey, page: Math.max(1, next) }),
    loaded: Boolean(current),
    listError: (strict ? sameSelection?.error : current?.error) ?? "",
    shown: Boolean(shown?.data),
    refreshing: Boolean(shown?.data) && !current,
    items: shown?.data?.items ?? [],
    totalCount,
    totalPages: totalCount == null ? null : Math.max(1, Math.ceil(totalCount / pageSize)),
  };
}
