import Money from "../Money/Money.jsx";
import { TrendUpIcon, TrendDownIcon } from "../../ui/icons/FeatureIcons.jsx";
import "./ValueBlock.css";

export default function ValueBlock({ label, value, formatted, size = "hero", tone = "default", sign = "negative", loading = false, trend, meta, className = "", children }) {
  return (
    <dl className={["value-block", `value-block--${size}`, className].filter(Boolean).join(" ")}>
      <dt className="value-block__label">{label}</dt>
      <dd className="value-block__value">
        {children ?? <Money value={value} formatted={formatted} size={size} tone={tone} sign={sign} loading={loading} />}
      </dd>
      {trend && !loading && (
        <dd className={`value-block__trend value-block__trend--${trend.tone}`}>
          <span aria-hidden="true">{trend.direction === "up" ? <TrendUpIcon /> : <TrendDownIcon />}</span>
          {trend.text}
        </dd>
      )}
      {meta && <dd className="value-block__meta">{meta}</dd>}
    </dl>
  );
}
