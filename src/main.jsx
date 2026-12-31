import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import TestPanelApp from './test-panel/TestPanelApp.jsx';
import './styles.css';
import './user-ui.css';

const isTestPanel =
  typeof window !== 'undefined' &&
  (window.location.pathname === '/test' || window.location.pathname.startsWith('/test/'));

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {isTestPanel ? <TestPanelApp /> : <App />}
  </React.StrictMode>
);
