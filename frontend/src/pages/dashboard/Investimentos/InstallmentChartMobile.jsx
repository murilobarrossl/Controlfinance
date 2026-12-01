import { useId, useState } from "react";
import { Area, AreaChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CHART_COLORS } from "../../../components/charts/chartTheme.js";
import Money from "../../../components/mobile/Money/Money.jsx";

const SERIES = [
  { key: "amortization", name: "Abate a dívida", tone: "principal", color: CHART_COLORS.neutral },
  { key: "interest", name: "Juros", tone: "interest", color: CHART_COLORS.expense },
];

export default function InstallmentChartMobile({ data, formatAxis }) {
  const id = useId().replace(/:/g, "");
  const [picked, setPicked] = useState(null);
  const index = picked != null && picked < data.length ? picked : 0;
  const selected = data[index];

  const pick = (state) => {
    const next = Number(state?.activeTooltipIndex ?? state?.activeIndex);
    if (Number.isInteger(next) && next >= 0 && next < data.length) setPicked(next);
  };

  return (
    <div className="inst-chart">
      <dl className="inst-chart__reading" aria-live="polite">
        <div className="inst-chart__month">
          <dt className="visually-hidden">Parcela</dt>
          <dd>{selected?.month} parcela</dd>
        </div>
        {SERIES.map((s) => (
          <div key={s.key} className="inst-chart__figure">
            <dt>
              <span className={`inst-chart__key inst-chart__key--${s.tone}`} aria-hidden="true" />
              {s.name}
            </dt>
            <dd><Money value={selected?.[s.key]} size="row" /></dd>
          </div>
        ))}
      </dl>
      <div className="inst-chart__plot" role="img" aria-label="Gráfico da composição de cada parcela entre juros e dívida abatida">
        <ResponsiveContainer width="100%" height={208}>
          <AreaChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} onClick={pick}>
            <defs>
              {SERIES.map((s) => (
                <linearGradient key={s.key} id={`${id}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={s.color} stopOpacity={0.24} />
                  <stop offset="100%" stopColor={s.color} stopOpacity={0.02} />
                </linearGradient>
              ))}
            </defs>
            <XAxis dataKey="month" axisLine={false} tickLine={false} minTickGap={24} interval="preserveStartEnd"
              tick={{ fontSize: 11, fill: "var(--color-text-tertiary)" }} />
            <YAxis axisLine={false} tickLine={false} width={56} tickCount={4} tickFormatter={formatAxis}
              tick={{ fontSize: 11, fill: "var(--color-text-tertiary)" }} />
            <Tooltip trigger="click" content={() => null} cursor={false} />
            {selected && <ReferenceLine x={selected.month} stroke="var(--m-hairline-strong)" />}
            {SERIES.map((s) => (
              <Area key={s.key} type="monotone" stackId="1" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2}
                strokeDasharray={s.tone === "interest" ? "5 5" : undefined} fill={`url(#${id}-${s.key})`}
                dot={false} activeDot={false} isAnimationActive={false} />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
