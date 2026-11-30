import { useState } from 'react';
import { planPrompt, type PlanKind } from '@cooperationai/core/browser';
import { useI18n } from '../i18n/i18n.js';
import { DISPATCH_ADAPTERS } from './prompts.js';

interface PlanPanelProps {
  projectPath: string;
  /** True when the project has no tasks yet: the panel offers the first plan. */
  firstPlan: boolean;
  onCopy: (prompt: string) => Promise<void>;
}

/**
 * "Plan with an agent" (main plan §4.5): the owner writes the goal — a project start or a new
 * feature — picks an agent, and copies a prompt that has the agent draft the plan with
 * `coop_plan`.
 */
export function PlanPanel({ projectPath, firstPlan, onCopy }: PlanPanelProps) {
  const { t, language } = useI18n();
  const [kind, setKind] = useState<PlanKind>(firstPlan ? 'project' : 'feature');
  const [goal, setGoal] = useState('');
  const [agent, setAgent] = useState(DISPATCH_ADAPTERS[0]?.id ?? 'claude-code');
  const adapter = DISPATCH_ADAPTERS.find((a) => a.id === agent) ?? DISPATCH_ADAPTERS[0];
  const prompt = goal.trim()
    ? planPrompt(kind, language, {
        agent,
        family: adapter?.defaultFamily ?? 'claude',
        projectRoot: projectPath,
        goal,
      })
    : null;

  return (
    <section aria-labelledby="plan-heading" className="plan-panel">
      <h2 id="plan-heading">{t('plan.heading')}</h2>
      <p className="muted">{firstPlan ? t('plan.firstPlanHint') : t('plan.hint')}</p>
      <fieldset className="plan-kind">
        <legend>{t('plan.kind')}</legend>
        <label>
          <input
            type="radio"
            name="plan-kind"
            checked={kind === 'project'}
            onChange={() => setKind('project')}
          />{' '}
          {t('plan.kindProject')}
        </label>
        <label>
          <input
            type="radio"
            name="plan-kind"
            checked={kind === 'feature'}
            onChange={() => setKind('feature')}
          />{' '}
          {t('plan.kindFeature')}
        </label>
      </fieldset>
      <label className="field">
        <span>{kind === 'project' ? t('plan.goalProject') : t('plan.goalFeature')}</span>
        <textarea rows={3} value={goal} onChange={(e) => setGoal(e.target.value)} />
      </label>
      <label className="field">
        <span>{t('plan.agent')}</span>
        <select value={agent} onChange={(e) => setAgent(e.target.value)}>
          {DISPATCH_ADAPTERS.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </select>
      </label>
      {prompt ? (
        <div className="dispatch-prompt-box">
          <pre className="dispatch-prompt" aria-label={t('plan.promptLabel')}>
            {prompt}
          </pre>
          <button type="button" onClick={() => void onCopy(prompt)}>
            {t('dispatch.copyPrompt')}
          </button>
        </div>
      ) : (
        <p className="muted">{t('plan.writeGoal')}</p>
      )}
    </section>
  );
}
