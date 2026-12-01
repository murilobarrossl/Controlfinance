import "./RowLogo.css";

export default function RowLogo({ children, className = "" }) {
  return <span className={["m-row-logo", className].filter(Boolean).join(" ")} aria-hidden="true">{children}</span>;
}
