import React from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {setClinicTimeZone, setTestClock} from './lib/datetime';

// Load the clinic time zone first, so every time on screen is in clinic time.
// If the request fails, the default (Asia/Karachi) is used.
async function start() {
  try {
    const res = await fetch('/api/config');
    if (res.ok) {
      const config = (await res.json()) as {clinicTimeZone?: string; testClock?: string | null};
      setClinicTimeZone(config.clinicTimeZone);
      setTestClock(config.testClock);
    }
  } catch {
    // keep the default time zone
  }

  createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}

void start();
