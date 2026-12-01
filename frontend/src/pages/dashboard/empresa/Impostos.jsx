import usePhoneLayout from "../../../hooks/usePhoneLayout.js";
import { ViewSelector } from "../../../components/ui/MobileViews/MobileViews.jsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { getTaxes } from "../../../api/taxes.js";
import { isAbortError } from "../../../api/client.js";
import { useAccount } from "../../../context/AccountContext.jsx";
import NoBankAccount from "../../../components/dashboard/NoBankAccount/NoBankAccount.jsx";
import SectionHeading from "../../../components/ui/SectionHeading/SectionHeading.jsx";
import BankSyncStatus from "../../../components/dashboard/BankSyncStatus/BankSyncStatus.jsx";
import useBankSync from "../../../hooks/useBankSync.js";
import { currentResult, failedRefresh, refreshKeyOf, resultFailed } from "../../../utils/refreshKey.js";
import useReportRefreshFailure from "../../../hooks/useRefreshFailure.js";
import MonthNavigator from "../../../components/ui/MonthNavigator/MonthNavigator.jsx";
import PeriodPicker from "../../../components/mobile/PeriodPicker/PeriodPicker.jsx";
import PageHeader from "../../../components/mobile/PageHeader/PageHeader.jsx";
import BankSwitcher from "../../../components/mobile/BankSwitcher/BankSwitcher.jsx";
import useMonthPeriod from "../../../hooks/useMonthPeriod.js";
import Skeleton from "../../../components/ui/Skeleton/Skeleton.jsx";
import { transactionTone } from "../../../utils/financialTone.js";
import { formatCurrency, formatDate, roundMoney } from "../../../utils/financeMath.js";
import { formatMonthLong } from "../../../utils/monthLabel.js";
import usePageTitle from "../../../hooks/usePageTitle.js";
import { BANK_PENDING_TEXT } from "./payeePayment.js";
import SummaryMetric from "../ReceitasDespesas/SummaryMetric.jsx";
import { currentMonthStart, monthParam, parseMonthParam } from "../ReceitasDespesas/cashFormat.js";
import "../ReceitasDespesas/ReceitasDespesas.css";
import "./Impostos.css";

const AUTHORITIES = {
  RFB: { name: "Receita Federal", kind: "Tributo federal" },
  INSS: { name: "INSS", kind: "Contribuição previdenciária" },
};

const MONTH_NAME = new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" });

function monthName(year, month) {
  const label = MONTH_NAME.format(new Date(Date.UTC(year, month - 1, 1)));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function describe(payment) {
  const authority = AUTHORITIES[payment.authority];
  const account = [payment.institutionName, payment.accountName, payment.accountNumber].filter(Boolean).join(" · ");
  if (authority) return { title: authority.name, detail: [authority.kind, "Destinatário informado pelo banco", account].filter(Boolean).join(" · ") };
  return { title: "Tributo sem órgão identificado", detail: ["Convênio de arrecadação", account].filter(Boolean).join(" · ") };
}

function PaymentList({ payments, bankPending }) {
  if (payments.length === 0) {
    return <p className="receitas-despesas__hint">{bankPending ? BANK_PENDING_TEXT : "Nenhum pagamento identificado neste mês"}</p>;
  }
  return (
    <ul className="rd-tx taxes__list">
      {payments.map((p) => {
        const { title, detail } = describe(p);
        return (
          <li key={p.id}>
            <Link to={`/dashboard/relatorios/${p.id}`} state={{ fromReport: true }} className="rd-tx__item taxes__row">
              <span className="rd-tx__desc">
                <span className="rd-tx__name">{title}</span>
                <span className="rd-tx__secondary">{detail}</span>
              </span>
              <span className="rd-tx__date">{formatDate(p.date)}</span>
              <span className={`rd-tx__amount rd-tx__amount--${transactionTone("Expense", p.amount)}`}>
                {`−${formatCurrency(Math.abs(p.amount))}`}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function YearMonths({ year, months, selected, lastMonth, bankPending, onSelect }) {
  const visible = months.filter((m) => Date.UTC(year, m.month - 1, 1) <= lastMonth.getTime());
  return (
    <ol className="taxes__months">
      {visible.map((m) => {
        const current = m.month === selected;
        return (
          <li key={m.month}>
            <button
              type="button"
              className="taxes__month"
              aria-current={current ? "true" : undefined}
              onClick={() => onSelect(new Date(Date.UTC(year, m.month - 1, 1)))}
            >
              <span className="taxes__month-name">{monthName(year, m.month)}</span>
              {m.count > 0 && (
                <span className="taxes__month-count">{`${m.count} ${m.count === 1 ? "pagamento" : "pagamentos"}`}</span>
              )}
              <span className="taxes__month-total">{m.count > 0 ? formatCurrency(m.total) : bankPending ? "—" : formatCurrency(0)}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export default function Impostos() {
  usePageTitle("Impostos");
  const [params, setParams] = useSearchParams();
  const lastMonth = currentMonthStart();
  const month = useMemo(() => {
    const parsed = parseMonthParam(params.get("mes"));
    return parsed && parsed <= lastMonth ? parsed : lastMonth;
  }, [params, lastMonth]);
  const { scopeKey, scopeQuery, dataRefreshKey, accountsStatus } = useAccount();
  const { awaiting, syncing: bankSyncing, pending: bankPending } = useBankSync();
  const phone = usePhoneLayout();
  const [view, setView] = useState("Pagamentos");
  const period = useMonthPeriod(monthParam(month), view === "Meses do ano" ? "ano" : "mes");
  const paymentSection = useRef(null);
  const focusPayments = useRef(false);
  useEffect(() => {
    if (view === "Pagamentos" && focusPayments.current) {
      focusPayments.current = false;
      paymentSection.current?.focus();
    }
  }, [view]);
  const [result, setResult] = useState(null);

  const year = month.getUTCFullYear();
  const monthNumber = month.getUTCMonth() + 1;
  const key = refreshKeyOf(`${scopeKey}|${monthParam(month)}`, dataRefreshKey);

  useEffect(() => {
    if (accountsStatus !== "ready" || !scopeKey) return;
    const controller = new AbortController();
    getTaxes({ ...scopeQuery, year, month: monthNumber }, { signal: controller.signal })
      .then((data) => setResult({ key, data, error: "" }))
      .catch((err) => {
        if (controller.signal.aborted || isAbortError(err)) return;
        setResult((prev) => failedRefresh(prev, { key, data: null, error: err.message || "Não foi possível carregar os impostos." }));
      });
    return () => controller.abort();
  }, [key, year, monthNumber, scopeKey, scopeQuery, accountsStatus]);

  useReportRefreshFailure(resultFailed(currentResult(result, key)));

  if (accountsStatus === "error") return <p className="receitas-despesas__error">Não foi possível carregar as contas.</p>;
  if (accountsStatus === "ready" && !scopeKey && !awaiting) return <NoBankAccount title="Impostos" subject="taxes" />;

  const goTo = (date) => setParams(monthParam(date) === monthParam(lastMonth) ? {} : { mes: monthParam(date) });
  const changePeriod = (periodKey, mode) => {
    goTo(parseMonthParam(periodKey));
    setView(mode === "ano" ? "Meses do ano" : "Pagamentos");
  };

  const ready = currentResult(result, key);
  const data = ready?.data;
  const label = formatMonthLong(month);
  const yearCount = data?.months?.reduce((sum, m) => sum + m.count, 0) ?? 0;
  const yearTotal = roundMoney(data?.months?.reduce((sum, m) => sum + m.total, 0) ?? 0);
  const identified = (count, total) =>
    !data || (count === 0 && bankSyncing) ? <Skeleton width="7rem" height="1.5rem" />
      : count > 0 ? formatCurrency(total)
      : bankPending ? BANK_PENDING_TEXT
      : formatCurrency(0);

  return (
    <div className="receitas-despesas taxes">
      {phone ? (
        <div className="receitas-despesas__header">
          <PageHeader title="Impostos" status={<BankSyncStatus />} actions={<BankSwitcher />}>
            <PeriodPicker period={period} onChange={changePeriod} />
          </PageHeader>
        </div>
      ) : (
        <header className="receitas-despesas__header">
          <SectionHeading title="Impostos" level={1} status={<BankSyncStatus />} />
          <MonthNavigator period={period} onChange={changePeriod} />
        </header>
      )}

      {ready?.error ? (
        <p className="receitas-despesas__error">{ready.error}</p>
      ) : (
        <>
          <div className="taxes__metrics">
            <SummaryMetric
              label="Impostos identificados pelo banco no mês"
              value={identified(data?.count ?? 0, data?.total)}
              tone={data?.count ? transactionTone("Expense", data.total) : "default"}
            />
            <SummaryMetric
              label="Impostos identificados pelo banco no ano"
              value={identified(yearCount, yearTotal)}
              tone={yearCount ? transactionTone("Expense", yearTotal) : "default"}
            />
          </div>

          {phone && <ViewSelector label="Consultar impostos" options={["Pagamentos", "Meses do ano"]} value={view} onChange={setView} />}
          <section
            ref={paymentSection}
            tabIndex={-1}
            hidden={phone && view !== "Pagamentos"}
            className="cash-month__section"
            aria-label={`Pagamentos em ${label.toLowerCase()}`}
          >
            {data ? <PaymentList payments={data.payments} bankPending={bankPending} /> : <Skeleton width="100%" height="10rem" />}
          </section>

          <section hidden={phone && view !== "Meses do ano"} className="cash-month__section" aria-labelledby="taxes-year">
            <div className="taxes__year-head">
              <h2 id="taxes-year" className="cash-analysis__title">
                {`Meses de ${year}`}
              </h2>
            </div>
            {data ? (
              <YearMonths year={year} months={data.months} selected={monthNumber} lastMonth={lastMonth} bankPending={bankPending} onSelect={(date) => {
                goTo(date);
                if (phone) focusPayments.current = true;
                setView("Pagamentos");
              }} />
            ) : (
              <Skeleton width="100%" height="12rem" />
            )}
          </section>
        </>
      )}
    </div>
  );
}
