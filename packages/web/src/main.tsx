import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { defaultApi } from './api/client.js';
import { ApiProvider } from './api/use-api.js';
import { createRouter } from './app/routes.js';
import { ThemeProvider } from './app/theme.js';
import { I18nProvider } from './i18n/i18n.js';
import './app/styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('The page has no #root element.');

createRoot(root).render(
  <StrictMode>
    <I18nProvider>
      <ThemeProvider>
        <ApiProvider client={defaultApi()}>
          <RouterProvider router={createRouter()} />
        </ApiProvider>
      </ThemeProvider>
    </I18nProvider>
  </StrictMode>,
);
