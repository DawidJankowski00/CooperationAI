import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { ApiClient } from './contract.js';

const ApiContext = createContext<ApiClient | null>(null);

export function ApiProvider({ client, children }: { client: ApiClient; children: ReactNode }) {
  return <ApiContext value={client}>{children}</ApiContext>;
}

export function useApi(): ApiClient {
  const client = useContext(ApiContext);
  if (!client) throw new Error('useApi needs an ApiProvider.');
  return client;
}

export type Loaded<T> =
  { state: 'loading' } | { state: 'ready'; data: T } | { state: 'error'; message: string };

/** Runs `load` when `key` changes; a result that arrives after a newer request is dropped. */
export function useLoad<T>(key: string, load: () => Promise<T>): Loaded<T> {
  const [result, setResult] = useState<{ key: string; value: Loaded<T> }>({
    key,
    value: { state: 'loading' },
  });
  useEffect(() => {
    let current = true;
    load().then(
      (data) => current && setResult({ key, value: { state: 'ready', data } }),
      (error: unknown) =>
        current &&
        setResult({
          key,
          value: {
            state: 'error',
            message: error instanceof Error ? error.message : String(error),
          },
        }),
    );
    return () => {
      current = false;
    };
    // `load` is a new function on every render; `key` says when to load again.
  }, [key]);
  return result.key === key ? result.value : { state: 'loading' };
}
