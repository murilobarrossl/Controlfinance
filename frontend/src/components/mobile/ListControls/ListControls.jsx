import Skeleton from "../../ui/Skeleton/Skeleton.jsx";
import { ChevronDownIcon, CloseIcon, SearchIcon } from "../../ui/icons/FeatureIcons.jsx";
import "./ListControls.css";

function FilterIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

export function SearchField({ value, onChange, label, placeholder = "Buscar" }) {
  return (
    <div className="m-search">
      <SearchIcon />
      <input
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        placeholder={placeholder}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button type="button" className="m-search__clear" onClick={() => onChange("")} aria-label="Limpar busca">
          <CloseIcon />
        </button>
      )}
    </div>
  );
}

export function FilterButton({ activeCount = 0, label, onClick }) {
  return (
    <button
      type="button"
      className="m-filter-button"
      onClick={onClick}
      aria-haspopup="dialog"
      aria-label={activeCount ? `${label}, ${activeCount} ${activeCount === 1 ? "ativo" : "ativos"}` : label}
    >
      <FilterIcon />
      {activeCount > 0 && <span className="m-filter-button__dot" aria-hidden="true" />}
    </button>
  );
}

export function FilterChip({ label, onClear }) {
  return (
    <button type="button" className="m-filter-chip" onClick={onClear} aria-label={`Remover ${label}`}>
      {label}
      <CloseIcon />
    </button>
  );
}

export function FilterChips({ chips }) {
  if (chips.length === 0) return null;
  return (
    <div className="m-filter-chips">
      {chips.map((chip) => <FilterChip key={chip.key} label={chip.label} onClear={chip.clear} />)}
    </div>
  );
}

export function OptionList({ labelledBy, label, options, value, onChange }) {
  return (
    <ul className="m-option-list" role="radiogroup" aria-labelledby={labelledBy} aria-label={labelledBy ? undefined : label}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <li key={option.value || "all"}>
            <button
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={option.disabled}
              className="m-option-list__option"
              onClick={() => onChange(option.value)}
            >
              <span>{option.label}</span>
              {selected && <CheckIcon />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function ListPager({ label, page, totalPages, totalCount, countLabel, loading = false, disabled = false, onChange }) {
  return (
    <nav className="m-pager" aria-label={label}>
      <span className="m-pager__count">
        {loading ? <Skeleton width="2rem" height="0.85rem" /> : totalCount} {countLabel}
      </span>
      <div className="m-pager__controls">
        <button type="button" className="m-pager__button m-pager__button--prev" onClick={() => onChange(Math.max(1, page - 1))} disabled={disabled || page <= 1} aria-label="Página anterior">
          <ChevronDownIcon />
        </button>
        <span className="m-pager__page" aria-live="polite">
          {page} de {loading ? <Skeleton width="1.25rem" height="0.85rem" /> : totalPages}
        </span>
        <button
          type="button"
          className="m-pager__button m-pager__button--next"
          onClick={() => onChange(Math.min(totalPages, page + 1))}
          disabled={disabled || loading || page >= totalPages}
          aria-label="Próxima página"
        >
          <ChevronDownIcon />
        </button>
      </div>
    </nav>
  );
}
