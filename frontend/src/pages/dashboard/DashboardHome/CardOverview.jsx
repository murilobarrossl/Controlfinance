import { transactionTone } from "../../../utils/financialTone.js";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { getRecentTransactions } from "../../../api/transactions.js";
import { isAbortError } from "../../../api/client.js";
import Skeleton from "../../../components/ui/Skeleton/Skeleton.jsx";
import { currentResult, failedRefresh, refreshKeyOf, resultFailed } from "../../../utils/refreshKey.js";
import useReportRefreshFailure from "../../../hooks/useRefreshFailure.js";
import MerchantLogo from "../../../components/ui/MerchantLogo/MerchantLogo.jsx";
import StatusPill from "../../../components/ui/StatusPill/StatusPill.jsx";
import CreditCardVisual from "../../../components/dashboard/CreditCardVisual/CreditCardVisual.jsx";
import { formatCurrency } from "../../../utils/financeMath.js";

export const CARD_RECENT_LIMIT = 5;
export const STATUS_LABELS = { Pending: "Pendente", Paid: "Pago", Overdue: "Atrasado" };

export function formatShortDate(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return "—";
  const sameYear = date.getUTCFullYear() === new Date().getUTCFullYear();
  return date
    .toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "short",
      year: sameYear ? undefined : "numeric",
      timeZone: "UTC",
    })
    .replace(/\./g, "")
    .replace(/ de /g, " ");
}

export function useCardRecent(cardId, refreshKey) {
  const requestKey = refreshKeyOf(cardId, refreshKey);
  const [result, setResult] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    getRecentTransactions({ bankAccountId: cardId, limit: CARD_RECENT_LIMIT }, { signal })
      .then((items) => {
        if (!signal.aborted) setResult({ key: requestKey, items: items ?? [], error: "" });
      })
      .catch((err) => {
        if (signal.aborted || isAbortError(err)) return;
        setResult((prev) => failedRefresh(prev, { key: requestKey, items: [], error: err.message || "Não foi possível carregar os lançamentos." }));
      });
    return () => controller.abort();
  }, [cardId, requestKey]);
  useReportRefreshFailure(resultFailed(currentResult(result, requestKey)));

  const shown = currentResult(result, requestKey);
  if (!shown) return { status: "loading", items: [] };
  if (shown.error) return { status: "error", error: shown.error, items: [] };
  return { status: "ready", items: shown.items };
}

function RecentTransactions({ card, refreshKey }) {
  const recent = useCardRecent(card.id, refreshKey);

  if (recent.status === "loading") {
    return (
      <ul className="card-overview__rows" aria-busy="true">
        {Array.from({ length: CARD_RECENT_LIMIT }, (_, i) => (
          <li key={i} className="card-overview__row">
            <Skeleton width="3rem" />
            <Skeleton width="70%" />
            <Skeleton width="4.5rem" />
          </li>
        ))}
      </ul>
    );
  }

  if (recent.status === "error") {
    return (
      <p className="card-overview__error" role="alert">
        {recent.error}
      </p>
    );
  }

  if (recent.items.length === 0) {
    return <p className="card-overview__hint">Nenhum lançamento neste cartão.</p>;
  }

  return (
    <ul className="card-overview__rows">
      {recent.items.map((t) => {
        const isIncome = t.type === "Income";
        return (
          <li key={t.id} className="card-overview__row">
            <time className="card-overview__date" dateTime={String(t.dueDate).slice(0, 10)}>
              {formatShortDate(t.dueDate)}
            </time>
            <span className="card-overview__info">
              <MerchantLogo name={t.name} isTransfer={t.isTransfer} />
              <span className="card-overview__name" title={t.name}>
                {t.name}
              </span>
              <span className="card-overview__meta">
                {t.categoryName || "Sem categoria"}
                {t.isTransfer && " · Transferência"}
              </span>
            </span>
            <span className="card-overview__end">
              <span className={`card-overview__amount card-overview__amount--${transactionTone(t.type, t.amount, t.isTransfer)}`}>
                {isIncome ? "+ " : "− "}
                {formatCurrency(t.amount)}
              </span>
              {t.status !== "Paid" && (
                <StatusPill status={t.status} pendingTone="neutral">{STATUS_LABELS[t.status] || t.status}</StatusPill>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export default function CardOverview({ card, cardholderName, onOpenCards, refreshKey }) {
  return (
    <div className="card-overview">
      <div className="card-overview__wallet">
        <CreditCardVisual card={card} cardholderName={cardholderName} onClick={onOpenCards} />
      </div>

      <section className="card-overview__section card-overview__section--recent" aria-labelledby="card-overview-recent">
        <header className="card-overview__head">
          <h4 id="card-overview-recent" className="card-overview__title">
            Últimos lançamentos
          </h4>
        </header>
        <RecentTransactions card={card} refreshKey={refreshKey} />
        <Link to="/dashboard/cartoes" state={{ cardId: card.id, openStatement: true }} className="card-overview__link">
          Ver extrato completo
        </Link>
      </section>
    </div>
  );
}
