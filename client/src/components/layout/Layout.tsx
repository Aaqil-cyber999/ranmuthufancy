import { Outlet, useLocation } from 'react-router-dom';
import clsx from 'clsx';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { ErrorBoundary } from '../ErrorBoundary';
import { useUIStore } from '../../stores/uiStore';
import { useAuthStore } from '../../stores/authStore';

export function Layout() {
  const { sidebarCollapsed } = useUIStore();
  const user = useAuthStore((s) => s.user);
  const location = useLocation();
  const isCashier = user?.role === 'CASHIER';
  const isPosPage = location.pathname === '/pos';

  const hideChrome = isCashier && isPosPage;

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-50 via-gray-50 to-primary-100/70 dark:from-gray-950 dark:via-gray-900 dark:to-primary-950/40">
      {!hideChrome && <Sidebar />}
      <div
        className={clsx(
          'transition-all duration-300',
          !hideChrome && (sidebarCollapsed ? 'lg:ml-16' : 'lg:ml-64')
        )}
      >
        {!hideChrome && <Header />}
        <main className={clsx(hideChrome ? 'p-0' : 'p-6')}>
          <ErrorBoundary>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
