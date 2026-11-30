import { applyMask } from "./masks.js";

export const CEP_MASK = "#####-###";

export const ADDRESS_LIMITS = { street: 120, number: 20, complement: 60, district: 80, city: 80 };

export const STATES = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA",
  "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
];

export const ADDRESS_FIELDS = ["postalCode", "street", "number", "complement", "district", "city", "state"];

export const EMPTY_ADDRESS = Object.freeze({
  postalCode: "", street: "", number: "", complement: "", district: "", city: "", state: "",
});

export const cepDigits = (value = "") => value.replace(/\D/g, "").slice(0, 8);

export const formatCep = (value = "", prev = "") => applyMask(cepDigits(value), CEP_MASK, cepDigits(prev));

export function addressFromServer(data) {
  const address = { ...EMPTY_ADDRESS };
  for (const field of ADDRESS_FIELDS) address[field] = data?.[field] ?? "";
  address.postalCode = formatCep(address.postalCode);
  return address;
}

const clean = (value = "") => value.replace(/\s+/g, " ").trim();

export function addressPayload(address) {
  return {
    postalCode: cepDigits(address.postalCode),
    street: clean(address.street),
    number: clean(address.number),
    complement: clean(address.complement) || null,
    district: clean(address.district),
    city: clean(address.city),
    state: address.state.trim().toUpperCase(),
  };
}

const REQUIRED = [
  ["street", "Informe a rua/logradouro."],
  ["number", "Informe o número do endereço."],
  ["district", "Informe o bairro."],
  ["city", "Informe a cidade."],
];

const LABELS = { street: "Rua/Logradouro", number: "Número", complement: "Complemento", district: "Bairro", city: "Cidade" };

export function addressProblem(address) {
  const payload = addressPayload(address);
  if (payload.postalCode.length !== 8 || payload.postalCode === "00000000")
    return { field: "postalCode", message: "CEP inválido. Informe os 8 dígitos do CEP." };
  for (const [field, message] of REQUIRED) {
    if (!payload[field]) return { field, message };
  }
  for (const [field, max] of Object.entries(ADDRESS_LIMITS)) {
    if ((payload[field] ?? "").length > max) return { field, message: `${LABELS[field]} deve ter no máximo ${max} caracteres.` };
  }
  if (!payload.state) return { field: "state", message: "Informe o estado (UF)." };
  if (!STATES.includes(payload.state)) return { field: "state", message: "Estado (UF) inválido." };
  return null;
}

export function addressFieldOfServerError(message = "") {
  const text = message.toLowerCase();
  if (/\bcep\b/.test(text)) return "postalCode";
  if (text.includes("logradouro")) return "street";
  if (text.includes("número do endereço")) return "number";
  if (text.includes("complemento")) return "complement";
  if (text.includes("bairro")) return "district";
  if (text.includes("cidade")) return "city";
  if (text.includes("(uf)")) return "state";
  if (text.includes("endereço")) return "postalCode";
  return null;
}
