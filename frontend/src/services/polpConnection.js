import { getIntegrationStatus, requestIntegrationStatusCheck } from "../api/polp.js";

// Mesmo nome usado por clearLocalDataFor (utils/authToken.js).
const PENDING_KEY = "pendingPolpIntegrationId";
export const BANK_CONNECTIONS_CHANGED = "cf:bank-connections-changed";
export const FAILED_AUTHORIZATION_STATUSES = ["login_error", "outdated", "revoked"];

function announceChange() {
  window.dispatchEvent(new Event(BANK_CONNECTIONS_CHANGED));
}

const POLL_MAX_ATTEMPTS = 100;
const POLL_INTERVAL_MS = 3000;
const RETURN_CHECK_GAP_MS = 2000;

export function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function getPendingIntegrationId() {
  return localStorage.getItem(PENDING_KEY);
}

export function setPendingIntegrationId(integrationId) {
  localStorage.setItem(PENDING_KEY, integrationId);
}

function clearPendingIntegrationId() {
  localStorage.removeItem(PENDING_KEY);
}

export function isAuthorised(status) {
  return status?.authorised === true || ["syncing", "active", "sync_failed"].includes(status?.status);
}

// O status lido aqui é o do nosso banco; a Polp só é consultada quando o usuário volta para esta aba
// (o backend limita a frequência por consentimento). Termina na autorização, sem esperar a importação.
// Retorna "authorised" | "login_error" | "timeout" | "cancelled".
export async function watchPolpConnection(integrationId, { isCancelled = () => false, onStatus = () => {} } = {}) {
  let lastCheck = 0;
  const onReturn = () => {
    if (document.visibilityState !== "visible" || Date.now() - lastCheck < RETURN_CHECK_GAP_MS) return;
    lastCheck = Date.now();
    requestIntegrationStatusCheck(integrationId).then(onStatus).catch(() => {});
  };
  window.addEventListener("focus", onReturn);
  document.addEventListener("visibilitychange", onReturn);

  try {
    for (let attempt = 0; attempt < POLL_MAX_ATTEMPTS && !isCancelled(); attempt++) {
      try {
        const status = await getIntegrationStatus(integrationId);
        onStatus(status);

        if (isAuthorised(status)) {
          clearPendingIntegrationId();
          announceChange();
          return "authorised";
        }

        if (FAILED_AUTHORIZATION_STATUSES.includes(status?.status)) {
          clearPendingIntegrationId();
          announceChange();
          return "login_error";
        }
      } catch (err) {
        if (err?.status === 404) {
          clearPendingIntegrationId();
          return "login_error";
        }
      }

      await wait(POLL_INTERVAL_MS);
    }
  } finally {
    window.removeEventListener("focus", onReturn);
    document.removeEventListener("visibilitychange", onReturn);
  }

  return isCancelled() ? "cancelled" : "timeout";
}
