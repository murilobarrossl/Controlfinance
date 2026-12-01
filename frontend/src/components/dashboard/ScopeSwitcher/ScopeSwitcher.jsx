import AccountSwitcher from "../AccountSwitcher/AccountSwitcher.jsx";
import Skeleton from "../../ui/Skeleton/Skeleton.jsx";
import { useAuth } from "../../../context/AuthContext.jsx";
import { useAccount } from "../../../context/AccountContext.jsx";
import { isBusinessHolder } from "../../../utils/holder.js";

export default function ScopeSwitcher({ compactAccount = false, skeleton = { width: "12rem", height: "2.5rem" }, trigger, triggerLabel }) {
  const { user } = useAuth();
  const {
    accounts,
    accountsStatus,
    scopeGroups,
    effectiveScope,
    effectiveConnectionScope,
    setSelectedScope,
    disconnectConnection,
    removeManualAccount,
    changeDefaultAccount,
    defaultAccountId,
  } = useAccount();
  const business = isBusinessHolder(user);

  if (accountsStatus === "loading" && accounts.length === 0) return <Skeleton width={skeleton.width} height={skeleton.height} />;

  return (
    <AccountSwitcher
      compactAccount={compactAccount}
      trigger={trigger}
      triggerLabel={triggerLabel}
      groups={scopeGroups}
      activeScope={effectiveScope ?? (scopeGroups.length > 0 && effectiveConnectionScope.connectionId ? effectiveConnectionScope : null)}
      onSelect={setSelectedScope}
      onDisconnect={disconnectConnection}
      onRemoveManual={removeManualAccount}
      onChangeDefault={business ? changeDefaultAccount : undefined}
      caption={business && defaultAccountId && effectiveScope?.accountId === defaultAccountId ? "Conta de pagamentos" : undefined}
    />
  );
}
