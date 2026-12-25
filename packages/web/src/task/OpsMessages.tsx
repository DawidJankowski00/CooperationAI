import { useI18n } from '../i18n/i18n.js';
import type { TaskOps } from './use-task-ops.js';

/** What the last action did: a status, an error, and the output of checks that stopped a merge. */
export function OpsMessages({ ops }: { ops: TaskOps }) {
  const { t } = useI18n();
  return (
    <>
      {ops.message && (
        <p className="task-status-msg" role="status" aria-live="polite">
          {ops.message}
        </p>
      )}
      {ops.error && (
        <p className="task-error-msg" role="alert">
          {ops.error}
        </p>
      )}
      {ops.output && (
        <section
          className="merge-output-box"
          role="region"
          aria-label={t('task.mergeOutputHeading')}
        >
          <pre className="md-code">{ops.output}</pre>
        </section>
      )}
    </>
  );
}
