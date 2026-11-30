import { useAccount } from "../context/AccountContext.jsx";

export default function useBankSync() {
  const { bankStatus, scopeKey, bankSyncDelayed } = useAccount();
  const syncing = bankStatus === "syncing";
  const delayed = !syncing && bankSyncDelayed;
  return { syncing, delayed, pending: syncing || bankSyncDelayed, awaiting: !scopeKey && (syncing || bankStatus === "loading") };
}
