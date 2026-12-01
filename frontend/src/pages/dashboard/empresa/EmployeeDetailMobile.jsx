import { Link } from "react-router";
import Skeleton from "../../../components/ui/Skeleton/Skeleton.jsx";
import Money from "../../../components/mobile/Money/Money.jsx";
import { SectionHeader } from "../../../components/mobile/PageHeader/PageHeader.jsx";
import { Field, PaymentMethodListSection, PaymentMonthToggle, Section, TextButton, monthLabel } from "./RecordDetailParts.jsx";
import EmployeeCosts from "./EmployeeCosts.jsx";
import { BANK_PENDING_TEXT } from "./payeePayment.js";
import { employmentTypeLabel, formatDateOnly } from "../../../utils/employees.js";
import "./RecordDetail.css";
import "./EmployeeDetailMobile.css";

const STATUS_BADGE = {
  Bank: { label: "Pago", tone: "paid" },
  ManualPaid: { label: "Marcado como pago", tone: "paid" },
  ManualUnpaid: { label: "Marcado como não pago", tone: "neutral" },
};

export function BackLink({ to = "/dashboard/folha-de-pagamento", children = "Folha de pagamento" }) {
  return (
    <Link to={to} className="emp-m__back">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M15 18l-6-6 6-6" />
      </svg>
      {children}
    </Link>
  );
}

export function EmployeeDetailMobileState({ error, back = <BackLink /> }) {
  return (
    <div className="emp-m" aria-busy={!error || undefined}>
      {back}
      {error ? (
        <p className="emp-m__error">{error}</p>
      ) : (
        <>
          <Skeleton width="14rem" height="1.75rem" />
          <Skeleton width="100%" height="9rem" />
          <Skeleton width="100%" height="10rem" />
        </>
      )}
    </div>
  );
}

function PaymentStatus({ month, bankSyncing, bankPending }) {
  const { state, loaded } = month;
  if (!loaded) {
    return (
      <div className="emp-m__month">
        <Skeleton width="9rem" height="0.9rem" />
        <Skeleton width="100%" height="1rem" />
      </div>
    );
  }
  const badge = state ? STATUS_BADGE[state.source] : null;
  const amount = state?.bankPaidAmount;
  return (
    <div className="emp-m__month">
      <div className="emp-m__month-head">
        <span className="emp-m__month-title">{state ? `Pagamento de ${monthLabel(state.referenceMonth)}` : "Pagamento do mês"}</span>
        {badge && <span className={`emp-m__badge emp-m__badge--${badge.tone}`}>{badge.label}</span>}
      </div>
      <div className="emp-m__month-row">
        <span className="emp-m__month-label">Identificado pelo banco</span>
        <span className="emp-m__month-value">
          {!state ? (
            <span className="emp-m__muted">Indisponível</span>
          ) : amount != null ? (
            <Money value={amount} sign="none" />
          ) : bankSyncing ? (
            <Skeleton width="5rem" height="1rem" />
          ) : bankPending ? (
            <span className="emp-m__muted">{BANK_PENDING_TEXT}</span>
          ) : (
            <span className="emp-m__muted">Nenhum pagamento identificado</span>
          )}
        </span>
      </div>
    </div>
  );
}

export default function EmployeeDetailMobile({
  employee,
  paymentMonth,
  bankSyncing,
  bankPending,
  onDialog,
  onTerminate,
  paymentHandlers,
  loadPixKey,
  children,
}) {
  const isActive = employee.status === "Active";
  const meta = [employee.role, !isActive && `Desligado em ${formatDateOnly(employee.terminationDate)}`].filter(Boolean).join(" · ");

  return (
    <div className="emp-m">
      <BackLink />

      <header className="emp-m__header">
        <h1 className="emp-m__name">{employee.fullName}</h1>
        {meta && <p className="emp-m__role">{meta}</p>}
      </header>

      <section className="emp-m__hero" aria-label="Salário e pagamento">
        <div className="emp-m__salary">
          <span className="emp-m__salary-label">Salário bruto mensal</span>
          <Money value={employee.grossSalary} sign="none" size="hero" />
        </div>
        <PaymentStatus month={paymentMonth} bankSyncing={bankSyncing} bankPending={bankPending} />
      </section>

      <section className="emp-m__card" aria-labelledby="emp-m-core">
        <SectionHeader id="emp-m-core" title="Dados principais" action={<TextButton onClick={() => onDialog("core")}>Editar</TextButton>} />
        <dl className="emp-m__facts">
          <Field label="CPF">{employee.cpfMasked}</Field>
          <Field label="Cargo ou função">{employee.role}</Field>
          <Field label="Admissão">{formatDateOnly(employee.admissionDate)}</Field>
        </dl>
      </section>

      <div className="emp-m__sections">
        <Section
          id="employee-classification"
          collapsible
          title="Vínculo e departamento"
          action={<TextButton onClick={() => onDialog("classification")}>Editar</TextButton>}
        >
          <dl className="emp-m__facts">
            <Field label="Tipo de vínculo" muted={!employee.employmentType}>
              {employee.employmentType ? employmentTypeLabel(employee.employmentType) : "Não informado"}
            </Field>
            <Field label="Departamento" muted={!employee.department}>
              {employee.department || "Não informado"}
            </Field>
          </dl>
        </Section>

        <PaymentMethodListSection id="employee-payment" payee={employee} loadPixKey={loadPixKey} {...paymentHandlers} />

        <EmployeeCosts employee={employee} />
      </div>

      <PaymentMonthToggle key={employee.id} month={paymentMonth} compact />

      <div className="emp-m__actions">
        {isActive ? (
          <button type="button" className="btn btn--outline btn--md" onClick={onTerminate}>
            Desligar
          </button>
        ) : (
          <>
            <button type="button" className="btn btn--outline btn--md" onClick={() => onDialog("reactivate")}>
              Reativar
            </button>
            <button type="button" className="btn btn--outline btn--md record-detail__danger" onClick={() => onDialog("remove")}>
              Excluir
            </button>
          </>
        )}
      </div>

      {children}
    </div>
  );
}
