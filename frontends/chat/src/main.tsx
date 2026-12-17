import '@campus-os/web-theme/theme.css';
import './styles.css';
import { SessionProvider } from '@campus-os/web-session';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App, BASENAME } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SessionProvider>
      <BrowserRouter basename={BASENAME}>
        <App />
      </BrowserRouter>
    </SessionProvider>
  </StrictMode>,
);
