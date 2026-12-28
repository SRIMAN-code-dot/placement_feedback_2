import { InternshipsPage } from './pages/InternshipsPage';
import { EmployerPage } from './pages/EmployerPage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { api } from './api/client';
import { useAuth } from './context/AuthContext';
import { PasswordModal } from './components/common/PasswordModal';
import { AboutView } from './components/info/AboutView';
import { RulesView } from './components/info/RulesView';
import { PdfReaderOverlay } from './components/reader/PdfReaderOverlay';
import { LoginPage } from './pages/LoginPage';
import { StudentPage } from './pages/StudentPage';
import { AdminLayout } from './pages/admin/AdminLayout';
import { AdminOverviewPage } from './pages/admin/AdminOverviewPage';
import { AdminFoldersPage } from './pages/admin/AdminFoldersPage';
import { AdminFolderDetailPage } from './pages/admin/AdminFolderDetailPage';
import { AdminStudentsPage } from './pages/admin/AdminStudentsPage';

function AuthenticatedRoutes() {
  const { user, college } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [companies, setCompanies] = useState([]);
  const [loadingCompanies, setLoadingCompanies] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [pickerReopenCompany, setPickerReopenCompany] = useState(null);

  const bgLocationRef = useRef({ pathname: user.role === 'admin' ? '/admin' : '/' });
  const scrollBeforeReaderRef = useRef(null);
  const folderBeforeReaderRef = useRef(null);

  const isReaderRoute = location.pathname.startsWith('/read/');
  const readerGuideId = isReaderRoute ? Number(location.pathname.split('/')[2]) : null;

  if (!isReaderRoute && location.pathname !== '/login') {
    bgLocationRef.current = location;
  }

  const refreshCompanies = useCallback(async () => {
    try {
      const res = await api.get('/api/companies');
      setCompanies(res.companies || []);
      setLoadError('');
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setLoadingCompanies(false);
    }
  }, []);

  useEffect(() => {
    setLoadingCompanies(true);
    refreshCompanies();
  }, [refreshCompanies, user.id, user.role]);

  const handleOpenGuide = useCallback(
    (guideId, fromFolder = null) => {
      if (!isReaderRoute) {
        scrollBeforeReaderRef.current = window.scrollY;
        folderBeforeReaderRef.current = fromFolder || null;
      }
      navigate(`/read/${guideId}`);
    },
    [isReaderRoute, navigate]
  );

  const handleCloseReader = useCallback(() => {
    const target = bgLocationRef.current || { pathname: user.role === 'admin' ? '/admin' : '/' };
    const savedY = scrollBeforeReaderRef.current;
    const savedFolder = folderBeforeReaderRef.current;
    scrollBeforeReaderRef.current = null;
    folderBeforeReaderRef.current = null;

    navigate(`${target.pathname}${target.search || ''}`, { replace: true });
    if (savedFolder) setPickerReopenCompany(savedFolder);
    if (savedY !== null) {
      requestAnimationFrame(() => window.scrollTo({ top: savedY, behavior: 'instant' }));
    }
  }, [navigate, user.role]);

  if (user.internshipScope && location.pathname.startsWith('/admin') && location.pathname !== '/admin/internships') {
    return <Navigate to="/admin/internships" replace />;
  }
  const activeBgLocation = isReaderRoute ? bgLocationRef.current : location;

  return (
    <>
      <Routes location={activeBgLocation}>
        <Route
          path="/login"
          element={<Navigate to={user.role === 'admin' ? '/admin' : '/'} replace />}
        />

        <Route
          path="/admin"
          element={user.role === 'admin' ? <AdminLayout /> : <Navigate to="/" replace />}
        >
          <Route
            index
            element={<AdminOverviewPage allCompanies={companies} onRefresh={refreshCompanies} />}
          />
          <Route
            path="companies"
            element={
              <AdminFoldersPage
                allCompanies={companies}
                category="placement"
                onRefresh={refreshCompanies}
              />
            }
          />
          <Route
            path="gate"
            element={
              <AdminFoldersPage
                allCompanies={companies}
                category="gate"
                onRefresh={refreshCompanies}
              />
            }
          />
          <Route
            path="company/:id"
            element={
              <AdminFolderDetailPage
                allCompanies={companies}
                onRefresh={refreshCompanies}
                onOpenGuide={(gid) => handleOpenGuide(gid)}
              />
            }
          />
          <Route path="internships" element={<InternshipsPage admin />} />
          <Route path="students" element={<AdminStudentsPage />} />
          <Route path="about" element={<AboutView college={college} />} />
          <Route path="rules" element={<RulesView />} />
        </Route>

        {['/', '/gate', '/internships', '/about', '/rules', '/share'].map((p) => (
          <Route
            key={p}
            path={p}
            element={
              <StudentPage
                allCompanies={companies}
                loadingCompanies={loadingCompanies}
                loadError={loadError}
                onOpenGuide={handleOpenGuide}
                pickerReopenCompany={pickerReopenCompany}
                onClearReopenCompany={() => setPickerReopenCompany(null)}
              />
            }
          />
        ))}

        <Route
          path="*"
          element={<Navigate to={user.role === 'admin' ? '/admin' : '/'} replace />}
        />
      </Routes>

      {isReaderRoute && readerGuideId > 0 && (
        <PdfReaderOverlay
          guideId={readerGuideId}
          companies={companies}
          onClose={handleCloseReader}
          onSwitchGuide={(gid) => navigate(`/read/${gid}`, { replace: true })}
        />
      )}

      <PasswordModal />
    </>
  );
}

export default function App() {
  const { user, loading } = useAuth();
  const { pathname, hash } = useLocation();

  if (pathname === '/employers.html' || pathname === '/employers') return <EmployerPage />;
  if (pathname === '/' && ['#/internships', '#/admin/internships'].includes(hash)) {
    return <Navigate to={hash.slice(1)} replace />;
  }
  if (loading) return null;

  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<LoginPage />} />
      </Routes>
    );
  }

  return <AuthenticatedRoutes />;
}
