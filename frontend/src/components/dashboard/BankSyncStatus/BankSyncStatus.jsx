import { useAccount } from "../../../context/AccountContext.jsx";
import { useRefreshFailures } from "../../../hooks/useRefreshFailure.js";
import "./BankSyncStatus.css";

const LABELS = {
  failed: "Falha ao sincronizar",
  refreshFailed: "Falha ao atualizar",
  delayed: "Sincronização atrasada",
  authorization: "Aguardando autorização no banco",
  checking: "Confirmando os dados com o banco",
  syncing: "Sincronizando dados bancários…",
};

export default function BankSyncStatus({ state = null }) {
  const { bankStatus, bankSyncFailed, bankSyncDelayed, bankReadFailed } = useAccount();
  const refreshFailed = useRefreshFailures();
  const syncing = bankStatus === "syncing";
  const shown = bankSyncFailed ? "failed"
    : bankReadFailed || refreshFailed ? "refreshFailed"
    : bankSyncDelayed || state === "delayed" ? "delayed"
    : state === "authorization" ? "authorization"
    : syncing || state === "syncing" ? "syncing"
    : state === "checking" ? "checking"
    : null;
  if (!shown) return null;
  const active = shown === "syncing" || shown === "checking";
  return (
    <span className={`bank-sync-status bank-sync-status--${active ? "active" : "static"}`} role="status">
      {active && <span className="bank-sync-status__dot" aria-hidden="true" />}
      {LABELS[shown]}
    </span>
  );
}
