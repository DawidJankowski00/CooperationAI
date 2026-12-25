import { useState } from 'react';
import { ApiError } from '../api/contract.js';
import { useI18n } from '../i18n/i18n.js';

/** Runs one owner action at a time and keeps what the page says about it. */
export interface TaskOps {
  /** The key of the action that is running, or null. */
  busy: string | null;
  message: string | null;
  error: string | null;
  /** Output of the checks that stopped a merge. */
  output: string | null;
  /** `job` returns the text to show when it worked (null: nothing to say). */
  run(key: string, job: () => Promise<string | null>): Promise<void>;
  copy(text: string): Promise<void>;
}

/** Shared by the cockpit, the task page and Dispatch. `onChanged` reads the data again. */
export function useTaskOps(onChanged: () => void): TaskOps {
  const { t } = useI18n();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<string | null>(null);

  const clear = () => {
    setMessage(null);
    setError(null);
    setOutput(null);
  };
  return {
    busy,
    message,
    error,
    output,
    async run(key, job) {
      setBusy(key);
      clear();
      try {
        setMessage(await job());
        onChanged();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        if (e instanceof ApiError && e.output) setOutput(e.output);
      } finally {
        setBusy(null);
      }
    },
    async copy(text) {
      clear();
      try {
        await navigator.clipboard.writeText(text);
        setMessage(t('dispatch.promptCopied'));
      } catch {
        setError(t('about.copyFailed'));
      }
    },
  };
}
