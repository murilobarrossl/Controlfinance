import { useSyncExternalStore } from "react";

const query = "(max-width: 44em)";
const media = typeof window !== "undefined" && window.matchMedia ? window.matchMedia(query) : null;

function subscribe(notify) {
  media?.addEventListener("change", notify);
  return () => media?.removeEventListener("change", notify);
}

export default function usePhoneLayout() {
  return useSyncExternalStore(subscribe, () => media?.matches ?? false, () => false);
}
