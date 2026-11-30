import { apiFetch } from "./client.js";

export const lookupPostalCode = async (postalCode, { signal } = {}) =>
  apiFetch("/address/postal-code-lookup", { method: "POST", body: JSON.stringify({ postalCode }), signal });

export const getMyAddress = async ({ signal } = {}) => apiFetch("/account/address", { signal });

export const updateMyAddress = async (address) =>
  apiFetch("/account/address", { method: "PUT", body: JSON.stringify(address) });
