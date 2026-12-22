import { useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { SettingsSheet } from './components/SettingsSheet';
import { useAppStore } from './store/useAppStore';
import { HomeScreen } from './screens/HomeScreen';
import { TimerSetupScreen } from './screens/TimerSetupScreen';
import { WorkoutScreen } from './screens/WorkoutScreen';
import { WodsScreen } from './screens/WodsScreen';
import { WodDetailScreen } from './screens/WodDetailScreen';
import { CargasScreen } from './screens/CargasScreen';
import { DiaryScreen } from './screens/DiaryScreen';
import { DiaryDetailScreen } from './screens/DiaryDetailScreen';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export function App() {
  const theme = useAppStore((s) => s.settings.theme ?? 'dark');

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#f2f5f9' : '#0c0d0b');
  }, [theme]);

  return (
    <HashRouter>
      <ScrollToTop />
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/" element={<HomeScreen />} />
          <Route path="/timer" element={<TimerSetupScreen />} />
          <Route path="/wods" element={<WodsScreen />} />
          <Route path="/wods/:id" element={<WodDetailScreen />} />
          <Route path="/cargas" element={<Navigate to="/cargas/snatch" replace />} />
          <Route path="/cargas/:liftId" element={<CargasScreen />} />
          <Route path="/diario" element={<DiaryScreen />} />
          <Route path="/diario/:id" element={<DiaryDetailScreen />} />
        </Route>
        <Route path="/treino" element={<WorkoutScreen />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <SettingsSheet />
    </HashRouter>
  );
}
