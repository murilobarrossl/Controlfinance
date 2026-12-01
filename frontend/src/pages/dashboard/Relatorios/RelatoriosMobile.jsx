import { useRef, useState } from "react";
import { Link } from "react-router";
import BankSyncStatus from "../../../components/dashboard/BankSyncStatus/BankSyncStatus.jsx";
import MerchantLogo from "../../../components/ui/MerchantLogo/MerchantLogo.jsx";
import PageHeader from "../../../components/mobile/PageHeader/PageHeader.jsx";
import BankSwitcher from "../../../components/mobile/BankSwitcher/BankSwitcher.jsx";
import Money from "../../../components/mobile/Money/Money.jsx";
import Segmented from "../../../components/mobile/Segmented/Segmented.jsx";
import BottomSheet from "../../../components/mobile/BottomSheet/BottomSheet.jsx";
import StateBlock from "../../../components/mobile/StateBlock/StateBlock.jsx";
import { ListRowSkeleton } from "../../../components/mobile/ListRow/ListRow.jsx";
import { FilterButton, FilterChip, ListPager, OptionList, SearchField } from "../../../components/mobile/ListControls/ListControls.jsx";
import PeriodPicker from "../../../components/mobile/PeriodPicker/PeriodPicker.jsx";
import SummaryCard, { SummaryGrid } from "../../../components/mobile/SummaryCard/SummaryCard.jsx";
import RowLogo from "../../../components/mobile/RowLogo/RowLogo.jsx";
import { dayLabel } from "../../../utils/dates.js";
import { financialTone, transactionTone } from "../../../utils/financialTone.js";
import TransactionEditSheet from "./TransactionEditSheet.jsx";
import "./RelatoriosMobile.css";

const DEFAULT_SORT = "dueDate:desc";
const LONG_PRESS_MS = 480;
const TYPE_OPTIONS = [
  { value: "all", label: "Todos" },
  { value: "Income", label: "Receitas" },
  { value: "Expense", label: "Despesas" },
];
const STATUS_OPTIONS = [
  { value: "all", label: "Todos" },
  { value: "Pending", label: "Pendente" },
  { value: "Paid", label: "Pago" },
  { value: "Overdue", label: "Atrasado" },
];
const TYPE_LABELS = { Income: "Receitas", Expense: "Despesas" };
const ROW_DATE = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });

function Header() {
  return <PageHeader title="Relatórios" status={<BankSyncStatus />} actions={<BankSwitcher />} />;
}

function Indicator({ label, value, tone, outside, loading, size = "row" }) {
  return (
    <div className="rel-m__kpi">
      <dt className="rel-m__kpi-label">{label}</dt>
      <dd className="rel-m__kpi-value">
        {outside ? <span className="m-summary-card__outside">Fora do filtro</span> : <Money value={value} size={size} loading={loading} tone={loading ? "default" : tone} />}
      </dd>
    </div>
  );
}

function SummaryValue({ value, tone, outside, loading }) {
  return outside ? <span className="m-summary-card__outside">Fora do filtro</span> : <Money value={value} loading={loading} tone={loading ? "default" : tone} />;
}

function Summary({ periodLabel, loading, totalIncome, totalExpense, balance, incomeFiltered, expenseFiltered, note }) {
  const [open, setOpen] = useState(false);
  const balanceTone = financialTone(balance) === "expense" ? "negative" : financialTone(balance);
  return (
    <>
      <SummaryGrid as="section" aria-label={`Totais em ${periodLabel}`}>
        <SummaryCard label="Entradas" onOpen={() => setOpen(true)}>
          <SummaryValue value={totalIncome} loading={loading} outside={incomeFiltered} tone={financialTone(totalIncome)} />
        </SummaryCard>
        <SummaryCard label="Saídas" onOpen={() => setOpen(true)}>
          <SummaryValue value={totalExpense} loading={loading} outside={expenseFiltered} tone={transactionTone("Expense", totalExpense)} />
        </SummaryCard>
      </SummaryGrid>
      <BottomSheet open={open} onClose={() => setOpen(false)} title={`Totais em ${periodLabel}`}>
        <dl className="rel-m__sheet-totals">
          <Indicator label="Entradas" value={totalIncome} loading={loading} outside={incomeFiltered} tone={financialTone(totalIncome)} />
          <Indicator label="Saídas" value={totalExpense} loading={loading} outside={expenseFiltered} tone={transactionTone("Expense", totalExpense)} />
          <Indicator label="Entradas − saídas" size="value" value={balance} loading={loading} outside={incomeFiltered || expenseFiltered} tone={balanceTone} />
        </dl>
        {note && <p className="rel-m__note">{note}</p>}
      </BottomSheet>
    </>
  );
}

function sortLabel(sort, sortOptions) {
  const value = `${sort.key}:${sort.direction}`;
  return sortOptions.find((o) => o.value === value)?.label ?? "Status";
}

function FiltersSheet({ open, onClose, typeFilter, statusFilter, sort, sortOptions, onTypeChange, onStatusChange, onSortSelect }) {
  const current = `${sort.key}:${sort.direction}`;
  const options = sortOptions.some((o) => o.value === current) ? sortOptions : [{ value: current, label: "Status" }, ...sortOptions];
  const filtered = typeFilter !== "all" || statusFilter !== "all";
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Filtros e ordenação"
      footer={
        <>
          <button
            type="button"
            className="btn btn--secondary btn--md"
            disabled={!filtered}
            onClick={() => {
              onTypeChange("all");
              onStatusChange("all");
            }}
          >
            Limpar filtros
          </button>
          <button type="button" className="btn btn--primary btn--md" onClick={onClose}>
            Ver lançamentos
          </button>
        </>
      }
    >
      <div className="rel-m__sheet-group">
        <h3 className="rel-m__sheet-label">Tipo</h3>
        <Segmented label="Filtrar por tipo" options={TYPE_OPTIONS} value={typeFilter} onChange={onTypeChange} />
      </div>
      <div className="rel-m__sheet-group">
        <h3 className="rel-m__sheet-label">Status</h3>
        <Segmented label="Filtrar por status" options={STATUS_OPTIONS} value={statusFilter} onChange={onStatusChange} />
      </div>
      <div className="rel-m__sheet-group">
        <h3 className="rel-m__sheet-label" id="rel-m-sort-label">Ordenar por</h3>
        <OptionList labelledBy="rel-m-sort-label" options={options} value={current} onChange={onSortSelect} />
      </div>
    </BottomSheet>
  );
}

function useLongPress(onLongPress, disabled) {
  const timer = useRef(null);
  const start = useRef(null);
  const fired = useRef(false);

  function clear() {
    clearTimeout(timer.current);
    timer.current = null;
  }

  return {
    fired,
    handlers: {
      onPointerDown(e) {
        if (disabled || (e.pointerType === "mouse" && e.button !== 0)) return;
        fired.current = false;
        start.current = { x: e.clientX, y: e.clientY };
        clear();
        timer.current = setTimeout(() => {
          timer.current = null;
          fired.current = true;
          const swallow = (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
          };
          document.addEventListener("click", swallow, { capture: true, once: true });
          setTimeout(() => document.removeEventListener("click", swallow, { capture: true }), 700);
          navigator.vibrate?.(8);
          onLongPress();
        }, LONG_PRESS_MS);
      },
      onPointerMove(e) {
        if (!timer.current || !start.current) return;
        if (Math.abs(e.clientX - start.current.x) > 8 || Math.abs(e.clientY - start.current.y) > 8) clear();
      },
      onPointerUp: clear,
      onPointerCancel: clear,
      onPointerLeave: clear,
      onContextMenu(e) {
        e.preventDefault();
      },
    },
  };
}

function Row({ t, dated, singleAccount, statusLabels, parseDescription, onOpen, onEdit, editBlocked }) {
  const { primary, secondary } = parseDescription(t.name);
  const amount = Math.abs(t.amount);
  const meta = [dated && ROW_DATE.format(new Date(t.dueDate)), secondary, t.categoryName || "Sem categoria", !singleAccount && t.bankAccountName].filter(Boolean).join(" · ");
  const { fired, handlers } = useLongPress(() => onEdit(t), editBlocked);
  const flag = t.status !== "Paid" ? statusLabels[t.status] || t.status : t.isTransfer ? "Entre suas contas" : null;
  return (
    <li className="rel-m__item">
      <Link
        to={`/dashboard/relatorios/${t.id}`}
        state={{ fromReport: true }}
        className="rel-m__row-link"
        aria-label={`Ver detalhes de ${primary}`}
        onClick={(e) => {
          if (fired.current) {
            e.preventDefault();
            fired.current = false;
            return;
          }
          onOpen();
        }}
        {...handlers}
      />
      <RowLogo>
        <MerchantLogo name={t.name} isTransfer={t.isTransfer} />
      </RowLogo>
      <span className="rel-m__text">
        <span className="rel-m__title">{primary}</span>
        <span className="rel-m__meta">{meta}</span>
      </span>
      <span className="rel-m__end">
        <Money value={t.type === "Income" ? amount : -amount} sign="always" tone={transactionTone(t.type, t.amount, t.isTransfer)} />
        {flag && <span className={`rel-m__flag${t.status === "Overdue" ? " rel-m__flag--overdue" : ""}`}>{flag}</span>}
        {t.status !== "Paid" && t.isTransfer && <span className="rel-m__flag">Entre suas contas</span>}
      </span>
      <button type="button" className="rel-m__edit-key" onClick={() => onEdit(t)} disabled={editBlocked}>
        Editar nome e categoria de {primary}
      </button>
    </li>
  );
}

function Day({ group, groupedByDay, children }) {
  const [open, setOpen] = useState(false);
  if (!groupedByDay) return <ul className="rel-m__rows">{children}</ul>;
  const { name, date } = dayLabel(group.dueDate);
  const income = group.totals?.income > 0 ? group.totals.income : null;
  const expense = group.totals?.expense > 0 ? group.totals.expense : null;
  const hasTotals = income != null || expense != null;
  return (
    <div className="rel-m__day">
      <h3 className="rel-m__day-head">
        <button type="button" className="rel-m__day-button" onClick={() => setOpen((v) => !v)} aria-expanded={open} disabled={!hasTotals}>
          <span className="rel-m__day-name">{name}</span>
          <span className="rel-m__day-date">{date}</span>
          <span className="visually-hidden">, totais do dia</span>
          {open && (
            <span className="rel-m__day-totals">
              {income != null && <Money value={income} sign="always" tone="income" />}
              {expense != null && <Money value={-expense} sign="always" tone="expense" />}
            </span>
          )}
        </button>
      </h3>
      <ul className="rel-m__rows">{children}</ul>
    </div>
  );
}

export default function RelatoriosMobile({
  period,
  onPeriodChange,
  singleAccount,
  searchInput,
  onSearchInput,
  typeFilter,
  statusFilter,
  sort,
  sortOptions,
  statusLabels,
  onTypeChange,
  onStatusChange,
  onSortSelect,
  hasFilters,
  clearFilters,
  totals,
  totalsNote,
  reportError,
  onReload,
  categoriesStatus,
  onCategoriesReload,
  groups,
  groupedByDay,
  items,
  loading,
  refreshingSameQuery,
  placeholderRows,
  totalCount,
  totalPages,
  page,
  onPage,
  onOpen,
  editBlocked,
  editingId,
  edit,
  parseDescription,
}) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const listRef = useRef(null);
  const periodLabel = period.label.toLowerCase();
  const sortValue = `${sort.key}:${sort.direction}`;
  const activeCount = (typeFilter !== "all") + (statusFilter !== "all") + (sortValue !== DEFAULT_SORT);
  const editing = editingId ? items.find((t) => t.id === editingId) ?? null : null;

  function goToPage(next) {
    onPage(next);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    listRef.current?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  }

  const chips = [
    typeFilter !== "all" && { key: "type", label: TYPE_LABELS[typeFilter], clear: () => onTypeChange("all") },
    statusFilter !== "all" && { key: "status", label: statusLabels[statusFilter], clear: () => onStatusChange("all") },
    sortValue !== DEFAULT_SORT && { key: "sort", label: sortLabel(sort, sortOptions), clear: () => onSortSelect(DEFAULT_SORT) },
  ].filter(Boolean);

  return (
    <div className="relatorios rel-m">
      <Header />

      <div className="rel-m__controls" role="toolbar" aria-label="Período e filtros">
        <FilterButton label="Filtros e ordenação" activeCount={activeCount} onClick={() => setFiltersOpen(true)} />
        <PeriodPicker period={period} onChange={onPeriodChange} />
        {chips.map((chip) => <FilterChip key={chip.key} label={chip.label} onClear={chip.clear} />)}
      </div>

      {reportError ? (
        <StateBlock
          tone="error"
          role="alert"
          title={reportError}
          action={
            <button type="button" className="btn btn--outline btn--sm" onClick={onReload}>
              Tentar de novo
            </button>
          }
        />
      ) : (
        <>
          <Summary periodLabel={periodLabel} loading={loading} note={totalsNote} {...totals} />

          <section className="m-panel" ref={listRef} aria-labelledby="rel-m-list-title">
            <h2 id="rel-m-list-title" className="m-panel__title">Movimentações</h2>

            {categoriesStatus === "error" && (
              <div className="rel-m__notice" role="alert">
                <p>Não foi possível carregar suas categorias, por isso a edição de lançamentos está pausada.</p>
                <button type="button" className="btn btn--outline btn--sm" onClick={onCategoriesReload}>
                  Tentar de novo
                </button>
              </div>
            )}

            <SearchField value={searchInput} onChange={onSearchInput} label="Buscar lançamentos pela descrição" />

            <div className={`rel-m__days${refreshingSameQuery ? " rel-m__days--refreshing" : ""}`} aria-busy={loading || refreshingSameQuery}>
              {loading ? (
                <ListRowSkeleton count={Math.min(placeholderRows, 8)} dense />
              ) : items.length === 0 ? (
                hasFilters ? (
                  <StateBlock
                    title="Nenhum lançamento corresponde à busca e aos filtros atuais."
                    action={
                      <button type="button" className="btn btn--outline btn--sm" onClick={clearFilters}>
                        Limpar busca e filtros
                      </button>
                    }
                  />
                ) : (
                  <StateBlock title={`Nenhum lançamento em ${periodLabel}.`} />
                )
              ) : (
                groups.map((group) => (
                  <Day key={group.key} group={group} groupedByDay={groupedByDay}>
                    {group.items.map((t) => (
                      <Row
                        key={t.id}
                        t={t}
                        dated={!groupedByDay}
                        singleAccount={singleAccount}
                        statusLabels={statusLabels}
                        parseDescription={parseDescription}
                        onOpen={onOpen}
                        onEdit={edit.startEdit}
                        editBlocked={editBlocked}
                      />
                    ))}
                  </Day>
                ))
              )}
            </div>

            <ListPager label="Paginação" page={page} totalPages={totalPages} totalCount={totalCount} countLabel="lançamentos" loading={loading} onChange={goToPage} />
          </section>
        </>
      )}

      <FiltersSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        typeFilter={typeFilter}
        statusFilter={statusFilter}
        sort={sort}
        sortOptions={sortOptions}
        onTypeChange={onTypeChange}
        onStatusChange={onStatusChange}
        onSortSelect={onSortSelect}
      />
      <TransactionEditSheet transaction={editing} edit={edit} />
    </div>
  );
}
