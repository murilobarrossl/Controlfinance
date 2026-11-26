import "./DashboardPanel.css";

export default function DashboardPanel({ title, action, children, className = "", hidden = false }) {
  return (
    <section hidden={hidden} className={`dashboard-panel ${className}`}>
      {(title || action) && (
        <header className="dashboard-panel__header">
          {title && <h2 className="dashboard-panel__title">{title}</h2>}
          {action}
        </header>
      )}
      {children}
    </section>
  );
}
