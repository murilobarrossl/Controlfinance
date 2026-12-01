import {
  BagIcon,
  BookIcon,
  CandlestickIcon,
  CarIcon,
  CardIcon,
  DropletIcon,
  HeartPulseIcon,
  HomeIcon,
  LandmarkIcon,
  PlaneIcon,
  TagIcon,
  TaxIcon,
  TicketIcon,
  TransferIcon,
  UtensilsIcon,
  WalletIcon,
  WrenchIcon,
} from "../icons/FeatureIcons.jsx";

export const FALLBACK_CATEGORY_ICON = TagIcon;

const RULES = [
  [TransferIcon, ["transfer", "pix"]],
  [CardIcon, ["fatura", "cartao", "cartoes"]],
  [LandmarkIcon, ["emprestimo", "financiamento", "tarifa", "juros", "banco"]],
  [TaxIcon, ["imposto", "tributo", "taxa", "governo", "doac", "darf"]],
  [CandlestickIcon, ["invest", "aplicac", "poupanc", "reserva", "rendimento"]],
  [WalletIcon, ["salario", "receita", "renda", "pro-labore", "prolabore", "reembolso"]],
  [UtensilsIcon, ["aliment", "restaurante", "mercado", "supermercado", "comida", "refeic", "delivery", "padaria"]],
  [PlaneIcon, ["viage", "hotel", "hospedagem", "passage", "turismo"]],
  [CarIcon, ["transporte", "combustivel", "veiculo", "carro", "uber", "estacionamento", "mobilidade"]],
  [HeartPulseIcon, ["saude", "farmacia", "medic", "hospital", "clinica", "plano de saude", "odonto"]],
  [DropletIcon, ["cuidado", "beleza", "estetica", "higiene"]],
  [TicketIcon, ["lazer", "entreteniment", "diversao", "cultura", "streaming", "assinatura"]],
  [BookIcon, ["educac", "escola", "curso", "faculdade", "livro", "ensino"]],
  [BagIcon, ["compra", "loja", "vestuario", "roupa", "shopping"]],
  [HomeIcon, ["casa", "moradia", "aluguel", "condominio", "residencia", "contas de consumo"]],
  [WrenchIcon, ["servico", "manutenc", "reparo"]],
].map(([Icon, words]) => [Icon, new RegExp(`\\b(?:${words.join("|")})`)]);

const cache = new Map();

function normalize(name) {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

export function categoryIconFor(name) {
  if (!name?.trim()) return FALLBACK_CATEGORY_ICON;
  const key = normalize(name);
  let icon = cache.get(key);
  if (!icon) {
    icon = RULES.find(([, pattern]) => pattern.test(key))?.[0] ?? FALLBACK_CATEGORY_ICON;
    cache.set(key, icon);
  }
  return icon;
}
