const SEPARATOR = "␞";

export function refreshKeyOf(view, refresh) {
  return `${view}${SEPARATOR}${refresh}`;
}

function viewOf(key) {
  return typeof key === "string" ? key.split(SEPARATOR)[0] : undefined;
}

export function sameView(a, b) {
  const view = viewOf(a);
  return view !== undefined && view === viewOf(b);
}

// Uma atualização (sync concluído, saldo atualizado) mantém o resultado anterior da mesma seleção na tela
// até o novo chegar; trocar banco, período, filtro ou página nunca reaproveita o resultado de outra seleção.
export function currentResult(result, key) {
  return result && sameView(result.key, key) ? result : null;
}

export function failedRefresh(prev, failure) {
  return prev && !prev.error && !prev.failed && sameView(prev.key, failure.key) ? { ...prev, refreshError: true } : failure;
}

export function resultFailed(result) {
  return Boolean(result?.refreshError || result?.error || result?.failed);
}
