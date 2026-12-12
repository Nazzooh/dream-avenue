import { ChevronDown } from 'lucide-react';
import { motion } from 'motion/react';
import { createContext, ReactNode, useContext, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { AutoLogout } from './AutoLogout';
import { DashboardSidebar } from './DashboardSidebar';
import { DashboardTopbar } from './DashboardTopbar';
import { MobileBottomNav } from './MobileBottomNav';
import { AdminShortcuts } from './AdminShortcuts';
import { useAdminGuard } from '@/hooks/useAdminGuard';

const routeMap: Record<string, { title: string; id: string }> = {
  '/admin': { title: 'Dashboard', id: 'dashboard' },
  '/admin/dashboard': { title: 'Dashboard', id: 'dashboard' },
  '/admin/packages': { title: 'Packages & Pricing', id: 'packages' },
  '/admin/facilities': { title: 'Venue Facilities', id: 'facilities' },
  '/admin/gallery': { title: 'Photo Gallery', id: 'gallery' },
  '/admin/availability': { title: 'Availability Calendar', id: 'availability' },
  '/admin/requests': { title: 'Access Requests', id: 'requests' },
  '/admin/bookings': { title: 'Bookings & Events', id: 'bookings' },
  '/admin/analytics': { title: 'Analytics & Insights', id: 'analytics' },
  '/admin/website-stats': { title: 'Website Statistics', id: 'website-stats' },
  '/admin/partners': { title: 'Partner Network', id: 'partners' },
  '/admin/activity': { title: 'Activity & Audit', id: 'activity' },
  '/admin/tasks': { title: 'Team Tasks', id: 'tasks' },
  '/admin/staff': { title: 'Staff Directory', id: 'staff' },
};

const AdminShellContext = createContext(false);

const formatBuildDate = (value: string, includeTime = false) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return includeTime
    ? date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
    : date.toLocaleDateString('en-IN', { dateStyle: 'medium' });
};

interface AdminLayoutProps {
  children: ReactNode;
}

function AdminWorkspaceFrame({ children }: AdminLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const location = useLocation();
  const { loading, verified, isAdmin, profile } = useAdminGuard();
  const currentRoute = routeMap[location.pathname] || { title: 'Dream Avenue Admin', id: 'dashboard' };

  if (loading || !verified) {
    return (
      <div className="admin-shell-loading">
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ duration: 0.9, repeat: Infinity, ease: 'linear' }}
          className="admin-shell-loading-spinner"
        />
        <p>Preparing your workspace…</p>
      </div>
    );
  }

  if (!isAdmin) return <Navigate to="/admin/login" replace />;

  return (
    <AdminShellContext.Provider value={true}>
      <div className={`admin-container ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
        <AutoLogout />
        <DashboardSidebar
          currentPage={currentRoute.id}
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          isCollapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((collapsed) => !collapsed)}
        />

        <div className="admin-main-content">
          <DashboardTopbar
            pageTitle={currentRoute.title}
            onMenuClick={() => setSidebarOpen((open) => !open)}
          />

          <main id="admin-main-content" className="admin-workspace-main" tabIndex={-1}>
            {children}
            <footer className="admin-workspace-footer">
              <p>
                © {new Date().getFullYear()} Dream Avenue · Designed and developed by{' '}
                <a href="https://nasooh.in" target="_blank" rel="noopener noreferrer">Nasooh</a>
              </p>
              {profile?.role === 'developer' && (
                <details className="admin-build-metadata">
                  <summary className="admin-build-metadata__badge">
                    <span>v{__BUILD_VERSION__}</span>
                    <span>Build info</span>
                    <ChevronDown size={13} aria-hidden="true" />
                  </summary>
                  <div className="admin-build-metadata__panel">
                    <dl>
                      <div><dt>Version tag</dt><dd>v{__BUILD_VERSION__}</dd></div>
                      <div><dt>Last release / commit</dt><dd><time dateTime={__BUILD_COMMIT_DATE__}>{formatBuildDate(__BUILD_COMMIT_DATE__)}</time></dd></div>
                      <div><dt>Build timestamp</dt><dd><time dateTime={__BUILD_TIMESTAMP__}>{formatBuildDate(__BUILD_TIMESTAMP__, true)}</time></dd></div>
                      <div><dt>Commit SHA</dt><dd><code>{__BUILD_COMMIT__}</code></dd></div>
                      <div><dt>Branch</dt><dd>{__BUILD_BRANCH__}</dd></div>
                      <div><dt>Environment</dt><dd>{__BUILD_ENVIRONMENT__}</dd></div>
                    </dl>
                  </div>
                </details>
              )}
            </footer>
          </main>
        </div>

        <MobileBottomNav currentPage={currentRoute.id} />
        <AdminShortcuts />
      </div>
    </AdminShellContext.Provider>
  );
}

/** Persistent parent route for every authenticated admin workspace page. */
export function AdminWorkspaceShell() {
  return <AdminWorkspaceFrame><Outlet /></AdminWorkspaceFrame>;
}

/**
 * Compatibility wrapper for existing admin pages. Inside AdminWorkspaceShell it
 * returns only the page body, so legacy modules cannot create a second shell.
 */
export default function AdminLayout({ children }: AdminLayoutProps) {
  const isInsidePersistentShell = useContext(AdminShellContext);
  return isInsidePersistentShell ? <>{children}</> : <AdminWorkspaceFrame>{children}</AdminWorkspaceFrame>;
}
