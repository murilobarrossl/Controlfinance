import Skeleton from "../../ui/Skeleton/Skeleton.jsx";
import { formatCurrency, roundMoney } from "../../../utils/financeMath.js";
import "./Money.css";

const MINUS = "−";
const LONG_LENGTH = 14;
const SKELETON = {
  hero: { width: "10rem", height: "2.25rem" },
  value: { width: "7rem", height: "1.5rem" },
  row: { width: "4.5rem", height: "1rem" },
};

function prefixFor(value, sign) {
  if (sign === "none" || value === 0) return "";
  if (value < 0) return MINUS;
  return sign === "always" ? "+" : "";
}

export default function Money({ value, formatted, size = "row", tone = "default", sign = "negative", loading = false, className = "" }) {
  if (loading) {
    const { width, height } = SKELETON[size] ?? SKELETON.row;
    return <Skeleton width={width} height={height} className="money-skeleton" />;
  }

  const classes = ["money", `money--${size}`, `money--${tone}`, className].filter(Boolean);
  if (typeof formatted === "string") return <MoneyText text={formatted} classes={classes} />;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return <span className={classes.join(" ")}>—</span>;
  }

  const amount = roundMoney(value);
  return <MoneyText text={formatCurrency(Math.abs(amount))} prefix={prefixFor(amount, sign)} classes={classes} />;
}

function MoneyText({ text, prefix = "", classes }) {
  const comma = text.lastIndexOf(",");
  const whole = comma === -1 ? text : text.slice(0, comma);
  const cents = comma === -1 ? "" : text.slice(comma);
  const long = prefix.length + text.length > LONG_LENGTH;

  return (
    <span className={[...classes, long && "money--long"].filter(Boolean).join(" ")}>
      {prefix && <span className="money__sign">{prefix}</span>}
      <span className="money__whole">{whole}</span>
      {cents && <span className="money__cents">{cents}</span>}
    </span>
  );
}
