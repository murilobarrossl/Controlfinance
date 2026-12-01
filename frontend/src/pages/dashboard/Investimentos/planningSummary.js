import { sumMoney } from "../../../utils/importedInvestments.js";

// Enquanto algum vínculo carrega, não há total: um número parcial seria lido como o saldo real.
export function summarize(entries) {
  const ready = entries.filter((entry) => entry.status === "ready");
  const amountsOf = (entry) => (entry.item.amounts ?? []).filter(Boolean);
  return {
    count: entries.length,
    loading: entries.some((entry) => entry.status === "loading"),
    // Item que não pôde ser lido agora: o total ficaria parcial, então não é exibido.
    failed: entries.some((entry) => entry.status === "error"),
    totals: sumMoney(ready.flatMap(amountsOf)),
    withoutAmount: entries.filter((entry) => entry.status !== "error").length - ready.filter((entry) => amountsOf(entry).length).length,
    stale: ready.some((entry) => amountsOf(entry).length && entry.item.currentAmountAvailable === false),
  };
}

export function summaryNote({ count, withoutAmount, stale }, [one, many] = ["investimento", "investimentos"]) {
  const parts = [count === 1 ? `1 ${one}` : `${count} ${many}`];
  if (withoutAmount) parts.push(withoutAmount === 1 ? "1 sem saldo informado" : `${withoutAmount} sem saldo informado`);
  if (stale) parts.push("inclui último saldo informado");
  return parts.join(" · ");
}
