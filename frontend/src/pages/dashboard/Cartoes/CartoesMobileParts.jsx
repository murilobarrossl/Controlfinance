import MerchantLogo from "../../../components/ui/MerchantLogo/MerchantLogo.jsx";
import { ChevronDownIcon } from "../../../components/ui/icons/FeatureIcons.jsx";
import Money from "../../../components/mobile/Money/Money.jsx";
import ListRow, { RowList } from "../../../components/mobile/ListRow/ListRow.jsx";
import RowLogo from "../../../components/mobile/RowLogo/RowLogo.jsx";
import { dayLabel } from "../../../utils/dates.js";
import { transactionTone } from "../../../utils/financialTone.js";
import "./CartoesMobile.css";

export const STATUS_LABELS = { Pending: "Pendente", Paid: "Pago", Overdue: "Atrasado" };

export function DayGroup({ dayKey, children }) {
  const { name, date } = dayLabel(dayKey);
  return (
    <section className="cartoes-m__day" aria-label={`${name}, ${date}`}>
      <h3 className="cartoes-m__day-head">
        <span className="cartoes-m__day-name">{name}</span>
        <span className="cartoes-m__day-date">{date}</span>
      </h3>
      <RowList dense>{children}</RowList>
    </section>
  );
}

export function MerchantTile({ name, isTransfer }) {
  return (
    <RowLogo>
      <MerchantLogo name={name} isTransfer={isTransfer} />
    </RowLogo>
  );
}

export function CardTransactionRowMobile({ transaction: t, meta, onOpen, fromCardCategories = false }) {
  const amount = Math.abs(t.amount);
  const subtitle = meta ?? [t.categoryName || "Sem categoria", t.isTransfer && "Transferência"].filter(Boolean).join(" · ");
  return (
    <ListRow
      leading={<MerchantTile name={t.name} isTransfer={t.isTransfer} />}
      title={t.name}
      subtitle={subtitle}
      value={<Money value={t.type === "Income" ? amount : -amount} sign="always" tone={transactionTone(t.type, t.amount, t.isTransfer)} />}
      valueMeta={
        t.status !== "Paid" ? (
          <span className={t.status === "Overdue" ? "cartoes-m__flag--overdue" : undefined}>{STATUS_LABELS[t.status] || t.status}</span>
        ) : null
      }
      to={`/dashboard/cartoes/lancamentos/${t.id}`}
      state={{ fromCardStatement: true, fromCardCategories }}
      onClick={onOpen}
      label={`Ver detalhes de ${t.name}`}
    />
  );
}

export function MonthStepper({ label, onPrev, onNext, nextDisabled }) {
  return (
    <div className="cartoes-m__stepper" role="group" aria-label="Mês do extrato">
      <button type="button" className="cartoes-m__round cartoes-m__round--prev" onClick={onPrev} aria-label="Mês anterior">
        <ChevronDownIcon />
      </button>
      <span className="cartoes-m__stepper-label" aria-live="polite">
        {label}
      </span>
      <button type="button" className="cartoes-m__round cartoes-m__round--next" onClick={onNext} disabled={nextDisabled} aria-label="Próximo mês">
        <ChevronDownIcon />
      </button>
    </div>
  );
}
