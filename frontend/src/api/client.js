import { publicIntegrationMessage } from "../utils/integrationMessages.js";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:5080/api";

// Segredo anti-CSRF da sessão atual (ver backend/Services/CsrfProtection.cs). Só em memória:
// nunca em localStorage/sessionStorage. Some ao recarregar a página e é recuperado por
// GET /auth/me, que o AuthContext chama na abertura.
let csrfToken = null;
// Share only concurrent reads, never completed financial responses. Session transitions
// abort outstanding reads so a request cannot be reused by the next signed-in user.
const pendingReads = new Map();

// Mesmo token = mesma sessão (ex.: /auth/me relido): nada é cancelado. Sessão diferente cancela as leituras
// em voo com um erro de sessão, não um AbortError: as páginas ignoram AbortError (é o cancelamento delas
// próprias) e ficariam presas no carregamento.
export function setCsrfToken(token) {
  const next = token || null;
  if (next !== csrfToken) {
    const reason = new Error("A sessão mudou. Atualize a página.");
    reason.kind = "session";
    for (const entry of pendingReads.values()) entry.controller.abort(reason);
    pendingReads.clear();
  }
  csrfToken = next;
}

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

// Recusa por limite (429) ou capacidade (503) com Retry-After: as leituras periódicas não voltam à API antes do
// prazo. Nenhuma requisição, de leitura ou escrita, é repetida automaticamente aqui.
const MAX_PAUSE_MS = 5 * 60 * 1000;
let pausedUntil = 0;

export const apiPausedFor = () => Math.max(0, pausedUntil - Date.now());

function retryAfterMs(response, data) {
  const header = response.headers.get("Retry-After");
  let ms = null;
  if (header) {
    const seconds = Number(header);
    ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - Date.now();
  } else if (Number.isFinite(data?.retryAfterSeconds)) {
    ms = data.retryAfterSeconds * 1000;
  }
  return ms === null || !Number.isFinite(ms) ? null : Math.min(MAX_PAUSE_MS, Math.max(0, ms));
}

export const ERROR_MESSAGES = {
  network: "Não foi possível conectar. Verifique sua internet e tente de novo.",
  server: "O serviço está instável no momento. Tente de novo em alguns minutos.",
  timeout: "A resposta demorou demais. Tente de novo em instantes.",
  unknown: "Não foi possível concluir a operação. Tente de novo.",
};

// Endpoints em que 401 é resposta esperada (credencial errada, ou só checando se existe
// sessão), não "a sessão caiu": não disparam o redirecionamento pro login. Em /auth/logout-all
// a tela trata o 401 para avisar que o encerramento dos outros aparelhos não foi confirmado.
const NO_REDIRECT_ENDPOINTS = ["/auth/login", "/auth/register", "/auth/me", "/auth/logout-all"];

// A sessão vive num cookie httpOnly que o JavaScript não lê: `credentials: "include"` faz o
// navegador mandá-lo sozinho. Nenhum token é guardado no navegador por este código.
async function performRequest(endpoint, options = {}) {
  const method = (options.method || "GET").toUpperCase();

  try {
    return await fetch(`${API_URL}${endpoint}`, {
      ...options,
      method,
      credentials: "include",
      headers: {
        ...(options.body !== undefined && { "Content-Type": "application/json" }),
        ...(UNSAFE_METHODS.has(method) && csrfToken && { "X-CSRF-Token": csrfToken }),
        ...options.headers,
      },
    });
  } catch (err) {
    if (isAbortError(err) || err?.kind === "session") throw err;
    const error = new Error(ERROR_MESSAGES.network);
    error.status = 0;
    error.kind = "network";
    throw error;
  }
}

export async function apiRequest(endpoint, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  // Custom headers/options can change response semantics: coalesce plain GETs only.
  if (method !== "GET" || Object.keys(options).some((key) => !["method", "signal"].includes(key)))
    return performRequest(endpoint, options);
  const { signal } = options;
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  let entry = pendingReads.get(endpoint);
  if (!entry) {
    const controller = new AbortController();
    entry = { controller, consumers: 0, promise: null };
    entry.promise = performRequest(endpoint, { signal: controller.signal }).then(async (response) => {
      // Keep cancellation effective until the body has arrived, before sharing it.
      const body = await response.arrayBuffer();
      return new Response([204, 205, 304].includes(response.status) ? null : body, {
        status: response.status, statusText: response.statusText, headers: response.headers,
      });
    }).finally(() => {
      if (pendingReads.get(endpoint) === entry) pendingReads.delete(endpoint);
    });
    pendingReads.set(endpoint, entry);
  }
  entry.consumers += 1;
  return new Promise((resolve, reject) => {
    let finished = false;
    const finish = (callback, value) => {
      if (finished) return;
      finished = true;
      signal?.removeEventListener("abort", abort);
      entry.consumers -= 1;
      if (entry.consumers === 0) {
        if (signal?.aborted) entry.controller.abort();
        if (pendingReads.get(endpoint) === entry) pendingReads.delete(endpoint);
      }
      callback(value);
    };
    const abort = () => finish(reject, new DOMException("Aborted", "AbortError"));
    signal?.addEventListener("abort", abort, { once: true });
    entry.promise.then(
      (response) => { if (!finished) finish(resolve, response.clone()); },
      (error) => finish(reject, error),
    );
  });
}

export async function readError(response) {
  return (await parseError(response)).message;
}

async function parseError(response) {
  if (response.status === 408 || response.status === 504) return { message: ERROR_MESSAGES.timeout, data: {} };

  const text = await response.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    // resposta não é JSON válido, segue com data = {}
  }
  // Só o 503 com código conhecido (capacidade ou serviço temporariamente indisponível) leva a mensagem do
  // backend à tela; qualquer outro 5xx continua genérico para não expor detalhe interno.
  if (response.status === 503 && typeof data.code === "string" && typeof data.message === "string") {
    return { message: publicIntegrationMessage(data.message) || ERROR_MESSAGES.server, data };
  }
  if (response.status >= 500) return { message: ERROR_MESSAGES.server, data: {} };
  // Erros de validação (ex: ModelState do ASP.NET) trazem a causa específica em "errors":
  // isso é mais útil pro usuário do que o "title" genérico ("One or more validation errors...").
  const fieldErrors = data.errors ? Object.values(data.errors).flat().join(" ") : "";
  return { message: publicIntegrationMessage(fieldErrors || data.message) || ERROR_MESSAGES.unknown, data };
}

// 401 num endpoint autenticado significa sessão expirada, revogada ou encerrada em outro
// aparelho: manda pro login, senão a tela fica presa mostrando erro genérico pra sempre.
function handleUnauthorized(endpoint, status) {
  const skipRedirect = NO_REDIRECT_ENDPOINTS.some((path) => endpoint.startsWith(path));
  if (status === 401 && !skipRedirect) {
    setCsrfToken(null);
    if (!window.location.pathname.startsWith("/login") && window.location.pathname !== "/") {
      window.location.href = "/loginemail";
    }
  }
}

// Stream SSE: devolve a resposta aberta. Uma recusa do stream não pausa as outras leituras (apiPausedFor),
// porque o limite dele é próprio (abas abertas), não o das leituras.
export async function openApiStream(endpoint, { signal } = {}) {
  const response = await performRequest(endpoint, { signal, headers: { Accept: "text/event-stream" } });
  if (response.ok && response.body) return response;
  handleUnauthorized(endpoint, response.status);
  const error = new Error(ERROR_MESSAGES.unknown);
  error.status = response.status;
  error.retryAfterMs = retryAfterMs(response, {});
  throw error;
}

export const apiFetch = async (endpoint, options = {}) => {
  const response = await apiRequest(endpoint, options);

  if (!response.ok) {
    handleUnauthorized(endpoint, response.status);

    const { message, data } = await parseError(response);
    const error = new Error(message);
    error.status = response.status;
    error.data = data;
    if (response.status === 429 || response.status === 503) {
      const wait = retryAfterMs(response, data);
      if (wait !== null) {
        error.retryAfterMs = wait;
        pausedUntil = Math.max(pausedUntil, Date.now() + wait);
      }
    }
    throw error;
  }

  const text = await response.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return {};
  }
};

export const isAbortError = (err) => err?.name === "AbortError";
