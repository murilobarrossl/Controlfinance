import { applyMask } from "./masks.js";

export const PHONE_MASK = "(##) #####-####";

const AREA_CODES = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28, 31, 32, 33, 34, 35, 37, 38,
  41, 42, 43, 44, 45, 46, 47, 48, 49, 51, 53, 54, 55, 61, 62, 63, 64, 65, 66, 67, 68, 69,
  71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85, 86, 87, 88, 89, 91, 92, 93, 94, 95, 96, 97, 98, 99,
]);

export const phoneDigits = (value = "") => value.replace(/\D/g, "").slice(0, 11);

export const formatPhone = (value = "", prev = "") => applyMask(phoneDigits(value), PHONE_MASK, phoneDigits(prev));

export function phoneError(value) {
  const digits = phoneDigits(value);
  if (!digits) return null;
  if (digits.length !== 11 || digits[2] !== "9" || !AREA_CODES.has(Number(digits.slice(0, 2))))
    return "Celular inválido. Informe o DDD e os 9 dígitos do número.";
  return null;
}
