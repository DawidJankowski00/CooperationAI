import { Link } from 'react-router';
import { useI18n } from '../i18n/i18n.js';

/** The command that connects a project by hand (main plan §6). */
export const CONNECT_COMMAND = 'npx cooperationai connect';

export function NotFound({ id }: { id?: string }) {
  const { t } = useI18n();
  return (
    <div className="notice">
      <p role="alert">{t('app.notFound', { id: id ?? '' })}</p>
      <Link to="/">{t('app.backToProjects')}</Link>
    </div>
  );
}
