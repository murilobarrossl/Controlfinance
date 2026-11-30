import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { lookupPostalCode } from "../api/address.js";
import { isAbortError } from "../api/client.js";

const results = new Map();

export const LOOKUP_MESSAGES = {
  loading: "Buscando endereço...",
  invalid: "CEP inválido. Informe os 8 dígitos do CEP.",
  notFound: "CEP não encontrado. Confira o número ou preencha o endereço manualmente.",
  rateLimited: "Muitas consultas de CEP em pouco tempo. Preencha o endereço manualmente.",
  unavailable: "Não foi possível consultar o CEP agora. Preencha o endereço manualmente.",
};

export default function usePostalCodeLookup(onFound) {
  const [status, setStatus] = useState("idle");
  const lastDigits = useRef("");
  const controller = useRef(null);
  const onFoundRef = useRef(onFound);

  useLayoutEffect(() => {
    onFoundRef.current = onFound;
  });

  useEffect(() => () => controller.current?.abort(), []);

  const lookup = useCallback(async (digits) => {
    if (digits.length !== 8) {
      controller.current?.abort();
      lastDigits.current = "";
      setStatus("idle");
      return;
    }
    if (digits === lastDigits.current) return;
    lastDigits.current = digits;
    controller.current?.abort();

    if (digits === "00000000") {
      setStatus("invalid");
      return;
    }

    if (results.has(digits)) {
      const cached = results.get(digits);
      setStatus(cached ? "idle" : "notFound");
      if (cached) onFoundRef.current(cached);
      return;
    }

    const current = new AbortController();
    controller.current = current;
    setStatus("loading");
    try {
      const data = await lookupPostalCode(digits, { signal: current.signal });
      results.set(digits, data);
      setStatus("idle");
      onFoundRef.current(data);
    } catch (err) {
      if (isAbortError(err) || current.signal.aborted) return;
      if (err.status === 404) results.set(digits, null);
      lastDigits.current = err.status === 404 || err.status === 400 ? digits : "";
      setStatus(err.status === 404 ? "notFound" : err.status === 400 ? "invalid" : err.status === 429 ? "rateLimited" : "unavailable");
    }
  }, []);

  const markIncomplete = useCallback((digits) => {
    if (digits.length > 0 && digits.length < 8) setStatus("invalid");
  }, []);

  return { status, message: LOOKUP_MESSAGES[status] ?? "", lookup, markIncomplete };
}
