import { MobileDisclosure } from "../../../components/ui/MobileViews/MobileViews.jsx";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import BusinessModule from "./BusinessModule.jsx";
import EmployeeFormDialog from "./EmployeeFormDialog.jsx";
import Button from "../../../components/ui/Button/Button.jsx";
import Skeleton from "../../../components/ui/Skeleton/Skeleton.jsx";
import StatusPill from "../../../components/ui/StatusPill/StatusPill.jsx";
import Pager from "../../../components/ui/Pager/Pager.jsx";
import { getEmployees, getEmployeesSummary } from "../../../api/employees.js";
import { formatCurrency } from "../../../utils/financeMath.js";
import { EMPLOYEE_STATUS, formatDateOnly } from "../../../utils/employees.js";
import { PaidAmountCell, PaymentFilter, PaymentStatusMark, StatusFilter, SummaryItem } from "./RegistryParts.jsx";
import { openRow } from "./registryRow.js";
import useRegistryData, { useDebounced } from "./useRegistryData.js";
import { useAccount } from "../../../context/AccountContext.jsx";
import useBankSync from "../../../hooks/useBankSync.js";
import BankSyncStatus from "../../../components/dashboard/BankSyncStatus/BankSyncStatus.jsx";
import usePhoneLayout from "../../../hooks/usePhoneLayout.js";
import FolhaPagamentoMobile from "./FolhaPagamentoMobile.jsx";
import "./RegistryList.css";

const PAGE_SIZE = 25;
const STATUS_FILTERS = [
  { value: "Active", label: "Ativos" },
  { value: "Terminated", label: "Desligados" },
  { value: "", label: "Todos" },
];

const PAYMENT_FILTERS = [
  { value: "", label: "Todos os funcionários" },
  { value: "paid", label: "Pagos neste mês" },
  { value: "unpaid", label: "Não pagos neste mês" },
];

export default function FolhaPagamento() {
  const navigate = useNavigate();
  const phone = usePhoneLayout();
  const [searchInput, setSearchInput] = useState("");
  const search = useDebounced(searchInput.trim(), 350);
  const [status, setStatus] = useState("Active");
  const [department, setDepartment] = useState("");
  const [payment, setPayment] = useState("");
  const { dataRefreshKey } = useAccount();
  const { syncing, pending } = useBankSync();
  // Com a apuração bancária incompleta, "não pago" ainda não é um fato: o filtro fica indisponível sem
  // apagar a escolha, que volta a valer quando o banco termina.
  const paymentFilter = pending && payment === "unpaid" ? "" : payment;
  const paymentFilters = pending ? PAYMENT_FILTERS.map((option) => (option.value === "unpaid" ? { ...option, disabled: true } : option)) : PAYMENT_FILTERS;
  const bankPending = syncing ? "syncing" : pending ? "delayed" : null;
  const [refreshKey, setRefreshKey] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const { summary, summaryError, page, setPage, loaded, listError, shown, refreshing, items, totalCount, totalPages } = useRegistryData({
    loadSummary: getEmployeesSummary,
    loadList: getEmployees,
    filters: { search, status, department, payment: paymentFilter },
    refreshKey,
    bankRefreshKey: dataRefreshKey,
    pageSize: PAGE_SIZE,
    listError: "Não foi possível carregar os funcionários.",
    summaryError: "Não foi possível carregar o resumo.",
  });
  const departments = summary?.departments ?? [];
  const noEmployeesAtAll = summary?.totalCount === 0;
  const hasRecords = summary?.totalCount > 0;

  function handleSaved(saved) {
    setFormOpen(false);
    setRefreshKey((k) => k + 1);
    navigate(`/dashboard/folha-de-pagamento/${saved.id}`);
  }

  if (phone) {
    return (
      <>
        <FolhaPagamentoMobile
          title="Folha de pagamento"
          onRegister={() => setFormOpen(true)}
          summary={summary}
          summaryError={summaryError}
          searchInput={searchInput}
          onSearchInput={setSearchInput}
          status={status}
          statusOptions={STATUS_FILTERS}
          onStatusChange={setStatus}
          payment={paymentFilter}
          paymentOptions={paymentFilters}
          onPaymentChange={setPayment}
          department={department}
          departments={departments}
          onDepartmentChange={setDepartment}
          hasRecords={hasRecords}
          noEmployeesAtAll={noEmployeesAtAll}
          listError={listError}
          shown={shown}
          loaded={loaded}
          refreshing={refreshing}
          items={items}
          totalCount={totalCount}
          totalPages={totalPages}
          page={page}
          onPage={setPage}
          bankPending={bankPending}
        />
        {formOpen && <EmployeeFormDialog onClose={() => setFormOpen(false)} onSaved={handleSaved} />}
      </>
    );
  }

  return (
    <BusinessModule
      title="Folha de pagamento"
      ready
      status={<BankSyncStatus />}
      actions={
        <Button as="button" type="button" variant="outline" size="sm" className="biz-module__register" onClick={() => setFormOpen(true)}>
          Cadastrar funcionário
        </Button>
      }
    >
      <div className="registry">
        {summaryError ? (
          <p className="registry__error">{summaryError}</p>
        ) : (
          <dl className="registry-summary summary-dividers" aria-busy={!summary}>
            <SummaryItem label="Funcionários ativos" value={summary ? summary.activeCount : <Skeleton width="2.5rem" height="1.6rem" />} />
            <SummaryItem
              label="Soma dos salários brutos (ativos)"
              value={summary ? formatCurrency(summary.activeGrossSalaryTotal) : <Skeleton width="8rem" height="1.6rem" />}
            />
          </dl>
        )}

          <section className="registry__list" aria-labelledby="registry-list-title">
            <h2 id="registry-list-title" className="visually-hidden">
              Funcionários
            </h2>
            {hasRecords && (
              <div className="registry__toolbar">
                <input
                  type="search"
                  className="registry__search"
                  placeholder="Buscar por nome"
                  aria-label="Buscar funcionário pelo nome"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  autoComplete="off"
                />
                <MobileDisclosure label={["Filtros", STATUS_FILTERS.find((option) => option.value === status)?.label,
                  PAYMENT_FILTERS.find((option) => paymentFilter && option.value === paymentFilter)?.label, department].filter(Boolean).join(" · ")}>
                  <PaymentFilter
                    label="Filtrar por pagamento neste mês"
                    options={paymentFilters}
                    value={paymentFilter}
                    onChange={setPayment}
                  />
                  <StatusFilter options={STATUS_FILTERS} value={status} onChange={setStatus} />
                  {departments.length > 0 && (
                    <label className="registry__select">
                      <span className="visually-hidden">Filtrar por departamento</span>
                      <select value={department} onChange={(e) => setDepartment(e.target.value)}>
                        <option value="">Todos os departamentos</option>
                        {departments.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </MobileDisclosure>
              </div>
            )}

            {listError ? (
              <p className="registry__error">{listError}</p>
            ) : (
              <div className="registry__table-wrap">
                <table className={`biz-table registry__table registry__table--employees${refreshing ? " registry__table--refreshing" : ""}`} aria-busy={!loaded}>
                  <thead>
                    <tr>
                      <th scope="col">Nome</th>
                      <th scope="col">Cargo</th>
                      <th scope="col" className="registry__col--optional">Departamento</th>
                      <th scope="col" className="registry__col--optional">Admissão</th>
                      <th scope="col" className="biz-table__numeric">Salário bruto</th>
                      <th scope="col" className="biz-table__numeric">Pago no mês</th>
                      <th scope="col">Situação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!shown
                      ? Array.from({ length: 4 }, (_, i) => (
                          <tr key={i} className="registry__placeholder">
                            <td colSpan={7}>
                              <Skeleton width="100%" height="1.1rem" />
                            </td>
                          </tr>
                        ))
                      : items.length === 0
                        ? (
                          <tr className="biz-table__state">
                            <td colSpan={7}>{noEmployeesAtAll ? "Nenhum funcionário cadastrado." : "Nenhum funcionário encontrado com esses filtros."}</td>
                          </tr>
                        )
                        : items.map((employee) => {
                            const statusInfo = EMPLOYEE_STATUS[employee.status] ?? EMPLOYEE_STATUS.Active;
                            return (
                              <tr
                                key={employee.id}
                                className="registry__row"
                                onClick={(e) => openRow(e, navigate, `/dashboard/folha-de-pagamento/${employee.id}`)}
                              >
                                <td>
                                  <Link className="registry__name" to={`/dashboard/folha-de-pagamento/${employee.id}`}>
                                    {employee.fullName}
                                  </Link>
                                  <PaymentStatusMark status={employee.paymentStatus} />
                                </td>
                                <td className="registry__muted">{employee.role}</td>
                                <td className="registry__muted registry__col--optional">{employee.department || "—"}</td>
                                <td className="registry__muted registry__col--optional">{formatDateOnly(employee.admissionDate)}</td>
                                <td data-label="Salário bruto" className="biz-table__numeric registry__amount">{formatCurrency(employee.grossSalary)}</td>
                                <PaidAmountCell status={employee.paymentStatus} amount={employee.bankPaidAmount} pending={bankPending} />
                                <td>
                                  <StatusPill status={statusInfo.pill}>{statusInfo.label}</StatusPill>
                                </td>
                              </tr>
                            );
                          })}
                  </tbody>
                </table>
              </div>
            )}

            {shown && totalCount > 0 && (
              <Pager
                label="Páginas de funcionários"
                page={page}
                totalPages={totalPages}
                totalCount={totalCount}
                countLabel={totalCount === 1 ? "funcionário" : "funcionários"}
                onChange={setPage}
                loading={!loaded}
              />
            )}
          </section>
      </div>

      {formOpen && (
        <EmployeeFormDialog onClose={() => setFormOpen(false)} onSaved={handleSaved} />
      )}
    </BusinessModule>
  );
}
