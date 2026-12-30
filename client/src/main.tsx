import React from 'react';
import ReactDOM from 'react-dom/client';
import { ColorModeProvider } from './colorMode';
import './global.css';
import { App } from './App';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ColorModeProvider>
      <App />
    </ColorModeProvider>
  </React.StrictMode>,
);
