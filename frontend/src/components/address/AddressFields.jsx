import { createRef, useRef } from "react";
import usePostalCodeLookup from "../../hooks/usePostalCodeLookup.js";
import { ADDRESS_FIELDS, ADDRESS_LIMITS, CEP_MASK, STATES, cepDigits, formatCep } from "../../utils/address.js";
import "./AddressFields.css";

export function useAddressFieldRefs() {
  const refs = useRef(null);
  if (refs.current === null) refs.current = Object.fromEntries(ADDRESS_FIELDS.map((field) => [field, createRef()]));
  return refs.current;
}

const NO_CLASSES = {};

export default function AddressFields({
  idPrefix,
  value,
  onChange,
  refs,
  classes = NO_CLASSES,
  fieldProps = () => ({}),
  disabled = false,
  onLookupChange,
}) {
  const { status, message, lookup, markIncomplete } = usePostalCodeLookup((found) => {
    onChange((current) => ({
      ...current,
      street: found.street || current.street,
      district: found.district || current.district,
      city: found.city || current.city,
      state: found.state || current.state,
    }));
    onLookupChange?.();
    requestAnimationFrame(() => (found.street ? refs?.number : refs?.street)?.current?.focus());
  });

  function setField(field, fieldValue) {
    onChange((current) => ({ ...current, [field]: fieldValue }));
  }

  function handlePostalCode(e) {
    const masked = formatCep(e.target.value, value.postalCode);
    setField("postalCode", masked);
    onLookupChange?.();
    lookup(cepDigits(masked));
  }

  const statusId = `${idPrefix}-cep-status`;
  const noticeId = `${idPrefix}-cep-notice`;
  const field = (wide) => `address-fields__field address-fields__field--${wide} ${classes.field ?? ""}`;
  const input = classes.input ?? "";
  const label = classes.label ?? "";

  function describedBy(props, extra) {
    const ids = [props["aria-describedby"], extra].filter(Boolean).join(" ");
    return ids || undefined;
  }

  const cepProps = fieldProps("postalCode");

  return (
    <div className="address-fields">
      <div className={field("cep")}>
        <label htmlFor={`${idPrefix}-cep`} className={label}>CEP</label>
        <input
          ref={refs?.postalCode}
          id={`${idPrefix}-cep`}
          name="postal-code"
          type="text"
          inputMode="numeric"
          autoComplete="postal-code"
          maxLength={CEP_MASK.length}
          placeholder="00000-000"
          className={input}
          value={value.postalCode}
          onChange={handlePostalCode}
          onBlur={() => markIncomplete(cepDigits(value.postalCode))}
          disabled={disabled}
          required
          {...cepProps}
          aria-describedby={describedBy(cepProps, [noticeId, message ? statusId : null].filter(Boolean).join(" "))}
        />
        <span id={noticeId} className={`address-fields__notice ${classes.hint ?? ""}`}>
          O CEP é consultado no ViaCEP para preencher o endereço.
        </span>
        <span id={statusId} className={`address-fields__status ${classes.hint ?? ""}`} role="status" aria-live="polite">
          {message}
        </span>
      </div>

      <div className={field("full")}>
        <label htmlFor={`${idPrefix}-street`} className={label}>Rua/Logradouro</label>
        <input
          ref={refs?.street}
          id={`${idPrefix}-street`}
          name="street-address"
          type="text"
          autoComplete="address-line1"
          maxLength={ADDRESS_LIMITS.street}
          className={input}
          value={value.street}
          onChange={(e) => setField("street", e.target.value)}
          disabled={disabled || status === "loading"}
          required
          {...fieldProps("street")}
        />
      </div>

      <div className={field("number")}>
        <label htmlFor={`${idPrefix}-number`} className={label}>Número</label>
        <input
          ref={refs?.number}
          id={`${idPrefix}-number`}
          name="address-number"
          type="text"
          autoComplete="off"
          maxLength={ADDRESS_LIMITS.number}
          className={input}
          value={value.number}
          onChange={(e) => setField("number", e.target.value)}
          disabled={disabled}
          required
          {...fieldProps("number")}
        />
      </div>

      <div className={field("complement")}>
        <label htmlFor={`${idPrefix}-complement`} className={label}>Complemento (opcional)</label>
        <input
          ref={refs?.complement}
          id={`${idPrefix}-complement`}
          name="address-complement"
          type="text"
          autoComplete="address-line2"
          maxLength={ADDRESS_LIMITS.complement}
          className={input}
          value={value.complement}
          onChange={(e) => setField("complement", e.target.value)}
          disabled={disabled}
          {...fieldProps("complement")}
        />
      </div>

      <div className={field("full")}>
        <label htmlFor={`${idPrefix}-district`} className={label}>Bairro</label>
        <input
          ref={refs?.district}
          id={`${idPrefix}-district`}
          name="address-district"
          type="text"
          autoComplete="address-level3"
          maxLength={ADDRESS_LIMITS.district}
          className={input}
          value={value.district}
          onChange={(e) => setField("district", e.target.value)}
          disabled={disabled || status === "loading"}
          required
          {...fieldProps("district")}
        />
      </div>

      <div className={field("city")}>
        <label htmlFor={`${idPrefix}-city`} className={label}>Cidade</label>
        <input
          ref={refs?.city}
          id={`${idPrefix}-city`}
          name="address-city"
          type="text"
          autoComplete="address-level2"
          maxLength={ADDRESS_LIMITS.city}
          className={input}
          value={value.city}
          onChange={(e) => setField("city", e.target.value)}
          disabled={disabled || status === "loading"}
          required
          {...fieldProps("city")}
        />
      </div>

      <div className={field("state")}>
        <label htmlFor={`${idPrefix}-state`} className={label}>Estado (UF)</label>
        <select
          ref={refs?.state}
          id={`${idPrefix}-state`}
          name="address-state"
          autoComplete="address-level1"
          className={`address-fields__select ${input}`}
          value={value.state}
          onChange={(e) => setField("state", e.target.value)}
          disabled={disabled || status === "loading"}
          required
          {...fieldProps("state")}
        >
          <option value="">UF</option>
          {STATES.map((uf) => <option key={uf} value={uf}>{uf}</option>)}
        </select>
      </div>
    </div>
  );
}
