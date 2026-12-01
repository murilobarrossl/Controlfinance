import { ChevronDownIcon } from "../../ui/icons/FeatureIcons.jsx";
import "./SummaryCard.css";

export function SummaryGrid({ as: Tag = "dl", className = "", children, ...rest }) {
  return <Tag className={["m-summary", className].filter(Boolean).join(" ")} {...rest}>{children}</Tag>;
}

export default function SummaryCard({ label, children, onOpen }) {
  if (onOpen) {
    return (
      <button type="button" className="m-summary-card m-summary-card--action" onClick={onOpen} aria-haspopup="dialog">
        <span className="m-summary-card__head">
          <span className="m-summary-card__label">{label}</span>
          <ChevronDownIcon />
        </span>
        <span className="m-summary-card__value">{children}</span>
      </button>
    );
  }
  return (
    <div className="m-summary-card">
      <dt className="m-summary-card__label">{label}</dt>
      <dd className="m-summary-card__value">{children}</dd>
    </div>
  );
}
