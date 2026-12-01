import { useId } from "react";
import { Link } from "react-router";
import Skeleton from "../../ui/Skeleton/Skeleton.jsx";
import { SectionHeader } from "../PageHeader/PageHeader.jsx";
import "./ListRow.css";

export function RowGroup({ title, action, level = 2, surface = false, children, className = "" }) {
  const titleId = useId();
  const classes = ["row-group", surface && "row-group--surface", className].filter(Boolean).join(" ");
  return (
    <section className={classes} aria-labelledby={title ? titleId : undefined}>
      {title && <SectionHeader id={titleId} title={title} action={action} level={level} />}
      {children}
    </section>
  );
}

export function RowList({ dense = false, children }) {
  return <ul className={`row-group__list${dense ? " row-group__list--dense" : ""}`}>{children}</ul>;
}

export default function ListRow({ leading, title, subtitle, value, valueMeta, to, state, onClick, label, selected = false }) {
  const content = (
    <>
      {leading && <span className="list-row__leading">{leading}</span>}
      <span className="list-row__text">
        <span className="list-row__title">{title}</span>
        {subtitle && <span className="list-row__subtitle">{subtitle}</span>}
      </span>
      {(value != null || valueMeta) && (
        <span className="list-row__end">
          {value != null && <span className="list-row__value">{value}</span>}
          {valueMeta && <span className="list-row__value-meta">{valueMeta}</span>}
        </span>
      )}
    </>
  );
  const common = { className: `list-row${to || onClick ? " list-row--interactive" : ""}`, "aria-label": label };
  return (
    <li className="list-row-item">
      {to ? (
        <Link {...common} to={to} state={state} onClick={onClick} aria-current={selected ? "true" : undefined}>{content}</Link>
      ) : onClick ? (
        <button {...common} type="button" onClick={onClick} aria-pressed={selected || undefined}>{content}</button>
      ) : (
        <div className={common.className}>{content}</div>
      )}
    </li>
  );
}

export function ListRowSkeleton({ count = 4, leading = true, dense = false }) {
  return (
    <ul className={`row-group__list${dense ? " row-group__list--dense" : ""}`} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="list-row-item">
          <div className="list-row">
            {leading && <span className="list-row__leading"><Skeleton width="2.25rem" height="2.25rem" className="skeleton--round" /></span>}
            <span className="list-row__text">
              <Skeleton width="60%" height="0.95rem" />
              <Skeleton width="38%" height="0.8rem" />
            </span>
            <span className="list-row__end"><Skeleton width="4.5rem" height="0.95rem" /></span>
          </div>
        </li>
      ))}
    </ul>
  );
}
