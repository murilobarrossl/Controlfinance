import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { getRecurringExpenses } from "../../../api/recurringExpenses.js";
import BankSyncStatus from "../../../components/dashboard/BankSyncStatus/BankSyncStatus.jsx";
import useBankSync from "../../../hooks/useBankSync.js";
import { currentResult, failedRefresh, refreshKeyOf, resultFailed } from "../../../utils/refreshKey.js";
import useReportRefreshFailure from "../../../hooks/useRefreshFailure.js";
import { isAbortError } from "../../../api/client.js";
import { useAccount } from "../../../context/AccountContext.jsx";
import NoBankAccount from "../../../components/dashboard/NoBankAccount/NoBankAccount.jsx";
import RangePicker from "../../../components/ui/RangePicker/RangePicker.jsx";
import Skeleton from "../../../components/ui/Skeleton/Skeleton.jsx";
import Pager from "../../../components/ui/Pager/Pager.jsx";
import RecurringLogo from "./RecurringLogo.jsx";
import PeriodPicker from "../../../components/mobile/PeriodPicker/PeriodPicker.jsx";
import PageHeader from "../../../components/mobile/PageHeader/PageHeader.jsx";
import BankSwitcher from "../../../components/mobile/BankSwitcher/BankSwitcher.jsx";
import Money from "../../../components/mobile/Money/Money.jsx";
import StateBlock from "../../../components/mobile/StateBlock/StateBlock.jsx";
import ListRow, { ListRowSkeleton, RowList } from "../../../components/mobile/ListRow/ListRow.jsx";
import { ListPager, SearchField } from "../../../components/mobile/ListControls/ListControls.jsx";
import SummaryCard, { SummaryGrid } from "../../../components/mobile/SummaryCard/SummaryCard.jsx";
import RowLogo from "../../../components/mobile/RowLogo/RowLogo.jsx";
import MerchantLogo from "../../../components/ui/MerchantLogo/MerchantLogo.jsx";
import usePhoneLayout from "../../../hooks/usePhoneLayout.js";
import useMonthPeriod from "../../../hooks/useMonthPeriod.js";
import BusinessModule from "./BusinessModule.jsx";
import { SummaryItem } from "./RegistryParts.jsx";
import { openRow } from "./registryRow.js";
import { formatCurrency } from "../../../utils/financeMath.js";
import { formatDateOnly } from "../../../utils/employees.js";
import { formatMonthLong } from "../../../utils/monthLabel.js";
import { currentMonthStart, monthParam, parseMonthParam } from "../ReceitasDespesas/cashFormat.js";
import { accountLabel, activityLabel, frequencyLabel } from "./recurringExpenseLabels.js";
import { isCreditCardAccount } from "../../../utils/accountKind.js";
import { useDebounced } from "./useRegistryData.js";
import usePageTitle from "../../../hooks/usePageTitle.js";
import "./RegistryList.css";
import "./RecurringExpenses.css";

const PAGE_SIZE = 25;

function MobileRow({ item, to, singleAccount }) {
  const meta = [frequencyLabel(item.periodMonths), activityLabel(item.activity), !singleAccount && accountLabel(item)].filter(Boolean).join(" · ");
  return (
    <ListRow
      leading={<RowLogo><MerchantLogo name={item.name} /></RowLogo>}
      title={item.name}
      subtitle={meta}
      value={<Money value={item.lastAmount} />}
      valueMeta={item.nextEstimatedDate ? `Próxima ${formatDateOnly(item.nextEstimatedDate)}` : "Sem previsão"}
      to={to}
      label={`Ver detalhes de ${item.name}`}
    />
  );
}

export default function DespesasRecorrentes() {
  usePageTitle("Despesas recorrentes");
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const lastMonth = currentMonthStart();
  const parsed = parseMonthParam(params.get("mes"));
  const month = parsed && parsed <= lastMonth && parsed.getUTCFullYear() >= 2000 ? parsed : lastMonth;
  const monthKey = monthParam(month);
  const { scopeKey: accountScopeKey, scopeQuery, dataRefreshKey, accountsStatus, connections, accounts } = useAccount();
  const { awaiting } = useBankSync();
  const scopeKey = accountScopeKey || (accounts.some(isCreditCardAccount) ? "cards" : "");
  const [result, setResult] = useState(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const syncKey = connections.map((c) => `${c.id}:${c.lastSyncedAt ?? ""}:${c.status}`).sort().join("|");
  const query = useDebounced(search.trim(), 300);
  const baseKey = `${scopeKey}|${monthKey}|${retry}`;
  const key = refreshKeyOf(`${baseKey}|${query}|${page}`, `${dataRefreshKey}|${syncKey}`);
  const phone = usePhoneLayout();
  const period = useMonthPeriod(monthKey, "mes", "2000-01");
  const listRef = useRef(null);
  const year = month.getUTCFullYear();
  const monthNumber = month.getUTCMonth() + 1;

  useEffect(() => {
    if (accountsStatus !== "ready" || !scopeKey) return;
    const controller = new AbortController();
    getRecurringExpenses({ ...scopeQuery, year, month: monthNumber, page, search: query }, { signal: controller.signal })
      .then((data) => setResult({ key, baseKey, query, data, error: "" }))
      .catch((err) => {
        if (controller.signal.aborted || isAbortError(err)) return;
        setResult((prev) => failedRefresh(prev, { key, baseKey, query, data: null, error: err.message || "Não foi possível carregar as despesas recorrentes." }));
      });
    return () => controller.abort();
  }, [key, baseKey, scopeKey, scopeQuery, accountsStatus, year, monthNumber, page, query]);

  const ready = currentResult(result, key);
  useReportRefreshFailure(resultFailed(ready));
  // Totais do mês podem continuar enquanto outra página da mesma busca carrega; as linhas nunca vêm de outra
  // página ou busca.
  const data = ready?.data ?? (result?.baseKey === baseKey && result?.query === query ? result.data : null);
  const listData = ready?.data ?? null;
  const shown = listData?.items ?? [];
  const totalCount = data?.totalCount ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / (data?.pageSize || PAGE_SIZE)));
  const currentPage = listData?.page ?? page;
  const detailPath = (item) => `/dashboard/despesas-recorrentes/${item.id}?mes=${monthKey}`;
  const shift = (delta) => {
    const target = new Date(Date.UTC(year, monthNumber - 1 + delta, 1));
    setParams(monthParam(target) === monthParam(lastMonth) ? {} : { mes: monthParam(target) });
    setPage(1);
  };
  const changePeriod = (key) => {
    setParams(key === monthParam(lastMonth) ? {} : { mes: key });
    setPage(1);
  };
  const updateSearch = (value) => {
    setSearch(value);
    setPage(1);
  };
  const goToPage = (next) => {
    setPage(next);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    listRef.current?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  };
  const singleAccount = Boolean(scopeQuery.bankAccountId);
  const emptyText = search.trim() ? "Nenhuma recorrência encontrada com essa busca." : "Nenhuma despesa recorrente encontrada.";
  const cardsNote = data?.cardsWithoutDetection > 0 && <p className="recurring-expenses__note" role="status">{data.cardsWithoutDetection === 1 ? "Recorrências indisponíveis em um cartão." : `Recorrências indisponíveis em ${data.cardsWithoutDetection} cartões.`}</p>;

  if (accountsStatus === "ready" && !scopeKey && !awaiting) return <NoBankAccount title="Despesas recorrentes" subject="recurring" />;

  return (
    <div className="recurring-expenses-page">
    <BusinessModule title="Despesas recorrentes" ready status={<BankSyncStatus />} header={phone ? (
      <PageHeader title="Despesas recorrentes" status={<BankSyncStatus />} actions={<BankSwitcher />}>
        <PeriodPicker period={period} onChange={changePeriod} monthOnly />
      </PageHeader>
    ) : undefined}>
      <div className="registry recurring-expenses">
        {!phone && (
          <div className="recurring-expenses__period">
            <RangePicker label={formatMonthLong(month)} onPrev={() => shift(-1)} onNext={() => shift(1)}
              prevDisabled={year === 2000 && monthNumber === 1} nextDisabled={month >= lastMonth} />
          </div>
        )}
        {accountsStatus === "error" ? <p className="registry__error" role="alert">Não foi possível carregar as contas.</p>
          : ready?.error ? <div role="alert"><p className="registry__error">{ready.error}</p><button type="button" className="recurring-expenses__retry" onClick={() => setRetry((v) => v + 1)}>Tentar novamente</button></div>
          : phone ? <>
            <SummaryGrid aria-busy={!data}>
              <SummaryCard label="Cobrado no mês"><Money value={data?.chargedTotal} loading={!data} /></SummaryCard>
              <SummaryCard label="Número de serviços">
                {data ? <span className="m-summary-card__count">{data.serviceCount}</span> : <Skeleton width="2.5rem" height="1rem" />}
              </SummaryCard>
            </SummaryGrid>
            {cardsNote}
            <section className="m-panel recurring-expenses__panel" ref={listRef} aria-labelledby="recurring-list-title">
              <h2 id="recurring-list-title" className="visually-hidden">Despesas recorrentes</h2>
              <SearchField value={search} onChange={updateSearch} label="Buscar serviço, estabelecimento ou instituição" placeholder="Buscar serviço ou instituição" />
              <div aria-busy={!listData}>
                {!listData ? <ListRowSkeleton count={4} dense />
                  : shown.length === 0 ? <StateBlock title={emptyText} />
                  : <RowList dense>{shown.map((item) => <MobileRow key={item.id} item={item} to={detailPath(item)} singleAccount={singleAccount} />)}</RowList>}
              </div>
              {data && totalCount > 0 && (
                <ListPager label="Páginas de despesas recorrentes" page={currentPage} totalPages={totalPages} totalCount={totalCount}
                  countLabel={totalCount === 1 ? "recorrência" : "recorrências"} disabled={!listData} onChange={goToPage} />
              )}
            </section>
          </>
          : <>
            <dl className="registry-summary summary-dividers" aria-busy={!data}>
              <SummaryItem label="Cobrado no mês" value={data ? formatCurrency(data.chargedTotal) : <Skeleton width="8rem" height="1.6rem" />} />
              <SummaryItem label="Número de serviços" value={data ? data.serviceCount : <Skeleton width="3rem" height="1.6rem" />} />
            </dl>
            {cardsNote}
            <section className="registry__list" aria-labelledby="recurring-list-title">
              <h2 id="recurring-list-title" className="visually-hidden">Despesas recorrentes</h2>
              <div className="registry__toolbar">
                <input type="search" className="registry__search" aria-label="Buscar serviço, estabelecimento ou instituição" placeholder="Buscar serviço ou instituição"
                  autoComplete="off" value={search} onChange={(e) => updateSearch(e.target.value)} />
              </div>
              <div className="registry__table-wrap">
                <table className="biz-table registry__table recurring-expenses__table" aria-busy={!listData}>
                  <thead><tr>
                    <th scope="col">Serviço ou estabelecimento</th><th scope="col" className="biz-table__numeric">Última cobrança</th><th scope="col">Frequência</th>
                    <th scope="col">Último registro</th><th scope="col">Próxima estimada</th>
                  </tr></thead>
                  <tbody>
                    {!listData ? Array.from({ length: 4 }, (_, i) => <tr key={i} className="registry__placeholder"><td colSpan={5}><Skeleton width="100%" height="1.1rem" /></td></tr>)
                      : shown.length === 0 ? <tr className="biz-table__state"><td colSpan={5}>{emptyText}</td></tr>
                      : shown.map((item) => <tr key={item.id} className="registry__row" onClick={(e) => openRow(e, navigate, detailPath(item))}>
                        <td data-label="Serviço"><div className="recurring-expenses__merchant">
                          <span className="recurring-expenses__logo" aria-hidden="true"><RecurringLogo name={item.name} /></span>
                          <div className="recurring-expenses__merchant-text"><Link className="registry__name" to={detailPath(item)}>{item.name}</Link>
                            <span className="registry__secondary">{accountLabel(item)}</span></div>
                        </div></td>
                        <td data-label="Última cobrança" className="biz-table__numeric recurring-expenses__amount">{formatCurrency(item.lastAmount)}</td>
                        <td data-label="Frequência" className="registry__muted">{frequencyLabel(item.periodMonths)}</td>
                        <td data-label="Último registro" className="registry__muted">{formatDateOnly(item.lastChargeDate)}<span className="registry__secondary">{activityLabel(item.activity)}</span></td>
                        <td data-label="Próxima estimada" className="registry__muted">{item.nextEstimatedDate ? formatDateOnly(item.nextEstimatedDate) : "Sem previsão"}</td>
                      </tr>)}
                  </tbody>
                </table>
              </div>
              {data && totalCount > 0 && <Pager label="Páginas de despesas recorrentes" page={currentPage} totalPages={totalPages} totalCount={totalCount}
                countLabel={totalCount === 1 ? "recorrência" : "recorrências"} onChange={setPage} />}
            </section>
          </>}
      </div>
    </BusinessModule>
    </div>
  );
}
