import "./StateBlock.css";

export default function StateBlock({ title, children, action, tone = "neutral", role }) {
  return (
    <div className={`state-block state-block--${tone}`} role={role}>
      <p className="state-block__title">{title}</p>
      {children && <p className="state-block__text">{children}</p>}
      {action && <div className="state-block__action">{action}</div>}
    </div>
  );
}
