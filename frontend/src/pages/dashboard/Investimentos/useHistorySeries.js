import { useEffect, useMemo, useRef, useState } from "react";
import { investmentHistorySeries } from "../../../api/investments.js";
import { isAbortError } from "../../../api/client.js";
import { moneyField } from "../../../utils/importedInvestments.js";
import { historyPoints } from "../../../utils/investmentHistory.js";

const BATCH = 50;

function primaryField(item) {
  if (item.reserved) return "available_amount";
  return !moneyField(item.document, "gross_amount", true) && moneyField(item.document, "net_amount", true) ? "net_amount" : "gross_amount";
}

// Mesma regra do gráfico do detalhe. Numa série cortada, a data mais antiga pode ter versões fora do corte,
// então sai: todo ponto exibido é igual ao do detalhe.
function seriesPoints(item, entry) {
  const all = historyPoints(entry.rows, item.reserved, primaryField(item));
  const currency = [...all].reverse().find((point) => point.money)?.money.currency;
  const points = all.map((point) => ({ ...point, money: point.money?.currency === currency ? point.money : null }));
  const shown = entry.truncated ? points.slice(1) : points;
  return new Set(shown.filter((point) => point.money).map((point) => point.time)).size >= 2 ? shown : null;
}

export default function useHistorySeries(items, refreshKey) {
  const [entries, setEntries] = useState({});
  const latest = useRef(entries);
  useEffect(() => { latest.current = entries; }, [entries]);
  const wanted = useMemo(() => [...new Set(items.map((item) => item.key))].sort().join("|"), [items]);

  useEffect(() => {
    const keys = wanted ? wanted.split("|").filter((key) => latest.current[key]?.refreshKey !== refreshKey) : [];
    if (!keys.length) return undefined;
    const controller = new AbortController();
    (async () => {
      for (let i = 0; i < keys.length && !controller.signal.aborted; i += BATCH) {
        const batch = keys.slice(i, i + BATCH);
        const ids = (kind) => batch.filter((key) => key.startsWith(kind + ":")).map((key) => key.slice(kind.length + 1));
        try {
          const result = await investmentHistorySeries(ids("investment"), ids("reserved"), controller.signal);
          const rows = new Map([
            ...(result.investments ?? []).map((row) => ["investment:" + row.id, row]),
            ...(result.reserves ?? []).map((row) => ["reserved:" + row.id, row]),
          ]);
          if (controller.signal.aborted) return;
          setEntries((prev) => ({ ...prev, ...Object.fromEntries(batch.map((key) => {
            const row = rows.get(key);
            return [key, { refreshKey, rows: Array.isArray(row?.data) ? row.data : [], truncated: Boolean(row?.truncated) }];
          })) }));
        } catch (error) {
          if (isAbortError(error) || controller.signal.aborted) return;
          setEntries((prev) => ({ ...prev, ...Object.fromEntries(batch.map((key) => [key,
            prev[key]?.rows ? { ...prev[key], refreshKey } : { refreshKey, rows: null }])) }));
        }
      }
    })();
    return () => controller.abort();
  }, [wanted, refreshKey]);

  return useMemo(() => {
    const series = new Map();
    for (const item of items) {
      const entry = entries[item.key];
      series.set(item.key, !entry ? { status: "loading" } : entry.rows ? { status: "ready", points: seriesPoints(item, entry) } : { status: "unavailable" });
    }
    return series;
  }, [items, entries]);
}
