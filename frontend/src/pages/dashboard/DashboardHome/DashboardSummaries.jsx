import { useEffect, useState } from "react";
import { Link } from "react-router";
import { getUpcomingRecurring } from "../../../api/recurringExpenses.js";
import { getInvestmentDashboard } from "../../../api/investments.js";
import { getRecentTransactions } from "../../../api/transactions.js";
import { useAccount } from "../../../context/AccountContext.jsx";
import DashboardPanel from "../../../components/dashboard/DashboardPanel/DashboardPanel.jsx";
import Skeleton from "../../../components/ui/Skeleton/Skeleton.jsx";
import SkeletonRows from "../../../components/ui/Skeleton/SkeletonRows.jsx";
import useBankSync from "../../../hooks/useBankSync.js";
import { currentResult, failedRefresh, refreshKeyOf, resultFailed } from "../../../utils/refreshKey.js";
import useReportRefreshFailure from "../../../hooks/useRefreshFailure.js";
import MerchantLogo from "../../../components/ui/MerchantLogo/MerchantLogo.jsx";
import RecurringLogo from "../empresa/RecurringLogo.jsx";
import { activityLabel } from "../empresa/recurringExpenseLabels.js";
import { formatCurrency, formatDate } from "../../../utils/financeMath.js";
import { transactionTone } from "../../../utils/financialTone.js";
import InvestmentSummary from "./InvestmentSummary.jsx";
import "../empresa/RecurringExpenses.css";
import "./DashboardSummaries.css";

export const loadRecent = (bankAccountId, options) => getRecentTransactions({ bankAccountId, limit: 5 }, options);
export { getUpcomingRecurring as loadRecurring, getInvestmentDashboard as loadInvestments };

export function useSummaryResult(load, scope, refresh, pending = false) {
  const [result, setResult] = useState(null);
  const key = refreshKeyOf(JSON.stringify(scope ?? null), refresh);
  useEffect(() => {
    if (pending) return undefined;
    const controller = new AbortController();
    const { signal } = controller;
    load(scope, { signal }).then((data) => {
      if (!signal.aborted) setResult({ key, data });
    }).catch((error) => {
      if (!signal.aborted) setResult((prev) => failedRefresh(prev, { key, error: error.message || "Não foi possível carregar o resumo." }));
    });
    return () => controller.abort();
  }, [key, scope, load, pending]);
  useReportRefreshFailure(!pending && resultFailed(currentResult(result, key)));
  if (pending || !currentResult(result, key)) return { status: "loading" };
  if (result.error) return { status: "error", error: result.error };
  return { status: "ready", data: result.data };
}

function Summary({ title, link, action, load, scope, refresh, className, pending, rows = true, children }) {
  const summary = useSummaryResult(load, scope, refresh, pending);
  const content = summary.status === "loading" ? (rows ? <SkeletonRows count={3} /> : <Skeleton width="100%" height="7rem" />)
    : summary.status === "error" ? <p className="dashboard-home__error" role="alert">{summary.error}</p> : children(summary.data);
  const actionLink = link && <Link className="dh-mini__link" to={link}>{action}</Link>;
  return <DashboardPanel className={className} title={title} action={actionLink}>{content}</DashboardPanel>;
}

export default function DashboardSummaries({ personal, pending = false }) {
  const { scopeQuery, effectiveConnectionId, dataRefreshKey } = useAccount();
  const { awaiting } = useBankSync();
  return (
    <>
      <div className={personal ? "dashboard-home__grid" : undefined}>
        <Summary title="Despesas recorrentes" link="/dashboard/despesas-recorrentes" action="Ver todas" pending={pending}
          load={getUpcomingRecurring} scope={scopeQuery.bankAccountId} refresh={dataRefreshKey}>
          {(items) => !items.length ? <p className="dashboard-home__hint">Nenhuma próxima cobrança estimada.</p> :
            <ul className="dh-mini__list">{items.map((item) => <li key={item.id} className="dh-mini__row">
              <RecurringLogo name={item.name} />
              <div><strong>{item.name}</strong><small>Estimada para {formatDate(item.nextEstimatedDate)} · {activityLabel(item.activity)}</small></div>
              <div className="dh-mini__amount">{formatCurrency(item.lastAmount)}<small>Última cobrança</small></div>
            </li>)}</ul>}
        </Summary>
        {personal && <Summary title="Investimentos" link="/dashboard/investimentos" action="Ver investimentos"
          pending={pending && !awaiting} rows={false} load={getInvestmentDashboard} scope={effectiveConnectionId} refresh={dataRefreshKey}>
          {(data) => <InvestmentSummary data={data} />}
        </Summary>}
      </div>
      <Summary className="dashboard-home__recent" title="Relatórios" pending={pending}
        load={loadRecent} scope={scopeQuery.bankAccountId} refresh={dataRefreshKey}>
        {(items) => !items.length ? <p className="dashboard-home__hint">Nenhum lançamento nesta seleção.</p> :
          <ul className="dh-mini__list">{items.map((t) => <li key={t.id}>
            <Link className="dh-mini__row" to={`/dashboard/relatorios/${t.id}`} state={{ fromDashboard: true }}>
              <MerchantLogo name={t.name} isTransfer={t.isTransfer} />
              <div><strong>{t.name.replaceAll("|", " · ")}</strong><small>{formatDate(t.dueDate)} · {t.categoryName || "Sem categoria"}</small></div>
              <span className={`dh-mini__amount card-overview__amount--${transactionTone(t.type, t.amount, t.isTransfer)}`}>{t.type === "Income" ? "+" : "−"} {formatCurrency(t.amount)}</span>
            </Link>
          </li>)}</ul>}
      </Summary>
    </>
  );
}
