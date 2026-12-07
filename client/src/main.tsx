import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { Providers } from '@/app/Providers';
import { routes } from '@/app/routes';
import { restoreLanguage } from '@/i18n/language';
import '@/index.css';
import { finishIntro } from '@/lib/motion';

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root element');

const router = createBrowserRouter(routes);

const root = createRoot(container);

// The remembered language is loaded before the first draw, so Urdu readers never see English.
void restoreLanguage()
  .catch(() => undefined)
  .then(() => {
    root.render(
      <StrictMode>
        <Providers>
          <RouterProvider router={router} />
        </Providers>
      </StrictMode>,
    );
    finishIntro();
  });
