import "./PageHeader.css";

export default function PageHeader({ title, status, actions, children }) {
  return (
    <header className="m-page-header">
      <div className="m-page-header__row">
        <h1 className="m-page-header__title">{title}</h1>
        {actions && <div className="m-page-header__actions">{actions}</div>}
      </div>
      {status && <div className="m-page-header__status">{status}</div>}
      {children && <div className="m-page-header__controls">{children}</div>}
    </header>
  );
}

export function SectionHeader({ id, title, action, level = 2 }) {
  const Heading = level === 3 ? "h3" : "h2";
  return (
    <div className="m-section-header">
      <Heading id={id} className="m-section-header__title">{title}</Heading>
      {action && <div className="m-section-header__action">{action}</div>}
    </div>
  );
}
