import "./Segmented.css";

export default function Segmented({ label, options, value, onChange, className = "" }) {
  const items = options.map((option) => (typeof option === "string" ? { value: option, label: option } : option));
  const index = items.findIndex((item) => item.value === value);
  return (
    <div
      className={["segmented", className].filter(Boolean).join(" ")}
      role="group"
      aria-label={label}
      data-selected={index >= 0 || undefined}
      style={{ "--segmented-count": items.length, "--segmented-index": Math.max(0, index) }}
    >
      <span className="segmented__thumb" aria-hidden="true" />
      {items.map((item) => (
        <button
          type="button"
          key={item.value}
          className="segmented__option"
          aria-pressed={item.value === value}
          onClick={() => onChange(item.value)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
