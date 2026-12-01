// Datas digitadas no padrão brasileiro (dd/mm/aaaa) e guardadas como "AAAA-MM-DD", o formato que o
// backend recebe (DateOnly). Converte pela string, sem new Date(): meia-noite UTC vira o dia
// anterior no fuso do Brasil.

export function isoToBr(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return "";
  const [year, month, day] = iso.slice(0, 10).split("-");
  return `${day}/${month}/${year}`;
}

// "AAAA-MM-DD" de uma data completa e que existe no calendário (31/02 não passa), ou null.
export function brToIso(text) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text ?? "");
  if (!match) return null;
  const [, day, month, year] = match.map(Number);
  if (year < 1900 || month < 1 || month > 12 || day < 1) return null;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > daysInMonth) return null;
  return `${match[3]}-${match[2]}-${match[1]}`;
}

export function localIsoDate(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function todayIso() {
  return localIsoDate(new Date());
}

const SHORT_DAY = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", timeZone: "UTC" });
const WEEKDAY = new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: "UTC" });

export function dayLabel(dateStr) {
  const key = dateStr.slice(0, 10);
  const now = new Date();
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const date = new Date(`${key}T00:00:00Z`);
  const year = key.slice(0, 4) !== String(now.getFullYear()) ? ` ${key.slice(0, 4)}` : "";
  const short = `${SHORT_DAY.format(date).replace(".", "").replace(" de ", " ")}${year}`;
  if (key === localIsoDate(now)) return { name: "Hoje", date: short };
  if (key === localIsoDate(yesterday)) return { name: "Ontem", date: short };
  const weekday = WEEKDAY.format(date).replace(".", "");
  return { name: weekday.charAt(0).toUpperCase() + weekday.slice(1), date: short };
}
