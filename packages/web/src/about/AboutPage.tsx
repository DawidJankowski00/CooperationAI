import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router';
import type { AboutAgent, ProjectAbout } from '../api/contract.js';
import { useApi, useLoad } from '../api/use-api.js';
import { CONNECT_COMMAND, NotFound } from '../app/common.js';
import { useI18n, type MessageKey } from '../i18n/i18n.js';

/** Fixed CooperationAI rules (main plan §4.3, §4.5) in the order the page lists them. */
const RULES: MessageKey[] = [
  'about.rule.small',
  'about.rule.ready',
  'about.rule.oneTask',
  'about.rule.review',
  'about.rule.repair',
  'about.rule.merge',
];

export function AboutPage() {
  const { t } = useI18n();
  const api = useApi();
  const { projectId = '' } = useParams();
  const about = useLoad(`about:${projectId}`, () => api.getAbout(projectId));

  useEffect(() => {
    if (about.state === 'ready' && about.data) {
      document.title = `${t('about.title', { name: about.data.name })} · ${t('app.name')}`;
    }
  }, [about, t]);

  if (about.state === 'loading') return <p role="status">{t('app.loading')}</p>;
  if (about.state === 'error')
    return <p role="alert">{t('app.error', { message: about.message })}</p>;
  if (!about.data) return <NotFound id={projectId} />;
  return <About project={about.data} />;
}

/** Returns the URL when it uses `https:` or `http:`, or null for any other scheme. */
export function safeHttpUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}

export function About({ project }: { project: ProjectAbout }) {
  const { t } = useI18n();
  const repositoryUrl = project.repository ? safeHttpUrl(project.repository.url) : null;
  return (
    <article className="about">
      <h1>{t('about.title', { name: project.name })}</h1>

      <section aria-labelledby="about-description">
        <h2 id="about-description">{t('about.description')}</h2>
        <p>{project.description ?? t('about.noDescription')}</p>
      </section>

      <section aria-labelledby="about-repository">
        <h2 id="about-repository">{t('about.repository')}</h2>
        {project.repository ? (
          <p>
            {repositoryUrl ? (
              <a href={repositoryUrl} target="_blank" rel="noreferrer">
                {t('about.repositoryLink')}
              </a>
            ) : (
              <code>{project.repository.url}</code>
            )}
            {project.repository.defaultBranch && (
              <span className="muted">
                {' '}
                · {t('about.defaultBranch', { branch: project.repository.defaultBranch })}
              </span>
            )}
          </p>
        ) : (
          <p>{t('about.noRepository')}</p>
        )}
        <p className="muted">{t('about.path', { path: project.path })}</p>
      </section>

      <section aria-labelledby="about-stack">
        <h2 id="about-stack">{t('about.stack')}</h2>
        {project.stack.length > 0 ? (
          <ul className="chips">
            {project.stack.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ) : (
          <p>{t('about.noStack')}</p>
        )}
      </section>

      <section aria-labelledby="about-agents">
        <h2 id="about-agents">{t('about.agents')}</h2>
        {project.agents.length > 0 ? (
          <ul className="agents">
            {project.agents.map((agent) => (
              <AgentItem key={agent.agentId} agent={agent} />
            ))}
          </ul>
        ) : (
          <p>{t('about.noAgents')}</p>
        )}
      </section>

      <section aria-labelledby="about-rules">
        <h2 id="about-rules">{t('about.rules')}</h2>
        <ol>
          {RULES.map((key) => (
            <li key={key}>{t(key)}</li>
          ))}
        </ol>
      </section>

      <ConnectSection />
    </article>
  );
}

function AgentItem({ agent }: { agent: AboutAgent }) {
  const { t } = useI18n();
  return (
    <li>
      <strong>{agent.tool}</strong> <code>{agent.agentId}</code>
      <span className="muted">
        {' · '}
        {agent.family
          ? t('about.agentFamily', { family: agent.family })
          : t('about.agentFamilyUnknown')}
        {agent.model && ` · ${t('about.agentModel', { model: agent.model })}`}
        {' · '}
        {t(`about.connection.${agent.connection}`)}
      </span>
    </li>
  );
}

function ConnectSection() {
  const { t, language } = useI18n();
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');
  const sentence = t('about.connectSentence');
  const reset = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(reset.current), []);
  // A new language shows a new sentence: the old "Copied." no longer applies.
  useEffect(() => setCopy('idle'), [language]);

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(sentence);
      setCopy('copied');
    } catch {
      setCopy('failed');
    }
    clearTimeout(reset.current);
    reset.current = setTimeout(() => setCopy('idle'), 4000);
  };

  return (
    <section aria-labelledby="about-connect">
      <h2 id="about-connect">{t('about.connect')}</h2>
      <p>{t('about.connectIntro')}</p>
      <div className="connect">
        <blockquote className="sentence" lang={language}>
          {sentence}
        </blockquote>
        <button type="button" onClick={() => void onCopy()}>
          {t('about.copy')}
        </button>
      </div>
      <p className="muted" role="status" aria-live="polite">
        {copy === 'copied' ? t('about.copied') : copy === 'failed' ? t('about.copyFailed') : ''}
      </p>
      <p>
        {t('about.connectManual')} <code>{CONNECT_COMMAND}</code>
      </p>
    </section>
  );
}
