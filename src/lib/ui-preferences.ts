"use client";
import { useCallback, useSyncExternalStore } from "react";

const EVENT = "leadloop:ui-preferences";
const memory = new Map<string, string>();
function read(key: string) {
  try {
    return memory.get(key) ?? window.localStorage.getItem(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}
function decode<T>(raw: string | null, normalize: (value: unknown) => T): T {
  try {
    return normalize(raw ? JSON.parse(raw) : undefined);
  } catch {
    return normalize(undefined);
  }
}
/** Browser-local, workspace/user scoped preferences only; never store CRM records. */
export function useUiPreference<T>(key: string, normalize: (value: unknown) => T) {
  const subscribe = useCallback(
    (onChange: () => void) => {
      function onStorage(event: StorageEvent) {
        if (event.key === key || event.key === null) {
          memory.delete(key);
          onChange();
        }
      }
      function onLocal(event: Event) {
        if ((event as CustomEvent<string>).detail === key) onChange();
      }
      window.addEventListener("storage", onStorage);
      window.addEventListener(EVENT, onLocal);
      return () => {
        window.removeEventListener("storage", onStorage);
        window.removeEventListener(EVENT, onLocal);
      };
    },
    [key],
  );
  const snapshot = useSyncExternalStore(
    subscribe,
    useCallback(() => read(key), [key]),
    () => null,
  );
  const value = decode(snapshot, normalize);
  function update(next: T | ((old: T) => T)) {
    const current = decode(read(key), normalize);
    const raw = JSON.stringify(
      normalize(typeof next === "function" ? (next as (old: T) => T)(current) : next),
    );
    memory.set(key, raw);
    try {
      window.localStorage.setItem(key, raw);
    } catch {
      /* memory fallback */
    }
    window.dispatchEvent(new CustomEvent(EVENT, { detail: key }));
  }
  return [value, update] as const;
}

// Disable controls that depend on client-only state until React hydrates them.
const noopSubscribe = () => () => {};
export function useHydrated() {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}
