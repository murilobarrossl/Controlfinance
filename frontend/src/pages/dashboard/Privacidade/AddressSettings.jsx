import { useEffect, useState } from "react";
import Button from "../../../components/ui/Button/Button.jsx";
import Skeleton from "../../../components/ui/Skeleton/Skeleton.jsx";
import AddressFields, { useAddressFieldRefs } from "../../../components/address/AddressFields.jsx";
import { getMyAddress, updateMyAddress } from "../../../api/address.js";
import { isAbortError } from "../../../api/client.js";
import { addressFieldOfServerError, addressFromServer, addressPayload, addressProblem } from "../../../utils/address.js";

export default function AddressSettings({ active }) {
  const refs = useAddressFieldRefs();
  const [address, setAddress] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null);
  const [invalidField, setInvalidField] = useState(null);
  const needsLoad = active && address === null && !loadError;

  useEffect(() => {
    if (!needsLoad) return undefined;
    const controller = new AbortController();
    getMyAddress({ signal: controller.signal })
      .then((data) => setAddress(addressFromServer(data)))
      .catch((err) => {
        if (!isAbortError(err)) setLoadError(true);
      });
    return () => controller.abort();
  }, [needsLoad]);

  function fail(message, field) {
    setInvalidField(field);
    setStatus({ kind: "error", message });
    if (field) requestAnimationFrame(() => refs[field]?.current?.focus());
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (saving) return;
    setStatus(null);
    setInvalidField(null);

    const problem = addressProblem(address);
    if (problem) {
      fail(problem.message, problem.field);
      return;
    }

    setSaving(true);
    try {
      const saved = await updateMyAddress(addressPayload(address));
      setAddress(addressFromServer(saved));
      setStatus({ kind: "success", message: "Endereço salvo." });
    } catch (err) {
      fail(err.message || "Não foi possível salvar o endereço.", addressFieldOfServerError(err.message));
    } finally {
      setSaving(false);
    }
  }

  if (loadError) {
    return (
      <div className="privacidade__actions">
        <p className="privacidade__text">Não foi possível carregar o endereço.</p>
        <Button as="button" type="button" variant="outline" size="sm" onClick={() => setLoadError(false)}>
          Tentar de novo
        </Button>
      </div>
    );
  }

  if (address === null) return <Skeleton width="100%" height="12rem" />;

  return (
    <form className="privacidade__address" onSubmit={handleSubmit} noValidate aria-busy={saving}>
      <AddressFields
        idPrefix="settings-address"
        value={address}
        onChange={(update) => {
          setAddress(update);
          if (status?.kind === "success") setStatus(null);
        }}
        refs={refs}
        disabled={saving}
        classes={{ field: "privacidade__field", hint: "privacidade__hint" }}
        fieldProps={(field) => ({
          "aria-invalid": invalidField === field ? true : undefined,
          "aria-describedby": invalidField === field ? "settings-address-feedback" : undefined,
        })}
      />
      <div className="privacidade__actions">
        <Button as="button" type="submit" variant="primary" size="sm" disabled={saving}>
          {saving ? "Salvando..." : "Salvar endereço"}
        </Button>
        {status && (
          <span
            id="settings-address-feedback"
            className={status.kind === "error" ? "privacidade__error" : "privacidade__status"}
            role={status.kind === "error" ? "alert" : "status"}
          >
            {status.message}
          </span>
        )}
      </div>
    </form>
  );
}
