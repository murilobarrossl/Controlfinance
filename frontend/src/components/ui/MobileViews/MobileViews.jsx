import usePhoneLayout from "../../../hooks/usePhoneLayout.js";
import { ChevronDownIcon } from "../icons/FeatureIcons.jsx";
import "./MobileViews.css";

export function ViewSelector({ label, options, value, onChange }) {
  return (
    <div className="view-selector" role="group" aria-label={label}>
      {options.map((option) => (
        <button type="button" key={option} aria-pressed={option === value} onClick={() => onChange(option)}>
          {option}
        </button>
      ))}
    </div>
  );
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
