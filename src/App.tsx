import { Suspense, lazy, type ReactNode, useEffect } from 'react';
import { BrowserRouter as Router, Outlet, Route, Routes } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { Toaster } from 'sonner';
import { MotionConfig } from 'motion/react';
import AdminErrorBoundary from './components/admin-v2/AdminErrorBoundary';
import { AdminWorkspaceShell } from './components/admin-v2/AdminLayout';
import { CookieConsent } from './components/CookieConsent';
import { SEOHead } from './components/SEOHead';
import { AdminLoadingFallback, LoadingFallback } from './components/LoadingFallback';
import { MainWebsite } from './pages/MainWebsite';
import { ProtectedRoute } from '@/auth/ProtectedRoute';
import type { AdminPermission } from '@/lib/adminPermissions';
import { queryClient } from '@/lib/queryClient';
import { initializePerformanceOptimizations } from '@/utils/performanceOptimizations';
import { PublicPreferencesProvider } from '@/context/PublicPreferences';
import { reportError } from '@/utils/errorReporting';

import './styles/admin-dashboard.css';
import './styles/admin-login-pastel.css';
import './styles/new-booking-page.css';
import './styles/admin-workspace.css';
import './styles/admin-redesign.css';
import './styles/admin-completion.css';
import './styles/admin-responsive.css';
import './styles/editorial-theme.css';
import './styles/policies.css';
import './styles/motion-polish.css';
import './styles/public-stats.css';
import './styles/admin-public-stats.css';

const SmartSlotBookingPage = lazy(() => import('./pages/SmartSlotBookingPage'));
const TermsAndConditions = lazy(() => import('./pages/TermsAndConditions'));
const PrivacyPolicy = lazy(() => import('./pages/PrivacyPolicy'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));
const AdminLogin = lazy(() => import('./pages/admin/Login').then((m) => ({ default: m.AdminLogin })));
const AdminResetPassword = lazy(() => import('./pages/admin/ResetPassword').then((m) => ({ default: m.AdminResetPassword })));
const AdminDashboard = lazy(() => import('./pages/admin/Dashboard').then((m) => ({ default: m.AdminDashboard })));
const AdminPackages = lazy(() => import('./pages/admin/Packages').then((m) => ({ default: m.AdminPackages })));
const AdminFacilities = lazy(() => import('./pages/admin/Facilities').then((m) => ({ default: m.AdminFacilities })));
const AdminGallery = lazy(() => import('./pages/admin/Gallery').then((m) => ({ default: m.AdminGallery })));
const AdminAvailability = lazy(() => import('./pages/admin/Availability').then((m) => ({ default: m.AdminAvailability })));
const AdminRequests = lazy(() => import('./pages/admin/Requests').then((m) => ({ default: m.AdminRequests })));
const AdminBookings = lazy(() => import('./pages/admin/Bookings').then((m) => ({ default: m.AdminBookings })));
const AnalyticsSettings = lazy(() => import('./pages/admin/AnalyticsSettings').then((m) => ({ default: m.AnalyticsSettings })));
const PublicStatsSettings = lazy(() => import('./pages/admin/PublicStats').then((m) => ({ default: m.PublicStatsSettings })));
const AdminPartners = lazy(() => import('./pages/admin/Partners').then((m) => ({ default: m.AdminPartners })));
const AdminActivity = lazy(() => import('./pages/admin/Activity').then((m) => ({ default: m.AdminActivity })));
const AdminTasks = lazy(() => import('./pages/admin/Tasks').then((m) => ({ default: m.AdminTasks })));
const AdminStaffDirectory = lazy(() => import('./pages/admin/StaffDirectory').then((m) => ({ default: m.AdminStaffDirectory })));
const AdminPolicies = lazy(() => import('./pages/admin/Policies').then((m) => ({ default: m.AdminPolicies })));

function protectedAdminPage(page: ReactNode, permission?: AdminPermission) {
  return (
    <Suspense fallback={<AdminLoadingFallback />}>
      <ProtectedRoute requireAdmin={true} permission={permission}>{page}</ProtectedRoute>
    </Suspense>
  );
}

export default function App() {
  useEffect(() => {
    initializePerformanceOptimizations();
    const handleError = (event: ErrorEvent) => reportError(event.error || event.message, 'window error');
    const handleRejection = (event: PromiseRejectionEvent) => reportError(event.reason, 'unhandled rejection');
    window.addEventListener('error', handleError);
    window.addEventListener('unhandledrejection', handleRejection);
    return () => {
      window.removeEventListener('error', handleError);
      window.removeEventListener('unhandledrejection', handleRejection);
    };
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <HelmetProvider>
        <QueryClientProvider client={queryClient}>
          <Router>
          <Suspense fallback={<LoadingFallback />}>
            <Routes>
              <Route path="/" element={<PublicPreferencesProvider><MainWebsite /></PublicPreferencesProvider>} />
              <Route path="/booking" element={<PublicPreferencesProvider><SmartSlotBookingPage /></PublicPreferencesProvider>} />
              <Route path="/slot-booking" element={<PublicPreferencesProvider><SmartSlotBookingPage /></PublicPreferencesProvider>} />
              <Route path="/terms-and-conditions" element={<PublicPreferencesProvider><TermsAndConditions /></PublicPreferencesProvider>} />
              <Route path="/terms" element={<PublicPreferencesProvider><TermsAndConditions /></PublicPreferencesProvider>} />
              <Route path="/privacy-policy" element={<PublicPreferencesProvider><PrivacyPolicy /></PublicPreferencesProvider>} />
              <Route path="/admin/login" element={<><SEOHead noindex title="Staff Sign In | Dream Avenue Event Hall" /><AdminLogin /></>} />
              <Route path="/admin/reset-password" element={<><SEOHead noindex title="Reset Staff Password | Dream Avenue Event Hall" /><AdminResetPassword /></>} />

              <Route element={<AdminErrorBoundary><SEOHead noindex title="Staff Workspace | Dream Avenue Event Hall" /><Outlet /></AdminErrorBoundary>}>
                <Route path="/admin" element={<AdminWorkspaceShell />}>
                  <Route index element={protectedAdminPage(<AdminDashboard />)} />
                  <Route path="dashboard" element={protectedAdminPage(<AdminDashboard />)} />
                  <Route path="packages" element={protectedAdminPage(<AdminPackages />, 'content')} />
                  <Route path="facilities" element={protectedAdminPage(<AdminFacilities />, 'content')} />
                  <Route path="gallery" element={protectedAdminPage(<AdminGallery />, 'content')} />
                  <Route path="policies" element={protectedAdminPage(<AdminPolicies />, 'content')} />
                  <Route path="availability" element={protectedAdminPage(<AdminAvailability />, 'operations')} />
                  <Route path="requests" element={protectedAdminPage(<AdminRequests />, 'access')} />
                  <Route path="bookings" element={protectedAdminPage(<AdminBookings />, 'operations')} />
                  <Route path="analytics" element={protectedAdminPage(<AnalyticsSettings />, 'analytics')} />
                  <Route path="website-stats" element={protectedAdminPage(<PublicStatsSettings />, 'public_stats')} />
                  <Route path="partners" element={protectedAdminPage(<AdminPartners />, 'partners')} />
                  <Route path="activity" element={protectedAdminPage(<AdminActivity />, 'audit')} />
                  <Route path="tasks" element={protectedAdminPage(<AdminTasks />, 'tasks')} />
                  <Route path="staff" element={protectedAdminPage(<AdminStaffDirectory />, 'access')} />
                </Route>
              </Route>

              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
          <CookieConsent />
          </Router>

          <Toaster position="top-right" richColors />
          {import.meta.env.DEV && <ReactQueryDevtools initialIsOpen={false} />}
        </QueryClientProvider>
      </HelmetProvider>
    </MotionConfig>
  );
}
