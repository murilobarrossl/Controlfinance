import { apiFetch } from "./client.js";

// document: CPF/CNPJ digitado na tela de conexão. Vai direto pra Polp (que exige o documento
// do titular pra criar a integração) e não é guardado nem no navegador nem no backend.
// consentVersion: versão do aviso de conexão que a pessoa confirmou (ver legal/versions.js).
// operatorDocument: CPF de quem opera a conta, só em conexão de empresa (CNPJ); a Polp exige. Mesmo
// tratamento do document: vai direto pra Polp e não é guardado.
export const createIntegration = async (connectorId, document, consentVersion, operatorDocument) =>
  apiFetch("/polp/integrations", {
    method: "POST",
    body: JSON.stringify({ connectorId, document, consentVersion, operatorDocument: operatorDocument || null }),
  });

// Desconecta um banco: apaga do Control Finance tudo que veio dessa conexão e revoga o
// consentimento na Polp. Devolve { localDataDeleted, providerDeletion: "requested" | "pending" }.
export const disconnectIntegration = async (localIntegrationId) =>
  apiFetch(`/polp/integrations/${localIntegrationId}`, { method: "DELETE" });

export const getIntegrations = async ({ signal } = {}) =>
  apiFetch("/polp/integrations", { signal });

// Actual consent-backed connections, including banks with no imported accounts yet.
// Reuses the authenticated read endpoint; this never starts bank authorization or sync.
export const getBankConnections = ({ cursor, signal } = {}) =>
  apiFetch(`/investments/connections${cursor ? `?${new URLSearchParams({ cursor })}` : ""}`, { signal });

export const getIntegrationStatus = async (integrationId) =>
  apiFetch(`/polp/integrations/${integrationId}`);

export const requestIntegrationStatusCheck = async (integrationId) =>
  apiFetch(`/polp/integrations/${integrationId}/status-check`, { method: "POST" });

export const resumeIntegrationAuthorization = async (integrationId) =>
  apiFetch(`/polp/integrations/${integrationId}/authorization`, { method: "POST" });

// Não existe mais "sincronizar tudo agora": a Polp sincroniza por agenda e avisa o backend por
// webhook. A única consulta na hora que sobrou é o saldo, a pedido do usuário: aqui de todas as
// contas de uma conexão (limitada pela Polp; devolve 429 com retryAfterSeconds se todas foram
// atualizadas há menos de 1 minuto).
export const syncConnectionBalance = async (localIntegrationId) =>
  apiFetch(`/polp/integrations/${localIntegrationId}/balance-sync`, {
    method: "POST",
  });

export const getConnectors = async ({ signal } = {}) =>
  apiFetch("/polp/connectors", { signal });

