import { useId, useMemo } from "react";
import { Link } from "react-router";
import BankSyncStatus from "../../../components/dashboard/BankSyncStatus/BankSyncStatus.jsx";
import BankLogo from "../../../components/ui/BankLogo/BankLogo.jsx";
import Button from "../../../components/ui/Button/Button.jsx";
import Skeleton from "../../../components/ui/Skeleton/Skeleton.jsx";
import { ViewSelector } from "../../../components/ui/MobileViews/MobileViews.jsx";
import BankSwitcher from "../../../components/mobile/BankSwitcher/BankSwitcher.jsx";
import PageHeader, { SectionHeader } from "../../../components/mobile/PageHeader/PageHeader.jsx";
import Money from "../../../components/mobile/Money/Money.jsx";
import StateBlock from "../../../components/mobile/StateBlock/StateBlock.jsx";
import ValueBlock from "../../../components/mobile/ValueBlock/ValueBlock.jsx";
import { chartCoordinates, formatMoney, investmentPath } from "../../../utils/importedInvestments.js";
import { InvestmentIcon } from "./InvestmentMarks.jsx";
import { EmergencyReserveCard, GoalsCard } from "./PlanningCards.jsx";
import FinancingSimulator from "./FinancingSimulator.jsx";
import { summarize, summaryNote } from "./planningSummary.js";
import useHistorySeries from "./useHistorySeries.js";
import "./InvestimentosMobile.css";

const SPARK_W = 100;
const SPARK_H = 40;

function SummaryFigure({ label, size, pending, failed, summary, empty, note }) {
  const value = pending ? <Money size={size} loading />
    : failed ? <span className="inv-m__absent">Indisponível</span>
    : !summary.count ? <span className="inv-m__absent">{empty}</span>
    : summary.totals.length ? summary.totals.map((money) => <Money key={money.currency} size={size} formatted={formatMoney(money)} />)
    : <span className="inv-m__absent">Não informado</span>;
  return (
    <ValueBlock label={label} size={size} className="inv-m__figure" meta={!pending && !failed && note}>
      {value}
    </ValueBlock>
  );
}

function catalogFigure(items, dataset, pending, nouns) {
  const summary = summarize(items.map((item) => ({ status: "ready", item })));
  const note = summary.count ? [summaryNote(summary, nouns), dataset.cursor && "há mais a carregar"].filter(Boolean).join(" · ") : null;
  return { pending, failed: dataset.status === "error" && !dataset.data.length, summary, note };
}

function Sparkline({ series }) {
  const gradientId = useId();
  const shape = useMemo(() => {
    const points = series?.status === "ready" ? series.points : null;
    if (!points) return null;
    const coords = chartCoordinates(points);
    const valid = coords.filter((point) => point.coordinate != null);
    const start = valid[0].time;
    const span = valid[valid.length - 1].time - start;
    const x = (time) => (((time - start) / span) * SPARK_W).toFixed(2);
    const y = (coordinate) => (SPARK_H - 3 - (coordinate / 1000000) * (SPARK_H - 8)).toFixed(2);
    const runs = [];
    let run = [];
    for (const point of coords) {
      if (point.coordinate == null) { if (run.length) runs.push(run); run = []; } else run.push(point);
    }
    if (run.length) runs.push(run);
    const drawn = runs.filter((segment) => segment.length > 1);
    const line = drawn.map((segment) => segment.map((p, i) => `${i ? "L" : "M"}${x(p.time)},${y(p.coordinate)}`).join(" ")).join(" ");
    const area = drawn.map((segment) => `M${x(segment[0].time)},${SPARK_H} ${segment.map((p) => `L${x(p.time)},${y(p.coordinate)}`).join(" ")} L${x(segment[segment.length - 1].time)},${SPARK_H} Z`).join(" ");
    const first = valid[0];
    const last = valid[valid.length - 1];
    return { line, area, label: `Saldos registrados: ${first.period}, ${formatMoney(first.money)}; ${last.period}, ${formatMoney(last.money)}` };
  }, [series]);

  if (series?.status === "loading") return <span className="inv-m__spark" aria-hidden="true"><Skeleton width="100%" height="100%" /></span>;
  if (!shape) return null;
  return (
    <svg className="inv-m__spark" viewBox={`0 0 ${SPARK_W} ${SPARK_H}`} preserveAspectRatio="none" role="img" aria-label={shape.label}>
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.22" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={shape.area} fill={`url(#${gradientId})`} />
      <path d={shape.line} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function InvestmentCard({ item, series, detail, onOpen }) {
  return (
    <li className="inv-m__card-item">
      <Link to={investmentPath(item)} className="inv-m__card" onClick={onOpen}>
        <span className="inv-m__card-head">
          <span className="inv-m__card-titles">
            <span className="inv-m__card-name">{item.name}</span>
            <span className="inv-m__card-bank">
              <BankLogo name={item.institution.name} logoUrl={item.institution.logoUrl} size={16} fallback="none" />
              <span className="inv-m__card-bank-name">{item.institution.name}</span>
            </span>
          </span>
          <InvestmentIcon item={item} />
        </span>
        <span className="inv-m__card-value">
          {item.amounts.length ? item.amounts.map((money, index) => <Money key={index} size="value" formatted={formatMoney(money)} />)
            : <span className="inv-m__absent">Não informado</span>}
        </span>
        {detail && <span className="inv-m__card-detail">{detail}</span>}
        {item.catalogPresence?.status === "not_reported_in_last_full_scan" && <span className="inv-m__card-flag">Não informado na última atualização · último saldo conhecido</span>}
        <Sparkline series={series} />
      </Link>
    </li>
  );
}

function CardsSkeleton() {
  return (
    <ul className="inv-m__grid" aria-hidden="true">
      {Array.from({ length: 4 }, (_, index) => (
        <li key={index} className="inv-m__card-item">
          <div className="inv-m__card">
            <span className="inv-m__card-head">
              <span className="inv-m__card-titles"><Skeleton width="70%" height="0.95rem" /><Skeleton width="50%" height="0.8rem" /></span>
              <Skeleton width="2.125rem" height="2.125rem" />
            </span>
            <Money size="value" loading />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function InvestimentosMobile({
  syncState, refresh, alert, reserve, catalog, items, listPending, groups, modalityKey, onSelectModality,
  view, onViewChange, empty, details, onOpen, planning, reserveEntries, reserveSummary, goalEntries,
}) {
  const applications = useMemo(() => items.filter((item) => !item.reserved), [items]);
  const reserved = useMemo(() => items.filter((item) => item.reserved), [items]);
  const selectedGroup = groups.length > 1 ? groups.find(({ modality }) => modality.key === modalityKey) ?? null : null;
  const visible = useMemo(() => selectedGroup?.items ?? groups.flatMap((group) => group.items), [selectedGroup, groups]);
  const series = useHistorySeries(view === "Posições" ? visible : [], refresh.dataKey);
  const applicationsFigure = catalogFigure(applications, catalog.investments, listPending, ["aplicação", "aplicações"]);
  const reservedFigure = catalogFigure(reserved, catalog["reserved-balances"], listPending, ["caixinha", "caixinhas"]);

  return (
    <div className="investimentos inv-m">
      <PageHeader
        title="Investimentos"
        status={<>
          <BankSyncStatus state={syncState} />
          <span className="inv-m__refresh-status" role="status">{refresh.message}</span>
        </>}
        actions={<BankSwitcher source="connection" />}
      />

      {alert && (
        <StateBlock title={alert} role="alert" action={
          <Button as="button" type="button" variant="outline" size="sm" onClick={refresh.request} disabled={refresh.refreshing}>Tentar novamente</Button>
        } />
      )}

      <section className="inv-m__summary" aria-label="Resumo dos investimentos">
        <div className="inv-m__tile inv-m__tile--reserve">
          <SummaryFigure label="Reserva de emergência" size="hero" empty="Nenhum investimento" {...reserve} />
        </div>
        <div className="inv-m__pair">
          <div className="inv-m__tile"><SummaryFigure label="Aplicações" size="value" empty="Nenhuma aplicação" {...applicationsFigure} /></div>
          <div className="inv-m__tile"><SummaryFigure label="Caixinhas" size="value" empty="Nenhuma caixinha" {...reservedFigure} /></div>
        </div>
      </section>

      <ViewSelector label="Consultar investimentos" options={["Posições", "Planejamento", "Simulador"]} value={view} onChange={onViewChange} />

      <section hidden={view !== "Posições"} className="inv-m__section" aria-labelledby="inv-m-list-title">
        <h2 id="inv-m-list-title" className="visually-hidden">Seus investimentos</h2>
        {groups.length > 1 && (
          <div className="modality-choices inv-m__modalities" role="group" aria-label="Modalidade">
            <button type="button" aria-pressed={!selectedGroup} onClick={() => onSelectModality("")}>
              Todos <span className="inv-m__modality-count">{items.length}</span>
            </button>
            {groups.map(({ modality, items: products }) => (
              <button type="button" key={modality.key} aria-pressed={selectedGroup?.modality.key === modality.key} onClick={() => onSelectModality(modality.key)}>
                {modality.groupLabel} <span className="inv-m__modality-count">{products.length}</span>
              </button>
            ))}
          </div>
        )}
        {groups.length === 1 && <SectionHeader title={groups[0].modality.groupLabel} />}
        {listPending ? <CardsSkeleton />
          : !items.length ? <StateBlock title={empty.title}>{empty.text}</StateBlock>
          : (
            <ul className="inv-m__grid">
              {visible.map((item) => <InvestmentCard key={item.key} item={item} series={series.get(item.key)} detail={details(item)} onOpen={onOpen} />)}
            </ul>
          )}
        <div className="inv-m__more">
          {[["investments", "investimentos"], ["reserved-balances", "caixinhas e porquinhos"]].map(([kind, label]) => (
            <div key={kind}>
              {catalog[kind].moreError && <p className="investimentos__error" role="alert">Não foi possível carregar mais {label}.</p>}
              {catalog[kind].cursor && (
                <Button as="button" type="button" variant="outline" size="sm" disabled={catalog[kind].loadingMore || catalog[kind].refreshing} onClick={() => catalog.loadMore(kind)}>
                  {catalog[kind].loadingMore || catalog[kind].refreshing ? "Carregando…" : `Carregar mais ${label}`}
                </Button>
              )}
            </div>
          ))}
        </div>
      </section>

      <section hidden={view !== "Planejamento"} className="inv-m__section" aria-labelledby="inv-m-plan-title">
        <h2 id="inv-m-plan-title" className="visually-hidden">Seu planejamento</h2>
        {planning.status === "loading" ? <Skeleton width="100%" height="12rem" />
          : planning.status === "error" ? (
            <StateBlock title="Não foi possível carregar a reserva e as metas." role="alert"
              action={<Button as="button" type="button" variant="outline" size="sm" onClick={planning.retry}>Tentar novamente</Button>} />
          ) : (
            <div className="investimentos__grid">
              <EmergencyReserveCard onOpen={onOpen} itemsLoading={listPending} entries={reserveEntries} summary={reserveSummary} />
              <GoalsCard planning={planning} items={items} entries={goalEntries} />
            </div>
          )}
      </section>

      <FinancingSimulator hidden={view !== "Simulador"} compact />
    </div>
  );
}
