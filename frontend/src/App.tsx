import { Route, Routes } from 'react-router';
import { CanvasBackground } from './components/CanvasBackground';
import { ServerStatusBanner } from './components/ServerStatusBanner';
import { LandingPage } from './features/landing/LandingPage';
import { NotFoundPage } from './features/landing/NotFoundPage';

export function App() {
  return (
    <>
      <CanvasBackground />
      <ServerStatusBanner />
      <Routes>
        <Route index element={<LandingPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  );
}
