import React from 'react';
import ReactDOM from 'react-dom/client';
import { AppProvider } from '@shopify/polaris';
import frTranslations from '@shopify/polaris/locales/fr.json';
import '@shopify/polaris/build/esm/styles.css';
import './styles/app.css';
import { App } from './App.js';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppProvider i18n={frTranslations}>
      <App />
    </AppProvider>
  </React.StrictMode>
);
