import { financialTone, transactionTone } from "../../../utils/financialTone.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { getTransactionsReport } from "../../../api/transactions.js";
import { isAbortError } from "../../../api/client.js";
import { useAccount } from "../../../context/AccountContext.jsx";
import useReportRefreshFailure from "../../../hooks/useRefreshFailure.js";
import { currentResult, failedRefresh, refreshKeyOf, resultFailed } from "../../../utils/refreshKey.js";
import BankLogo from "../../../components/ui/BankLogo/BankLogo.jsx";
import CardTransactionRow from "./CardTransactionRow.jsx";
import RangePicker from "../../../components/ui/RangePicker/RangePicker.jsx";
import Skeleton from "../../../components/ui/Skeleton/Skeleton.jsx";
import { ChevronDownIcon } from "../../../components/ui/icons/FeatureIcons.jsx";
import { formatCurrency, formatDate } from "../../../utils/financeMath.js";
import { formatMonthLong } from "../../../utils/monthLabel.js";
import usePhoneLayout from "../../../hooks/usePhoneLayout.js";
import ValueBlock from "../../../components/mobile/ValueBlock/ValueBlock.jsx";
import StateBlock from "../../../components/mobile/StateBlock/StateBlock.jsx";
import { ListRowSkeleton } from "../../../components/mobile/ListRow/ListRow.jsx";
import { CardTransactionRowMobile, DayGroup, MonthStepper } from "./CartoesMobileParts.jsx";
import { ListPager } from "../../../components/mobile/ListControls/ListControls.jsx";
import { getMonthsWindow } from "../../../utils/monthlyTrend.js";

const PAGE_SIZE = 25;

// Agrupa por dia (a lista já vem ordenada por data, da mais recente pra mais antiga), pra o extrato
// ler como o do app do banco: um cabeçalho por data e as compras daquele dia embaixo.
function groupByDay(items) {
  const days = [];
  for (const item of items) {
    const key = String(item.dueDate).slice(0, 10);
    const last = days[days.length - 1];
    if (last && last.key === key) last.items.push(item);
    else days.push({ key, items: [item] });
  }
  return days;
}

function formatDayTitle(value) {
  const date = new Date(value);
  const weekday = date.toLocaleDateString("pt-BR", { weekday: "short", timeZone: "UTC" }).replace(".", "");
  return `${weekday} · ${formatDate(value)}`;
}

function StatementPager({ page, totalPages, totalCount, loading, onPage }) {
  const first = (page - 1) * PAGE_SIZE + 1;
  const last = Math.min(page * PAGE_SIZE, totalCount);
  const noun = totalCount === 1 ? "lançamento" : "lançamentos";

  return (
    <nav className="cartoes__pager" aria-label="Páginas do extrato">
      <span className="cartoes__pager-count">
        {totalPages > 1 ? `${first}–${last} de ${totalCount} ${noun}` : `${totalCount} ${noun}`}
      </span>
      {totalPages > 1 && (
        <div className="cartoes__pager-controls">
          <button
            type="button"
            className="cartoes__pager-button cartoes__pager-button--prev"
            onClick={() => onPage(page - 1)}
            disabled={loading || page <= 1}
            aria-label="Página anterior"
          >
            <ChevronDownIcon />
          </button>
          <span className="cartoes__pager-status" aria-live="polite">
            Página {page} de {totalPages}
          </span>
          <button
            type="button"
            className="cartoes__pager-button cartoes__pager-button--next"
            onClick={() => onPage(page + 1)}
            disabled={loading || page >= totalPages}
            aria-label="Próxima página"
          >
            <ChevronDownIcon />
          </button>
        </div>
      )}
    </nav>
  );
}

export default function CardStatement({ card, getBrand, hidden = false }) {
  const location = useLocation();
  const navigate = useNavigate();
  const phone = usePhoneLayout();
  const { dataRefreshKey } = useAccount();
  const saved = location.state?.cardStatement;
  const [monthOffset, setMonthOffset] = useState(() => saved?.cardId === card.id ? saved.monthOffset : 0);
  const [page, setPage] = useState(() => saved?.cardId === card.id ? saved.page : 1);
  const [result, setResult] = useState(null);
  // Contagem e totais são do mês inteiro, não da página: guardados por filtro para que trocar de
  // página não esconda o rodapé nem a barra de totais enquanto a página nova carrega.
  const [filterSummary, setFilterSummary] = useState(null);
  const sectionRef = useRef(null);
  const headingRef = useRef(null);

  const month = useMemo(() => getMonthsWindow(1, monthOffset)[0], [monthOffset]);
  const year = month.getUTCFullYear();
  const monthNumber = month.getUTCMonth() + 1;
  const filterKey = `${card.id}|${year}-${monthNumber}`;
  const requestKey = refreshKeyOf(`${filterKey}|${page}`, dataRefreshKey);
  const shown = currentResult(result, requestKey);
  const loading = !shown;
  useReportRefreshFailure(resultFailed(shown));

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    getTransactionsReport(
      { bankAccountId: card.id, year, month: monthNumber, sortBy: "dueDate", sortDir: "desc", page, summary: "totals", pageSize: PAGE_SIZE },
      { signal },
    )
      .then((report) => {
        if (signal.aborted) return;
        const pages = Math.max(1, Math.ceil(report.totalCount / PAGE_SIZE));
        // Uma sincronização entre duas páginas pode encurtar o mês: volta para a última que existe.
        if (page > pages) {
          setPage(pages);
          return;
        }
        setResult({ key: requestKey, report, error: "" });
        setFilterSummary({
          key: filterKey,
          totalCount: report.totalCount,
          totalIncome: report.totalIncome,
          totalExpense: report.totalExpense,
        });
      })
      .catch((err) => {
        if (signal.aborted || isAbortError(err)) return;
        setResult((prev) => failedRefresh(prev, { key: requestKey, report: null, error: err.message || "Não foi possível carregar o extrato." }));
      });

    return () => controller.abort();
  }, [card.id, year, monthNumber, page, requestKey, filterKey]);

  const report = shown?.report ?? null;
  const error = shown?.error ?? "";
  const days = useMemo(() => groupByDay(report?.items ?? []), [report]);
  const summary = filterSummary?.key === filterKey ? filterSummary : null;
  const totalPages = summary ? Math.max(1, Math.ceil(summary.totalCount / PAGE_SIZE)) : 1;

  function goToPage(next) {
    setPage(next);
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    sectionRef.current?.scrollIntoView({ block: "start", behavior: reduceMotion ? "auto" : "smooth" });
    headingRef.current?.focus({ preventScroll: true });
  }

  // Como em Relatórios, o histórico guarda o recorte antes de abrir os detalhes.
  function rememberView() {
    navigate(location.pathname + location.search, {
      replace: true,
      state: { ...location.state, cardId: card.id, cardStatement: { cardId: card.id, monthOffset, page } },
    });
  }

  const brand = getBrand(card);
  const previousMonth = () => {
    setMonthOffset((prev) => prev + 1);
    setPage(1);
  };
  const nextMonth = () => {
    setMonthOffset((prev) => Math.max(0, prev - 1));
    setPage(1);
  };

  if (phone) {
    return (
      <section hidden={hidden} ref={sectionRef} className="cartoes-m__statement" aria-labelledby="cartoes-extrato">
        <header className="cartoes-m__statement-head">
          <h2 id="cartoes-extrato" ref={headingRef} tabIndex={-1} className="cartoes-m__heading">
            Extrato do cartão
          </h2>
          <MonthStepper label={formatMonthLong(month)} onPrev={previousMonth} onNext={nextMonth} nextDisabled={monthOffset === 0} />
        </header>

        {error ? (
          <StateBlock tone="error" role="alert" title={error} />
        ) : (
          <>
            <div className="cartoes-m__pair">
              <div className="cartoes-m__tile">
                <ValueBlock size="value" label="Compras no mês" value={summary?.totalExpense} loading={!summary} tone={transactionTone("Expense", summary?.totalExpense)} />
              </div>
              <div className="cartoes-m__tile">
                <ValueBlock size="value" label="Pagamentos e estornos" value={summary?.totalIncome} loading={!summary} tone={financialTone(summary?.totalIncome)} />
              </div>
            </div>

            <div className="cartoes-m__panel" aria-busy={loading}>
              {loading ? (
                <ListRowSkeleton count={6} dense />
              ) : days.length === 0 ? (
                <StateBlock title={`Nenhum lançamento deste cartão em ${formatMonthLong(month)}.`} />
              ) : (
                days.map((day) => (
                  <DayGroup key={day.key} dayKey={day.key}>
                    {day.items.map((t) => (
                      <CardTransactionRowMobile key={t.id} transaction={t} onOpen={rememberView} />
                    ))}
                  </DayGroup>
                ))
              )}

              {summary && summary.totalCount > 0 && (
                <ListPager
                  label="Páginas do extrato"
                  page={page}
                  totalPages={totalPages}
                  totalCount={summary.totalCount}
                  countLabel={summary.totalCount === 1 ? "lançamento" : "lançamentos"}
                  disabled={loading}
                  onChange={goToPage}
                />
              )}
            </div>
          </>
        )}
      </section>
    );
  }

  return (
    <section hidden={hidden} ref={sectionRef} className="cartoes__section cartoes__section--statement" aria-labelledby="cartoes-extrato">
      <header className="cartoes__section-head">
        <div className="cartoes__statement-heading">
          <h2 id="cartoes-extrato" ref={headingRef} tabIndex={-1} className="cartoes__section-title">
            Extrato do cartão
          </h2>
          <p className="cartoes__statement-current">
            <BankLogo name={brand.name} logoUrl={brand.logoUrl} color={brand.color} size={24} />
            <span>
              <strong>{brand.name}</strong> · {card.name}
            </span>
          </p>
        </div>
        <RangePicker label={formatMonthLong(month)} onPrev={previousMonth} onNext={nextMonth} nextDisabled={monthOffset === 0} />
      </header>

      {error ? (
        <p className="cartoes__error" role="alert">{error}</p>
      ) : (
        <>
          <dl className="cartoes__statement-totals">
            <div>
              <dt>Compras no mês</dt>
              <dd className={`cartoes__statement-total--${transactionTone("Expense", summary?.totalExpense)}`}>
                {summary ? formatCurrency(summary.totalExpense) : <Skeleton width="6rem" height="1.2rem" />}
              </dd>
            </div>
            <div>
              <dt>Pagamentos e estornos</dt>
              <dd className={`cartoes__statement-total--${financialTone(summary?.totalIncome)}`}>
                {summary ? formatCurrency(summary.totalIncome) : <Skeleton width="6rem" height="1.2rem" />}
              </dd>
            </div>
            <div>
              <dt>Lançamentos</dt>
              <dd>{summary ? summary.totalCount : <Skeleton width="3rem" height="1.2rem" />}</dd>
            </div>
          </dl>

          {loading ? (
            <Skeleton width="100%" height="8rem" />
          ) : days.length === 0 ? (
            <p className="cartoes__hint">Nenhum lançamento deste cartão em {formatMonthLong(month)}.</p>
          ) : (
            <div className="cartoes__statement-days">
              {days.map((day) => (
                <section key={day.key} className="cartoes__statement-day" aria-label={formatDate(day.key)}>
                  <h3 className="cartoes__statement-day-title">{formatDayTitle(day.key)}</h3>
                  <ul className="cartoes__rows">
                    {day.items.map((t) => (
                      <CardTransactionRow key={t.id} transaction={t} onOpen={rememberView} />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}

          {summary && summary.totalCount > 0 && (
            <StatementPager
              page={page}
              totalPages={totalPages}
              totalCount={summary.totalCount}
              loading={loading}
              onPage={goToPage}
            />
          )}
        </>
      )}
    </section>
  );
}
