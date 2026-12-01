import { useAccount } from "../../../context/AccountContext.jsx";
import AccountSwitcher from "../../dashboard/AccountSwitcher/AccountSwitcher.jsx";
import ScopeSwitcher from "../../dashboard/ScopeSwitcher/ScopeSwitcher.jsx";
import BankLogo from "../../ui/BankLogo/BankLogo.jsx";
import Skeleton from "../../ui/Skeleton/Skeleton.jsx";
import { LandmarkIcon } from "../../ui/icons/FeatureIcons.jsx";
import "./BankSwitcher.css";

const SKELETON = { width: "3.625rem", height: "2.5rem" };

function useBankTrigger(scope) {
  const { accounts, connections, connectors } = useAccount();
  const account = scope?.accountId ? accounts.find((a) => a.id === scope.accountId) : null;
  const connection = scope?.connectionId ? connections.find((c) => c.id === scope.connectionId) : null;
  const institutionId = account?.bankCode ?? connection?.institutionId;
  const connector = institutionId ? connectors.find((c) => c.id === institutionId) : null;
  const bank = connector?.name ?? connection?.institutionName ?? scope?.name ?? "";
  const detail = scope?.accountId && scope.name !== bank ? scope.name : null;
  const label = [bank || scope?.label, detail, scope?.maskedNumber].filter(Boolean).join(" ");
  const trigger = scope?.connectionId || scope?.accountId ? (
    <BankLogo name={bank} logoUrl={connector?.logoUrl} color={connector?.color ?? scope?.color} size={32} />
  ) : (
    <span className="m-bank-switcher__all" aria-hidden="true">
      <LandmarkIcon />
    </span>
  );
  return { trigger, triggerLabel: `Seleção: ${label}. Trocar banco` };
}

function AccountBankSwitcher() {
  const { effectiveScope, effectiveConnectionScope } = useAccount();
  const { trigger, triggerLabel } = useBankTrigger(effectiveScope ?? effectiveConnectionScope);
  return <ScopeSwitcher compactAccount trigger={trigger} triggerLabel={triggerLabel} skeleton={SKELETON} />;
}

function ConnectionBankSwitcher() {
  const { connections, connectionsStatus, connectionScopeGroups, effectiveConnectionScope, setSelectedConnection } = useAccount();
  const { trigger, triggerLabel } = useBankTrigger(effectiveConnectionScope);
  if (connectionsStatus === "loading" && connections.length === 0) return <Skeleton width={SKELETON.width} height={SKELETON.height} />;
  if (connections.length === 0) return null;
  return (
    <AccountSwitcher
      groups={connectionScopeGroups}
      activeScope={effectiveConnectionScope}
      onSelect={setSelectedConnection}
      trigger={trigger}
      triggerLabel={triggerLabel}
    />
  );
}

export default function BankSwitcher({ source = "account" }) {
  return (
    <div className="m-bank-switcher">
      {source === "connection" ? <ConnectionBankSwitcher /> : <AccountBankSwitcher />}
    </div>
  );
}
