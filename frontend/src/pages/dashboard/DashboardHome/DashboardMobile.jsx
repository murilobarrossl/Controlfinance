import { Link, useNavigate } from "react-router";
import { useAuth } from "../../../context/AuthContext.jsx";
import { useAccount } from "../../../context/AccountContext.jsx";
import useBankSync from "../../../hooks/useBankSync.js";
import BankSyncStatus from "../../../components/dashboard/BankSyncStatus/BankSyncStatus.jsx";
import CreditCardVisual from "../../../components/dashboard/CreditCardVisual/CreditCardVisual.jsx";
import CardPicker from "../../../components/dashboard/CardPicker/CardPicker.jsx";
import CategoryDonutChart from "../../../components/charts/CategoryDonutChart.jsx";
import { NEUTRAL_DONUT_SHADES } from "../../../components/charts/chartTheme.js";
import { donutSliceColors } from "../../../utils/categoryColors.js";
import MerchantLogo from "../../../components/ui/MerchantLogo/MerchantLogo.jsx";
import StatusPill from "../../../components/ui/StatusPill/StatusPill.jsx";
import Skeleton from "../../../components/ui/Skeleton/Skeleton.jsx";
import Money from "../../../components/mobile/Money/Money.jsx";
import RowLogo from "../../../components/mobile/RowLogo/RowLogo.jsx";
import ValueBlock from "../../../components/mobile/ValueBlock/ValueBlock.jsx";
import BankSwitcher from "../../../components/mobile/BankSwitcher/BankSwitcher.jsx";
import { SectionHeader } from "../../../components/mobile/PageHeader/PageHeader.jsx";
import ListRow, { ListRowSkeleton, RowGroup, RowList } from "../../../components/mobile/ListRow/ListRow.jsx";
import RecurringLogo from "../empresa/RecurringLogo.jsx";
import { activityLabel } from "../empresa/recurringExpenseLabels.js";
import { dateLabel, formatMoney, normalizeInvestment } from "../../../utils/importedInvestments.js";
import { formatCurrency, formatDate, formatPercentage } from "../../../utils/financeMath.js";
import { financialTone, transactionTone } from "../../../utils/financialTone.js";
import { CARD_RECENT_LIMIT, STATUS_LABELS, formatShortDate, useCardRecent } from "./CardOverview.jsx";
import { loadInvestments, loadRecent, loadRecurring, useSummaryResult } from "./DashboardSummaries.jsx";
import MonthlyTrendMobile from "./MonthlyTrendMobile.jsx";
import "./DashboardMobile.css";

const UPDATED_AT = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function balanceUpdatedAt(accounts, accountId) {
  const updatedAt = accountId ? accounts.find((account) => account.id === accountId)?.balanceUpdatedAt : null;
  if (!updatedAt || Number.isNaN(new Date(updatedAt).getTime())) return null;
  return `Atualizado em ${UPDATED_AT.format(new Date(updatedAt))}`;
}

function signedAmount(t) {
  const amount = Math.abs(t.amount);
  return t.type === "Income" ? amount : -amount;
}

function Hero({ title, account, isCardView, loading, balance = true }) {
  const { accounts, scopeQuery } = useAccount();
  const updated = !loading && !isCardView && !account?.balanceIncomplete ? balanceUpdatedAt(accounts, scopeQuery.bankAccountId) : null;
  return (
    <section className="dh-m__hero" aria-labelledby="dh-m-greeting">
      <div className="dh-m__greeting-row">
        <h1 id="dh-m-greeting" className="dh-m__greeting">{title}</h1>
        <BankSwitcher />
      </div>
      <div className="dh-m__status"><BankSyncStatus /></div>
      {balance && (
        <ValueBlock
          className={`dh-m__balance${isCardView ? " dh-m__balance--card" : ""}`}
          label={isCardView ? "Saldo do cartão (informado pelo banco)" : "Saldo em conta"}
          value={account?.balance}
          loading={loading}
          tone={!isCardView && financialTone(account?.balance) === "expense" ? "negative" : "default"}
          meta={account?.balanceIncomplete ? "Aguardando sincronização" : updated}
        />
      )}
    </section>
  );
}

function MonthSummary({ totalIncome, totalExpense, monthlyBalance, percentageSpent, loading }) {
  return (
    <section className="dh-m__month m-surface m-surface--raised" aria-label="Resumo do mês">
      <div className="dh-m__flows">
        <ValueBlock size="value" label="Entradas do mês" value={totalIncome} loading={loading} tone={financialTone(totalIncome)} />
        <ValueBlock size="value" label="Saídas do mês" value={totalExpense} loading={loading} tone={transactionTone("Expense", totalExpense)} />
      </div>
      <div className="dh-m__result">
        <ValueBlock size="value" label="Resultado do mês" value={monthlyBalance} loading={loading} tone={financialTone(monthlyBalance)} />
        <dl className="dh-m__spent">
          <dt>% da receita gasta</dt>
          <dd className={percentageSpent > 100 ? "dh-m__spent-value--negative" : undefined}>
            {loading ? <Skeleton width="3rem" height="1rem" /> : formatPercentage(percentageSpent)}
          </dd>
        </dl>
      </div>
    </section>
  );
}

function SectionAside({ children }) {
  return <span className="dh-m__aside">{children}</span>;
}

function Categories({ data, onOpen }) {
  const total = data.reduce((sum, entry) => sum + entry.value, 0);
  const colors = donutSliceColors(data, NEUTRAL_DONUT_SHADES);
  return (
    <section className="dh-m__section dh-m__categories" aria-labelledby="dh-m-categories">
      <SectionHeader id="dh-m-categories" title="Principais categorias" action={<SectionAside>Mês atual</SectionAside>} />
      <div className="m-surface dh-m__categories-body">
        {data.length === 0 ? (
          <p className="dh-m__hint">Nenhuma despesa categorizada este mês.</p>
        ) : (
          <>
            <div className="dh-m__categories-head">
              <ValueBlock size="value" label="Total" value={total} />
              <CategoryDonutChart
                palette={NEUTRAL_DONUT_SHADES}
                height={96}
                showLegend={false}
                formatValue={formatCurrency}
                data={data}
                onSliceClick={onOpen}
              />
            </div>
            <ul className="dh-cats">
              {data.map((entry, index) => {
                const content = (
                  <>
                    <span className="dh-cats__dot" style={{ backgroundColor: colors[index] }} aria-hidden="true" />
                    <span className="dh-cats__name">{entry.name}</span>
                    <span className="dh-cats__percent">{formatPercentage(total > 0 ? (entry.value / total) * 100 : 0)}</span>
                    <Money value={entry.value} className="dh-cats__value" />
                  </>
                );
                return (
                  <li key={entry.key ?? entry.name}>
                    {onOpen ? (
                      <button type="button" className="dh-cats__row dh-cats__row--interactive" onClick={() => onOpen(entry.name, entry)}>{content}</button>
                    ) : (
                      <div className="dh-cats__row">{content}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}

function RowsState({ summary, empty, skeletonCount = 3, leading = true, children }) {
  if (summary.status === "loading") return <ListRowSkeleton count={skeletonCount} leading={leading} />;
  if (summary.status === "error") return <p className="dh-m__error" role="alert">{summary.error}</p>;
  const items = summary.data ?? summary.items;
  if (!items?.length) return <p className="dh-m__hint">{empty}</p>;
  return <RowList>{children(items)}</RowList>;
}

function CardSection({ card, cards, cardOptions, onSelectCard, holder, refreshKey }) {
  const navigate = useNavigate();
  const recent = useCardRecent(card.id, refreshKey);
  return (
    <section className="dh-m__section dh-m__card" aria-labelledby="dh-m-card">
      <SectionHeader
        id="dh-m-card"
        title="Seu cartão"
        action={cards.length > 1 ? (
          <CardPicker
            id="dashboard-trocar-cartao"
            options={cardOptions}
            value={card.id}
            onChange={onSelectCard}
            triggerLabel="Trocar"
            ariaLabel="Trocar o cartão mostrado aqui"
          />
        ) : null}
      />
      <CreditCardVisual card={card} cardholderName={holder} onClick={() => navigate("/dashboard/cartoes", { state: { cardId: card.id } })} />
      <RowGroup
        level={3}
        className="dh-m__card-recent"
        title="Últimos lançamentos"
        action={<Link to="/dashboard/cartoes" state={{ cardId: card.id, openStatement: true }}>Ver extrato completo</Link>}
      >
        <RowsState summary={recent} empty="Nenhum lançamento neste cartão." skeletonCount={CARD_RECENT_LIMIT}>
          {(items) => items.map((t) => (
            <ListRow
              key={t.id}
              leading={<RowLogo><MerchantLogo name={t.name} isTransfer={t.isTransfer} /></RowLogo>}
              title={t.name}
              subtitle={[formatShortDate(t.dueDate), t.categoryName || "Sem categoria", t.isTransfer && "Transferência"].filter(Boolean).join(" · ")}
              value={<Money value={signedAmount(t)} sign="always" tone={transactionTone(t.type, t.amount, t.isTransfer)} />}
              valueMeta={t.status !== "Paid" ? <StatusPill status={t.status} pendingTone="neutral">{STATUS_LABELS[t.status] || t.status}</StatusPill> : null}
            />
          ))}
        </RowsState>
      </RowGroup>
    </section>
  );
}

function RecentMovements({ pending }) {
  const { scopeQuery, dataRefreshKey } = useAccount();
  const recent = useSummaryResult(loadRecent, scopeQuery.bankAccountId, dataRefreshKey, pending);
  return (
    <RowGroup className="dh-m__section" title="Movimentações recentes" action={<Link to="/dashboard/relatorios">Ver relatórios</Link>}>
      <RowsState summary={recent} empty="Nenhum lançamento nesta seleção." skeletonCount={5}>
        {(items) => items.map((t) => (
          <ListRow
            key={t.id}
            to={`/dashboard/relatorios/${t.id}`}
            state={{ fromDashboard: true }}
            leading={<RowLogo><MerchantLogo name={t.name} isTransfer={t.isTransfer} /></RowLogo>}
            title={t.name.replaceAll("|", " · ")}
            subtitle={`${formatShortDate(t.dueDate)} · ${t.categoryName || "Sem categoria"}`}
            value={<Money value={signedAmount(t)} sign="always" tone={transactionTone(t.type, t.amount, t.isTransfer)} />}
          />
        ))}
      </RowsState>
    </RowGroup>
  );
}

function Recurring({ pending }) {
  const { scopeQuery, dataRefreshKey } = useAccount();
  const recurring = useSummaryResult(loadRecurring, scopeQuery.bankAccountId, dataRefreshKey, pending);
  return (
    <RowGroup surface className="dh-m__section" title="Despesas recorrentes" action={<Link to="/dashboard/despesas-recorrentes">Ver todas</Link>}>
      <RowsState summary={recurring} empty="Nenhuma próxima cobrança estimada.">
        {(items) => items.map((item) => (
          <ListRow
            key={item.id}
            leading={<RowLogo><RecurringLogo name={item.name} /></RowLogo>}
            title={item.name}
            subtitle={`Estimada para ${formatDate(item.nextEstimatedDate)} · ${activityLabel(item.activity)}`}
            value={<Money value={item.lastAmount} />}
            valueMeta="Última cobrança"
          />
        ))}
      </RowsState>
    </RowGroup>
  );
}

function Investments({ pending }) {
  const { effectiveConnectionId, dataRefreshKey } = useAccount();
  const investments = useSummaryResult(loadInvestments, effectiveConnectionId, dataRefreshKey, pending);
  return (
    <RowGroup className="dh-m__section" title="Investimentos" action={<Link to="/dashboard/investimentos">Ver investimentos</Link>}>
      <RowsState summary={investments} empty="Nenhum investimento sincronizado nesta seleção." skeletonCount={2} leading={false}>
        {(items) => items.map((resource) => {
          const item = normalizeInvestment(resource, resource.reserved, []);
          const amounts = item.amounts.filter(Boolean);
          const reference = item.referenceValue ? dateLabel(item.referenceValue) : null;
          return (
            <ListRow
              key={item.key}
              title={item.name}
              subtitle={[item.modality.label, resource.institutionName || "Instituição não informada"].filter(Boolean).join(" · ")}
              value={amounts.length ? (
                <span className="dh-m__amounts">{amounts.map((value, index) => <span key={index}>{formatMoney(value)}</span>)}</span>
              ) : null}
              valueMeta={amounts.length ? `${item.balanceLabel}${reference ? ` · ${reference}` : ""}` : "Saldo não informado"}
            />
          );
        })}
      </RowsState>
    </RowGroup>
  );
}

function Lists({ personal, pending }) {
  const { awaiting } = useBankSync();
  return (
    <>
      <RecentMovements pending={pending} />
      <Recurring pending={pending} />
      {personal && <Investments pending={pending && !awaiting} />}
    </>
  );
}

export default function DashboardMobile({ title, personal, state = "ready", error, awaiting = false, data }) {
  const { user } = useAuth();

  if (state === "error") {
    return (
      <div className="dashboard-home dh-m">
        <Hero title={title} balance={false} />
        <p className="dh-m__error" role="alert">{error}</p>
      </div>
    );
  }

  if (state === "loading") {
    return (
      <div className="dashboard-home dh-m" aria-busy="true">
        <Hero title={title} loading />
        <MonthSummary loading />
        <section className="dh-m__section" aria-label="Receitas x despesas">
          <Skeleton width="100%" height="13rem" />
        </section>
        {awaiting && <Lists personal={personal} pending />}
      </div>
    );
  }

  const { account, isCardView, notes, totalIncome, totalExpense, monthlyBalance, percentageSpent, monthlyTrend, donutData, openCategory,
    activeCard, availableCards, cardOptions, onSelectCard, refreshKey } = data;

  return (
    <div className="dashboard-home dh-m">
      <Hero title={title} account={account} isCardView={isCardView} />
      {notes}

      <MonthSummary totalIncome={totalIncome} totalExpense={totalExpense} monthlyBalance={monthlyBalance} percentageSpent={percentageSpent} />

      <section className="dh-m__section" aria-labelledby="dh-m-trend">
        <SectionHeader id="dh-m-trend" title="Receitas x despesas" action={<SectionAside>Últimos 6 meses</SectionAside>} />
        <MonthlyTrendMobile data={monthlyTrend} />
      </section>

      <Categories data={donutData} onOpen={openCategory} />

      {activeCard && (
        <CardSection card={activeCard} cards={availableCards} cardOptions={cardOptions} onSelectCard={onSelectCard} holder={user?.name} refreshKey={refreshKey} />
      )}

      <Lists personal={personal} />
    </div>
  );
}
