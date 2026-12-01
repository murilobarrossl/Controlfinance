import { Link } from "react-router";
import BankSyncStatus from "../../../components/dashboard/BankSyncStatus/BankSyncStatus.jsx";
import CardFace from "../../../components/dashboard/CardFace/CardFace.jsx";
import LimitBar from "../../../components/dashboard/LimitBar/LimitBar.jsx";
import BankLogo from "../../../components/ui/BankLogo/BankLogo.jsx";
import Button from "../../../components/ui/Button/Button.jsx";
import CategoryIcon from "../../../components/ui/CategoryIcon/CategoryIcon.jsx";
import Skeleton from "../../../components/ui/Skeleton/Skeleton.jsx";
import StatusPill from "../../../components/ui/StatusPill/StatusPill.jsx";
import PageHeader from "../../../components/mobile/PageHeader/PageHeader.jsx";
import Segmented from "../../../components/mobile/Segmented/Segmented.jsx";
import Money from "../../../components/mobile/Money/Money.jsx";
import ValueBlock from "../../../components/mobile/ValueBlock/ValueBlock.jsx";
import StateBlock from "../../../components/mobile/StateBlock/StateBlock.jsx";
import ListRow, { ListRowSkeleton, RowGroup, RowList } from "../../../components/mobile/ListRow/ListRow.jsx";
import { formatCurrency, formatDate } from "../../../utils/financeMath.js";
import { formatDueDay } from "../../../utils/invoiceDue.js";
import { cardLimits, isInvoiceOverdue } from "../../../utils/cardLimits.js";
import { cardPalette } from "../../../utils/cardColors.js";
import CardCategories from "./CardCategories.jsx";
import CardStatement from "./CardStatement.jsx";
import { MerchantTile, STATUS_LABELS } from "./CartoesMobileParts.jsx";

const VIEWS = [
  { value: "geral", label: "Visão geral" },
  { value: "categorias", label: "Categorias" },
];

function lastDigits(card) {
  const digits = String(card.number ?? "").replace(/\D/g, "");
  return digits.length >= 4 ? digits.slice(-4) : null;
}

function CardChooser({ cards, selectedCard, brandOf, onSelect }) {
  return (
    <div className="cartoes-m__chooser" role="group" aria-label="Selecionar cartão">
      {cards.map((card) => {
        const brand = brandOf(card);
        const digits = lastDigits(card);
        return (
          <button
            type="button"
            key={card.id}
            className="cartoes-m__chip"
            aria-pressed={selectedCard?.id === card.id}
            aria-label={[brand.name, card.name, digits && `final ${digits}`].filter(Boolean).join(" · ")}
            onClick={() => onSelect(card.id)}
          >
            <BankLogo name={brand.name} logoUrl={brand.logoUrl} color={brand.color} size={20} />
            <span className="cartoes-m__chip-text">{digits ? `•••• ${digits}` : card.name}</span>
          </button>
        );
      })}
    </div>
  );
}

function CardHero({ card, holder }) {
  const pastDue = isInvoiceOverdue(card);
  const due = !card.invoiceDueDate ? null : pastDue ? formatDueDay(card.invoiceDueDate) : `Vence em ${formatDate(card.invoiceDueDate)}`;
  const digits = lastDigits(card);

  return (
    <section
      id={`cartao-${card.id}`}
      className="cartoes-m__hero"
      aria-label={`${card.name}${digits ? `, final ${digits}` : ""}`}
      style={{ "--stage-tint": cardPalette({ productType: card.productType }).detail }}
    >
      <div className="cartoes-m__stage">
        <CardFace card={card} holder={holder} />
      </div>

      <div className="cartoes-m__hero-body">
        <div className="cartoes-m__hero-head">
          <span className="cartoes-m__hero-label">Fatura atual</span>
          {card.invoiceStatus && (
            <StatusPill status={card.invoiceStatus} pendingTone="neutral">{STATUS_LABELS[card.invoiceStatus] || card.invoiceStatus}</StatusPill>
          )}
        </div>
        <Money value={card.currentInvoice} size="hero" tone={pastDue ? "negative" : "default"} />
        {due && (
          <p className="cartoes-m__hero-foot">
            <span className={pastDue ? "cartoes-m__flag--overdue" : "cartoes-m__hero-due"}>{due}</span>
          </p>
        )}
      </div>
    </section>
  );
}

function CardLimits({ card }) {
  const { hasLimit, available, usagePercent, overLimit, overAmount } = cardLimits(card);
  return (
    <div className="cartoes-m__pair">
      <div className="cartoes-m__tile">
        <ValueBlock size="value" label="Limite usado" value={card.usedLimit} tone={overLimit ? "negative" : "default"} />
        {usagePercent != null && (
          <div className="cartoes-m__meter">
            <LimitBar usagePercent={usagePercent} size="sm" />
            {overLimit && <span className="cartoes-m__flag--overdue">Excedido em {formatCurrency(overAmount)}</span>}
          </div>
        )}
      </div>
      <div className="cartoes-m__tile">
        <ValueBlock
          size="value"
          label="Disponível"
          value={available}
          meta={hasLimit ? `de ${formatCurrency(card.creditLimit)}` : "Limite não informado pelo banco"}
        />
      </div>
    </div>
  );
}

function HeroSkeleton() {
  return (
    <>
      <div className="cartoes-m__hero" aria-busy="true">
        <div className="cartoes-m__stage">
          <Skeleton width="100%" height="auto" className="cartoes-m__face-skeleton" style={{ aspectRatio: "1.586 / 1" }} />
        </div>
        <div className="cartoes-m__hero-body">
          <span className="cartoes-m__hero-label">Fatura atual</span>
          <Money size="hero" loading />
        </div>
      </div>
      <div className="cartoes-m__pair">
        <div className="cartoes-m__tile"><ValueBlock size="value" label="Limite usado" loading /></div>
        <div className="cartoes-m__tile"><ValueBlock size="value" label="Disponível" loading /></div>
      </div>
    </>
  );
}

function SummaryFigure({ label, children, note, warning = false }) {
  return (
    <div className="cartoes-m__figure">
      <dt>{label}</dt>
      <dd className={warning ? "cartoes-m__flag--overdue" : undefined}>{children}</dd>
      {note && <dd className={`cartoes-m__figure-note${warning ? " cartoes-m__flag--overdue" : ""}`}>{note}</dd>}
    </div>
  );
}

function Summary({ loading, summary }) {
  const over = !loading && summary.overLimitCards > 0;
  const nextDue = summary.nextDue;
  const money = (value) => <Money value={value} loading={loading} />;
  return (
    <section className="cartoes-m__summary" aria-labelledby="cartoes-m-resumo" aria-busy={loading}>
      <h2 id="cartoes-m-resumo" className="cartoes-m__heading">Resumo dos cartões</h2>
      <dl className="cartoes-m__figures">
        <SummaryFigure label="Fatura atual">{money(summary.currentInvoice)}</SummaryFigure>
        <SummaryFigure label="Próximo vencimento" warning={!loading && nextDue?.pastDue}>
          {loading ? <Skeleton width="5rem" height="1rem" /> : !nextDue ? "—" : nextDue.pastDue ? formatDueDay(nextDue.date) : formatDate(nextDue.date)}
        </SummaryFigure>
        <SummaryFigure label="Limite usado" warning={over} note={over && `Excedido em ${formatCurrency(summary.overAmount)}`}>
          {money(summary.usedLimit)}
        </SummaryFigure>
        <SummaryFigure label="Limite disponível">{money(summary.availableLimit)}</SummaryFigure>
      </dl>
    </section>
  );
}

function UpcomingRows({ upcoming, loading }) {
  return (
    <RowGroup title="Próximos vencimentos" surface className="cartoes-m__list">
      {loading ? (
        <ListRowSkeleton count={3} dense />
      ) : upcoming.length === 0 ? (
        <p className="cartoes-m__empty">Nenhuma fatura ou conta pendente por enquanto.</p>
      ) : (
        <RowList dense>
          {upcoming.map((item) => (
            <ListRow
              key={item.key}
              leading={item.kind === "Fatura" ? <CategoryIcon name="Fatura" /> : <MerchantTile name={item.name} />}
              title={item.name}
              subtitle={`${item.meta} · ${item.pastDueText ?? formatDate(item.date)}`}
              value={<Money value={item.amount ?? null} tone={item.status === "Overdue" ? "negative" : "default"} />}
              valueMeta={
                <span className={item.status === "Overdue" ? "cartoes-m__flag--overdue" : undefined}>
                  {STATUS_LABELS[item.status] || item.status}
                </span>
              }
            />
          ))}
        </RowList>
      )}
    </RowGroup>
  );
}

export default function CartoesMobile({
  holder,
  cards,
  orderedCards,
  selectedCard,
  onSelectCard,
  brandOf,
  showCategories,
  onShowCategories,
  loading,
  noCards,
  summary,
  upcoming,
}) {
  return (
    <div className="cartoes cartoes-m">
      <PageHeader title="Cartões" status={<BankSyncStatus />} />
      <Segmented
        label="Visualização dos cartões"
        options={VIEWS}
        value={showCategories ? "categorias" : "geral"}
        onChange={(value) => onShowCategories(value === "categorias")}
      />

      {showCategories ? (
        loading ? <ListRowSkeleton count={4} dense /> : <CardCategories cards={cards} brandOf={brandOf} />
      ) : noCards ? (
        <>
          <StateBlock
            title="Nenhum cartão encontrado"
            action={<Button as={Link} to="/conectar-banco" variant="primary" size="sm">Conectar banco</Button>}
          >
            Os cartões de crédito aparecem aqui quando você conecta o banco que os emitiu.
          </StateBlock>
          <UpcomingRows upcoming={upcoming} loading={false} />
        </>
      ) : (
        <>
          {loading ? (
            <HeroSkeleton />
          ) : (
            <>
              {(orderedCards.length > 1 || !selectedCard) && (
                <div className="cartoes-m__choose">
                  {!selectedCard && <p className="cartoes-m__unavailable" role="status">Cartão indisponível. Escolha outro cartão.</p>}
                  <CardChooser cards={orderedCards} selectedCard={selectedCard} brandOf={brandOf} onSelect={onSelectCard} />
                </div>
              )}
              {selectedCard && (
                <div key={selectedCard.id} className="cartoes-m__selected">
                  <CardHero card={selectedCard} holder={holder} />
                  <CardLimits card={selectedCard} />
                </div>
              )}
            </>
          )}

          <Summary loading={loading} summary={summary} />
          <UpcomingRows upcoming={upcoming} loading={loading} />

          {!loading && selectedCard && (
            <CardStatement key={selectedCard.id} card={selectedCard} getBrand={brandOf} />
          )}
        </>
      )}
    </div>
  );
}
