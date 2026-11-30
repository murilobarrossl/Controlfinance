import { useEffect, useId, useSyncExternalStore } from "react";

const failures = new Set();
const listeners = new Set();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const snapshot = () => failures.size > 0;

export function hasRefreshFailures() {
  return failures.size > 0;
}

export function useRefreshFailures() {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

export default function useReportRefreshFailure(failed) {
  const id = useId();
  useEffect(() => {
    if (!failed) return undefined;
    failures.add(id);
    emit();
    return () => {
      failures.delete(id);
      emit();
    };
  }, [id, failed]);
}
