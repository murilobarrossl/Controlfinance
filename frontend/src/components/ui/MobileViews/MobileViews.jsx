import usePhoneLayout from "../../../hooks/usePhoneLayout.js";
import Segmented from "../../mobile/Segmented/Segmented.jsx";
import { ChevronDownIcon } from "../icons/FeatureIcons.jsx";
import "./MobileViews.css";

export function ViewSelector({ label, options, value, onChange }) {
  return <Segmented className="view-selector" label={label} options={options} value={value} onChange={onChange} />;
}

export function MobileDisclosure({ label, children }) {
  const phone = usePhoneLayout();
  if (!phone) return children;
  return (
    <details className="mobile-disclosure">
      <summary>{label}<ChevronDownIcon /></summary>
      {children}
    </details>
  );
}
