import { useEffect, useRef } from "react";
import { apiPausedFor, openApiStream } from "../api/client.js";

const STREAM_ENDPOINT = "/data-changes/stream";
const COALESCE_MS = 1000;
const MAX_BACKOFF_MS = 60000;

async function readEvents(body, onEvent) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    let end;
    while ((end = buffer.indexOf("\n\n")) >= 0) {
      const block = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      let event = "message";
      const data = [];
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data.push(line.slice(5).trim());
      }
      if (data.length > 0) onEvent(event, data.join("\n"));
    }
  }
}

// O servidor manda só a versão dos dados do usuário. A primeira versão da sessão também vira um refreshData, porque um
// commit entre a leitura inicial das páginas e a abertura do stream não teria outro aviso; depois, só versão diferente
// atualiza (mantém o que está na tela até a resposta nova). Qualquer atualização feita depois de a versão chegar
// já a cobre, então não repete. Com a aba oculta o stream fica fechado e, ao voltar, a versão atual é comparada.
export default function useDataChangeStream(refreshData, dataRefreshKey) {
  const state = useRef({ seen: null, applied: null, timer: null });

  useEffect(() => {
    const s = state.current;
    clearTimeout(s.timer);
    s.timer = null;
    if (s.seen !== null) s.applied = s.seen;
  }, [dataRefreshKey]);

  useEffect(() => {
    const s = state.current;
    let controller = null;
    let retryTimer = null;
    let failures = 0;
    let stopped = false;

    const onVersion = (value) => {
      failures = 0;
      s.seen = value;
      if (value === s.applied || s.timer) return;
      s.timer = setTimeout(() => {
        s.timer = null;
        s.applied = s.seen;
        refreshData();
      }, COALESCE_MS);
    };

    const schedule = (delay) => {
      clearTimeout(retryTimer);
      retryTimer = setTimeout(connect, delay);
    };

    const connect = async () => {
      retryTimer = null;
      if (stopped || controller || document.visibilityState !== "visible") return;
      const paused = apiPausedFor();
      if (paused > 0) {
        schedule(paused);
        return;
      }
      const own = new AbortController();
      controller = own;
      let failure = null;
      let received = false;
      try {
        const response = await openApiStream(STREAM_ENDPOINT, { signal: own.signal });
        await readEvents(response.body, (event, data) => {
          if (event !== "version") return;
          received = true;
          onVersion(data);
        });
      } catch (err) {
        failure = err;
      }
      if (controller === own) controller = null;
      if (stopped || own.signal.aborted || failure?.status === 401) return;
      if (!failure && received) {
        schedule(1000 + Math.random() * 2000);
        return;
      }
      failures += 1;
      const backoff = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** failures);
      schedule(Math.max(failure?.retryAfterMs ?? 0, backoff) + Math.random() * 1000);
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        if (!controller && !retryTimer) connect();
        return;
      }
      controller?.abort();
      controller = null;
      clearTimeout(retryTimer);
      retryTimer = null;
      clearTimeout(s.timer);
      s.timer = null;
    };

    const onOnline = () => {
      if (!retryTimer || controller) return;
      clearTimeout(retryTimer);
      connect();
    };

    connect();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);
    return () => {
      stopped = true;
      controller?.abort();
      clearTimeout(retryTimer);
      clearTimeout(s.timer);
      s.timer = null;
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
    };
  }, [refreshData]);
}
