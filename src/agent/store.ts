import { useEffect, useState } from "react";

/** État persistant dans le navigateur (localStorage). */
export function usePersisted<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(() => {
    try { const s = localStorage.getItem("jarvis:" + key); return s ? (JSON.parse(s) as T) : initial; } catch { return initial; }
  });
  useEffect(() => { try { localStorage.setItem("jarvis:" + key, JSON.stringify(v)); } catch { /* stockage indisponible : on garde en mémoire */ } }, [key, v]);
  return [v, setV] as const;
}
