import { useEffect, useRef, useState } from "react";
import Money from "../../../components/mobile/Money/Money.jsx";
import { formatCurrency } from "../../../utils/financeMath.js";

const CHART_HEIGHT = 132;
const PAD_TOP = 14;
const PAD_BOTTOM = 6;
const SERIES = [
  { key: "Receitas", tone: "income" },
  { key: "Despesas", tone: "expense" },
];

function monotonePath(points) {
  const n = points.length;
  if (n === 1) return `M${points[0].x},${points[0].y}`;
  const slopes = [];
  for (let i = 0; i < n - 1; i++) slopes.push((points[i + 1].y - points[i].y) / (points[i + 1].x - points[i].x));
  const tangents = points.map((_, i) => (i === 0 ? slopes[0] : i === n - 1 ? slopes[n - 2]
    : slopes[i - 1] * slopes[i] <= 0 ? 0 : (slopes[i - 1] + slopes[i]) / 2));
  for (let i = 0; i < n - 1; i++) {
    if (slopes[i] === 0) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
      continue;
    }
    const a = tangents[i] / slopes[i];
    const b = tangents[i + 1] / slopes[i];
    const sum = a * a + b * b;
    if (sum > 9) {
      const k = 3 / Math.sqrt(sum);
      tangents[i] = k * a * slopes[i];
      tangents[i + 1] = k * b * slopes[i];
    }
  }
  let d = `M${points[0].x},${points[0].y}`;
  for (let i = 0; i < n - 1; i++) {
    const third = (points[i + 1].x - points[i].x) / 3;
    d += ` C${points[i].x + third},${points[i].y + tangents[i] * third} ${points[i + 1].x - third},${points[i + 1].y - tangents[i + 1] * third} ${points[i + 1].x},${points[i + 1].y}`;
  }
  return d;
}

function seriesPaths(values, xAt, yAt) {
  const runs = [];
  let run = [];
  values.forEach((value, index) => {
    if (typeof value === "number") run.push({ x: xAt(index), y: yAt(value) });
    else if (run.length) {
      runs.push(run);
      run = [];
    }
  });
  if (run.length) runs.push(run);
  return runs.map(monotonePath).join(" ");
}

function useWidth(ref) {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

export default function MonthlyTrendMobile({ data }) {
  const plotRef = useRef(null);
  const width = useWidth(plotRef);
  const [selectedIndex, setSelectedIndex] = useState(null);
  const index = selectedIndex ?? data.length - 1;
  const selected = data[index];

  const max = Math.max(0, ...data.flatMap((entry) => SERIES.map((s) => entry[s.key] ?? 0)));
  const column = data.length ? width / data.length : 0;
  const xAt = (i) => column * (i + 0.5);
  const yAt = (value) => PAD_TOP + (1 - (max > 0 ? value / max : 0)) * (CHART_HEIGHT - PAD_TOP - PAD_BOTTOM);

  return (
    <div className="dh-trend">
      <dl className="dh-trend__reading" aria-live="polite">
        <div className="dh-trend__month">
          <dt className="visually-hidden">Mês</dt>
          <dd>{selected?.month}</dd>
        </div>
        {SERIES.map((s) => (
          <div key={s.key} className="dh-trend__figure">
            <dt>
              <span className={`dh-trend__key dh-trend__key--${s.tone}`} aria-hidden="true" />
              {s.key}
            </dt>
            <dd><Money value={selected?.[s.key]} size="row" /></dd>
          </div>
        ))}
      </dl>

      <div className="dh-trend__plot" ref={plotRef}>
        {width > 0 && (
          <svg className="dh-trend__svg" width={width} height={CHART_HEIGHT} aria-hidden="true">
            <line className="dh-trend__baseline" x1="0" x2={width} y1={CHART_HEIGHT - 0.5} y2={CHART_HEIGHT - 0.5} />
            <g className="dh-trend__cursor" style={{ transform: `translateX(${xAt(index)}px)` }}>
              <line x1="0" x2="0" y1={PAD_TOP - 8} y2={CHART_HEIGHT} />
            </g>
            {SERIES.map((s) => (
              <path key={s.key} className={`dh-trend__line dh-trend__line--${s.tone}`} d={seriesPaths(data.map((entry) => entry[s.key]), xAt, yAt)} />
            ))}
            {SERIES.map((s) => typeof selected?.[s.key] === "number" && (
              <g key={s.key} className="dh-trend__point" style={{ transform: `translate(${xAt(index)}px, ${yAt(selected[s.key])}px)` }}>
                <circle className={`dh-trend__dot dh-trend__dot--${s.tone}`} r="4" />
              </g>
            ))}
          </svg>
        )}
        <div className="dh-trend__columns" role="group" aria-label="Consultar mês do gráfico" style={{ "--trend-count": data.length }}>
          {data.map((entry, i) => (
            <button
              type="button"
              key={entry.month}
              className="dh-trend__column"
              aria-pressed={i === index}
              aria-label={`${entry.month}: receitas ${formatCurrency(entry.Receitas)}, despesas ${formatCurrency(entry.Despesas)}`}
              onClick={() => setSelectedIndex(i)}
            >
              <span className="dh-trend__label" aria-hidden="true">{entry.month.split("/")[0]}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
