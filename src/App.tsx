import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { lazy, Suspense } from 'react';
import { MotionConfig } from 'framer-motion';
import { HomePage } from './pages/HomePage';
import { EnvelopePreviewPage } from './pages/EnvelopePreviewPage';
import { InvitationPage } from './pages/InvitationPage';
import { NotFoundPage } from './pages/NotFoundPage';

const AdminPage = lazy(() => import('./pages/AdminPage').then((module) => ({
  default: module.AdminPage,
})));

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/invitacion/:token" element={<InvitationPage />} />
          <Route
            path="/admin"
            element={(
              <Suspense fallback={<main className="admin-auth-shell"><p>Abriendo administración…</p></main>}>
                <AdminPage />
              </Suspense>
            )}
          />
          {import.meta.env.DEV && (
            <Route path="/vista-previa" element={<EnvelopePreviewPage />} />
          )}
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
    </MotionConfig>
  );
}

export default App;
