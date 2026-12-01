import { useRef, useState } from "react";
import { Link } from "react-router";
import BankSyncStatus from "../../../components/dashboard/BankSyncStatus/BankSyncStatus.jsx";
import Skeleton from "../../../components/ui/Skeleton/Skeleton.jsx";
import { PlusIcon } from "../../../components/ui/icons/FeatureIcons.jsx";
import PageHeader from "../../../components/mobile/PageHeader/PageHeader.jsx";
import Money from "../../../components/mobile/Money/Money.jsx";
import Segmented from "../../../components/mobile/Segmented/Segmented.jsx";
import BottomSheet from "../../../components/mobile/BottomSheet/BottomSheet.jsx";
import StateBlock from "../../../components/mobile/StateBlock/StateBlock.jsx";
import SummaryCard, { SummaryGrid } from "../../../components/mobile/SummaryCard/SummaryCard.jsx";
import { ListRowSkeleton } from "../../../components/mobile/ListRow/ListRow.jsx";
import { FilterButton, FilterChips, ListPager, OptionList, SearchField } from "../../../components/mobile/ListControls/ListControls.jsx";
import usePageTitle from "../../../hooks/usePageTitle.js";
import { EMPLOYEE_STATUS } from "../../../utils/employees.js";
import { PaymentStatusMark, paidAmountView } from "./RegistryParts.jsx";
import "./FolhaPagamentoMobile.css";

const DEFAULT_STATUS = "Active";
const STATUS_CHIP = { Terminated: "Desligados", "": "Ativos e desligados" };

function PaidLine({ employee, pending }) {
  const view = paidAmountView({ status: employee.paymentStatus, amount: employee.bankPaidAmount, pending });
  if (view.kind === "none") return null;
  if (view.kind === "syncing") return <Skeleton width="4.5rem" height="0.8rem" />;
  if (view.kind === "bank" || view.kind === "unmarked") {
    return (
      <span className={`folha-m__paid folha-m__paid--${view.kind}`} title={view.title}>
        <span className="folha-m__paid-label">Pago no mês</span>
        <Money value={view.amount} sign="none" />
      </span>
    );
  }
  return <span className="folha-m__paid folha-m__paid--note">{view.text}</span>;
}

function Row({ employee, pending }) {
  const to = `/dashboard/folha-de-pagamento/${employee.id}`;
  const statusInfo = EMPLOYEE_STATUS[employee.status] ?? EMPLOYEE_STATUS.Active;
  const meta = [employee.role, statusInfo.label].filter(Boolean).join(" · ");
  return (
    <li className={`folha-m__item${employee.status === "Terminated" ? " folha-m__item--terminated" : ""}`}>
      <Link to={to} className="folha-m__row-link" aria-label={employee.fullName} />
      <span className="folha-m__text">
        <span className="folha-m__name">
          <span className="folha-m__name-text">{employee.fullName}</span>
          <PaymentStatusMark status={employee.paymentStatus} />
        </span>
        <span className="folha-m__meta">{meta}</span>
      </span>
      <span className="folha-m__end">
        <span className="folha-m__salary">
          <span className="visually-hidden">Salário bruto </span>
          <Money value={employee.grossSalary} sign="none" />
        </span>
        <PaidLine employee={employee} pending={pending} />
      </span>
    </li>
  );
}

function FiltersSheet({ open, onClose, status, statusOptions, onStatusChange, payment, paymentOptions, onPaymentChange, department, departments, onDepartmentChange, onClear, filtered }) {
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Filtros"
      footer={
        <>
          <button type="button" className="btn btn--secondary btn--md" disabled={!filtered} onClick={onClear}>
            Limpar filtros
          </button>
          <button type="button" className="btn btn--primary btn--md" onClick={onClose}>
            Ver funcionários
          </button>
        </>
      }
    >
      <div className="folha-m__sheet-group">
        <h3 className="folha-m__sheet-label">Situação</h3>
        <Segmented label="Filtrar por situação" options={statusOptions} value={status} onChange={onStatusChange} />
      </div>
      <div className="folha-m__sheet-group">
        <h3 className="folha-m__sheet-label" id="folha-m-payment-label">Pagamento neste mês</h3>
        <OptionList labelledBy="folha-m-payment-label" options={paymentOptions} value={payment} onChange={onPaymentChange} />
      </div>
      {departments.length > 0 && (
        <div className="folha-m__sheet-group">
          <h3 className="folha-m__sheet-label" id="folha-m-department-label">Departamento</h3>
          <OptionList
            labelledBy="folha-m-department-label"
            options={[{ value: "", label: "Todos os departamentos" }, ...departments.map((d) => ({ value: d, label: d }))]}
            value={department}
            onChange={onDepartmentChange}
          />
        </div>
      )}
    </BottomSheet>
  );
}

export default function FolhaPagamentoMobile({
  title,
  onRegister,
  summary,
  summaryError,
  searchInput,
  onSearchInput,
  status,
  statusOptions,
  onStatusChange,
  payment,
  paymentOptions,
  onPaymentChange,
  department,
  departments,
  onDepartmentChange,
  hasRecords,
  noEmployeesAtAll,
  listError,
  shown,
  loaded,
  refreshing,
  items,
  totalCount,
  totalPages,
  page,
  onPage,
  bankPending,
}) {
  usePageTitle(title);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const listRef = useRef(null);
  const paymentLabel = paymentOptions.find((o) => payment && o.value === payment)?.label;

  const chips = [
    status !== DEFAULT_STATUS && { key: "status", label: STATUS_CHIP[status], clear: () => onStatusChange(DEFAULT_STATUS) },
    paymentLabel && { key: "payment", label: paymentLabel, clear: () => onPaymentChange("") },
    department && { key: "department", label: department, clear: () => onDepartmentChange("") },
  ].filter(Boolean);

  function clearFilters() {
    onStatusChange(DEFAULT_STATUS);
    onPaymentChange("");
    onDepartmentChange("");
  }

  function goToPage(next) {
    onPage(next);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    listRef.current?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  }

  return (
    <div className="folha-m">
      <PageHeader
        title={title}
        status={<BankSyncStatus />}
      >
        <button type="button" className="folha-m__add" onClick={onRegister}>
          <PlusIcon />
          Cadastrar funcionário
        </button>
      </PageHeader>

      {summaryError ? (
        <p className="folha-m__error" role="alert">{summaryError}</p>
      ) : (
        <SummaryGrid aria-busy={!summary}>
          <SummaryCard label="Funcionários ativos">
            {summary ? <span className="m-summary-card__count">{summary.activeCount}</span> : <Skeleton width="2.5rem" height="1.25rem" />}
          </SummaryCard>
          <SummaryCard label="Soma dos salários brutos (ativos)">
            <Money value={summary?.activeGrossSalaryTotal} sign="none" loading={!summary} />
          </SummaryCard>
        </SummaryGrid>
      )}

      <section className="m-panel" ref={listRef} aria-labelledby="folha-m-list-title">
        <h2 id="folha-m-list-title" className="m-panel__title">Funcionários</h2>

        {hasRecords && (
          <>
            <div className="folha-m__tools">
              <SearchField value={searchInput} onChange={onSearchInput} label="Buscar funcionário pelo nome" placeholder="Buscar por nome" />
              <FilterButton label="Filtros" activeCount={chips.length} onClick={() => setFiltersOpen(true)} />
            </div>
            <FilterChips chips={chips} />
          </>
        )}

        <div className={`folha-m__rows-wrap${refreshing ? " folha-m__rows-wrap--refreshing" : ""}`} aria-busy={!loaded}>
          {listError ? (
            <StateBlock tone="error" role="alert" title={listError} />
          ) : !shown ? (
            <ListRowSkeleton count={4} leading={false} />
          ) : items.length === 0 ? (
            <StateBlock title={noEmployeesAtAll ? "Nenhum funcionário cadastrado." : "Nenhum funcionário encontrado com esses filtros."} />
          ) : (
            <ul className="folha-m__rows">
              {items.map((employee) => (
                <Row key={employee.id} employee={employee} pending={bankPending} />
              ))}
            </ul>
          )}
        </div>

        {!listError && shown && totalCount > 0 && (
          <ListPager
            label="Páginas de funcionários"
            page={page}
            totalPages={totalPages}
            totalCount={totalCount}
            countLabel={totalCount === 1 ? "funcionário" : "funcionários"}
            loading={!loaded}
            onChange={goToPage}
          />
        )}
      </section>

      <FiltersSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        status={status}
        statusOptions={statusOptions}
        onStatusChange={onStatusChange}
        payment={payment}
        paymentOptions={paymentOptions}
        onPaymentChange={onPaymentChange}
        department={department}
        departments={departments}
        onDepartmentChange={onDepartmentChange}
        onClear={clearFilters}
        filtered={chips.length > 0}
      />
    </div>
  );
}
