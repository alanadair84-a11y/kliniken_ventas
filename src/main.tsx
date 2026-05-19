import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.tsx';

// 👇 ESTA ES LA LÍNEA MÁGICA QUE ENCIENDE LA PINTURA 👇
import './index.css'; 

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);