import { Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from './components/layout/Layout';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Spinner } from './components/ui/Spinner';
import { useAuthStore } from './stores/authStore';
import { lazyLoad } from './lib/lazyLoad';

const LoginPage = lazyLoad(() => import('./pages/LoginPage'));
const SignupPage = lazyLoad(() => import('./pages/SignupPage'));
const DashboardPage = lazyLoad(() => import('./pages/DashboardPage'));
const ProductsPage = lazyLoad(() => import('./pages/ProductsPage'));
const ProductDetailPage = lazyLoad(() => import('./pages/ProductDetailPage'));
const POSPage = lazyLoad(() => import('./pages/POSPage'));
const InventoryPage = lazyLoad(() => import('./pages/InventoryPage'));
const DamagedProductsPage = lazyLoad(() => import('./pages/DamagedProductsPage'));
const CategoriesPage = lazyLoad(() => import('./pages/CategoriesPage'));
const BrandsPage = lazyLoad(() => import('./pages/BrandsPage'));
const SuppliersPage = lazyLoad(() => import('./pages/SuppliersPage'));
const CustomersPage = lazyLoad(() => import('./pages/CustomersPage'));
const PurchasesPage = lazyLoad(() => import('./pages/PurchasesPage'));
const PurchaseFormPage = lazyLoad(() => import('./pages/PurchaseFormPage'));
const SalesPage = lazyLoad(() => import('./pages/SalesPage'));
const SaleDetailPage = lazyLoad(() => import('./pages/SaleDetailPage'));
const ReturnsPage = lazyLoad(() => import('./pages/ReturnsPage'));
const ExpensesPage = lazyLoad(() => import('./pages/ExpensesPage'));
const ReportsPage = lazyLoad(() => import('./pages/ReportsPage'));
const NotificationsPage = lazyLoad(() => import('./pages/NotificationsPage'));
const UsersPage = lazyLoad(() => import('./pages/UsersPage'));
const SettingsPage = lazyLoad(() => import('./pages/SettingsPage'));
const BarcodeGeneratorPage = lazyLoad(() => import('./pages/BarcodeGeneratorPage'));
const ZakatPage = lazyLoad(() => import('./pages/ZakatPage'));

function CashierGuard({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user);
  if (user?.role === 'CASHIER') return <Navigate to="/pos" replace />;
  return <>{children}</>;
}

function PageLoader() {
  return (
    <div className="flex items-center justify-center py-24">
      <Spinner size="lg" />
    </div>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <Suspense fallback={<PageLoader />}>
        <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <Layout />
            </ProtectedRoute>
          }
        >
          <Route index element={<CashierGuard><DashboardPage /></CashierGuard>} />
          <Route path="products" element={<ProductsPage />} />
          <Route path="products/:id" element={<ProductDetailPage />} />
          <Route path="pos" element={<POSPage />} />
          <Route path="inventory" element={<InventoryPage />} />
          <Route path="inventory/damaged" element={<DamagedProductsPage />} />
          <Route path="categories" element={<CashierGuard><CategoriesPage /></CashierGuard>} />
          <Route path="brands" element={<CashierGuard><BrandsPage /></CashierGuard>} />
          <Route path="suppliers" element={<CashierGuard><SuppliersPage /></CashierGuard>} />
          <Route path="customers" element={<CashierGuard><CustomersPage /></CashierGuard>} />
          <Route path="purchases" element={<CashierGuard><PurchasesPage /></CashierGuard>} />
          <Route path="purchases/new" element={<CashierGuard><PurchaseFormPage /></CashierGuard>} />
          <Route path="sales" element={<CashierGuard><SalesPage /></CashierGuard>} />
          <Route path="sales/:id" element={<CashierGuard><SaleDetailPage /></CashierGuard>} />
          <Route path="returns" element={<ReturnsPage />} />
          <Route path="expenses" element={<CashierGuard><ExpensesPage /></CashierGuard>} />
          <Route path="reports" element={<CashierGuard><ReportsPage /></CashierGuard>} />
          <Route path="notifications" element={<CashierGuard><NotificationsPage /></CashierGuard>} />
          <Route
            path="users"
            element={
              <ProtectedRoute adminOnly>
                <UsersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="settings"
            element={
              <ProtectedRoute adminOnly>
                <SettingsPage />
              </ProtectedRoute>
            }
          />
          <Route path="barcodes" element={<BarcodeGeneratorPage />} />
          <Route path="zakat" element={<CashierGuard><ZakatPage /></CashierGuard>} />
        </Route>
      </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}

export default App;
