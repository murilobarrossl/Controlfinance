import { useId, useMemo, useState } from "react";
import { Area, AreaChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CHART_COLORS } from "../../../components/charts/chartTheme.js";
import Money from "../../../components/mobile/Money/Money.jsx";
import ListRow, { RowGroup, RowList } from "../../../components/mobile/ListRow/ListRow.jsx";
import { chartCoordinates, exactDecimal, formatExact, formatMoney } from "../../../utils/importedInvestments.js";
import "./InvestmentEvolutionMobile.css";

const FULL = 1000000;
const tickDate = (time) => new Date(time).toLocaleDateString("pt-BR", { timeZone: "UTC", day: "2-digit", month: "short" });

// Rótulo de eixo em reais inteiros, arredondado sobre o decimal exato: nenhum valor passa por Number.
function axisMoney(money) {
  const decimal = exactDecimal(money.amount);
  const negative = decimal.units < 0n;
  const abs = negative ? -decimal.units : decimal.units;
  const divisor = 10n ** BigInt(decimal.scale);
  const whole = abs / divisor + (decimal.scale && (abs % divisor) * 2n >= divisor ? 1n : 0n);
  return `${money.currency === "BRL" ? "R$" : money.currency} ${formatExact(`${negative && whole ? "-" : ""}${whole}`)}`;
}

export function EvolutionChart({ points }) {
  const gradientId = useId().replace(/:/g, "");
  const [pickedKey, setPickedKey] = useState(null);
  const data = useMemo(() => chartCoordinates(points), [points]);
  const observed = data.filter((point) => point.money);
  if (!observed.length) return <p className="record-detail__empty">Nenhuma posição com valor registrada até agora.</p>;

  const times = [...new Set(observed.map((point) => point.time))];
  const single = times.length === 1;
  const latest = observed[observed.length - 1];
  const plotted = single ? [{ x: 0, coordinate: latest.coordinate, observation: latest }, { x: 1, coordinate: latest.coordinate, observation: latest }]
    : data.map((point) => ({ ...point, x: point.time }));
  const selected = observed.find((point) => point.key === pickedKey) ?? latest;
  const selectedX = single ? 0.5 : selected.time;

  const low = observed.reduce((a, b) => (a.coordinate <= b.coordinate ? a : b));
  const high = observed.reduce((a, b) => (a.coordinate >= b.coordinate ? a : b));
  const flat = low.coordinate === high.coordinate;
  const yTicks = flat ? [low.coordinate] : [0, FULL];
  const yLabels = new Map(flat ? [[low.coordinate, axisMoney(low.money)]] : [[0, axisMoney(low.money)], [FULL, axisMoney(high.money)]]);
  const yWidth = Math.min(104, 10 + 6.4 * Math.max(...[...yLabels.values()].map((label) => label.length)));

  const pick = (state) => {
    const row = plotted[Number(state?.activeTooltipIndex ?? state?.activeIndex)];
    const observation = row?.observation ?? row;
    if (observation?.money) setPickedKey(observation.key);
  };

  return (
    <div className="inv-evo">
      <dl className="inv-evo__reading" aria-live="polite">
        <div>
          <dt className="visually-hidden">Data</dt>
          <dd className="inv-evo__reading-date">{selected.period}</dd>
        </div>
        <div>
          <dt className="visually-hidden">Saldo registrado</dt>
          <dd><Money size="value" formatted={formatMoney(selected.money)} /></dd>
        </div>
      </dl>
      <div className="inv-evo__chart" aria-hidden="true">
        <ResponsiveContainer width="100%" height={196}>
          <AreaChart data={plotted} margin={{ top: 10, right: 12, left: 0, bottom: 0 }} onClick={pick}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={CHART_COLORS.neutral} stopOpacity={0.3} />
                <stop offset="100%" stopColor={CHART_COLORS.neutral} stopOpacity={0} />
              </linearGradient>
            </defs>
            <XAxis dataKey="x" type="number" scale={single ? "linear" : "time"} domain={single ? [0, 1] : ["dataMin", "dataMax"]}
              ticks={single ? [0.5] : times.length <= 4 ? times : undefined} tickFormatter={single ? () => tickDate(latest.time) : tickDate}
              axisLine={false} tickLine={false} minTickGap={36} padding={{ left: 4, right: 8 }}
              tick={{ fontSize: 11, fill: "var(--color-text-tertiary)" }} />
            <YAxis domain={[-60000, FULL + 60000]} ticks={yTicks} tickFormatter={(value) => yLabels.get(value) ?? ""}
              axisLine={false} tickLine={false} width={yWidth} tick={{ fontSize: 11, fill: "var(--color-text-tertiary)" }} />
            <Tooltip trigger="click" content={() => null} cursor={false} />
            <ReferenceLine x={selectedX} stroke={CHART_COLORS.label} strokeDasharray="3 3" />
            <Area type="monotone" dataKey="coordinate" stroke={CHART_COLORS.neutral} strokeWidth={2} fill={`url(#${gradientId})`}
              connectNulls={false} dot={false} activeDot={false} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      {single && <p className="inv-observed__note">Só há uma posição registrada; a variação aparece a partir da próxima.</p>}
    </div>
  );
}

export function BalanceHistory({ points, children }) {
  const rows = points.filter((point) => point.money).reverse();
  if (!rows.length) return children;
  return (
    <RowGroup title="Histórico de saldos" surface className="inv-evo__history">
      <RowList>
        {rows.map((point) => (
          <ListRow key={point.key} title={point.period} value={<Money formatted={formatMoney(point.money)} />} />
        ))}
      </RowList>
      {children}
    </RowGroup>
  );
}
