import { Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from './components/layout/Layout';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { useAuthStore } from './stores/authStore';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import ProductsPage from './pages/ProductsPage';
import POSPage from './pages/POSPage';
import InventoryPage from './pages/InventoryPage';
import CategoriesPage from './pages/CategoriesPage';
import BrandsPage from './pages/BrandsPage';
import SuppliersPage from './pages/SuppliersPage';
import CustomersPage from './pages/CustomersPage';
import PurchasesPage from './pages/PurchasesPage';
import PurchaseFormPage from './pages/PurchaseFormPage';
import SalesPage from './pages/SalesPage';
import SaleDetailPage from './pages/SaleDetailPage';
import ReturnsPage from './pages/ReturnsPage';
import ExpensesPage from './pages/ExpensesPage';
import ReportsPage from './pages/ReportsPage';
import NotificationsPage from './pages/NotificationsPage';
import UsersPage from './pages/UsersPage';
import SettingsPage from './pages/SettingsPage';
import BarcodeGeneratorPage from './pages/BarcodeGeneratorPage';
import ZakatPage from './pages/ZakatPage';
import ControlPanelPage from './pages/ControlPanelPage';

function CashierGuard({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user);
  if (user?.role === 'CASHIER') return <Navigate to="/pos" replace />;
  return <>{children}</>;
}

function CashierOnly({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user);
  if (user?.role !== 'CASHIER') return <Navigate to="/" replace />;
  return <>{children}</>;
}

function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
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
        <Route path="pos" element={<POSPage />} />
        <Route path="inventory" element={<InventoryPage />} />
        <Route path="categories" element={<CashierGuard><CategoriesPage /></CashierGuard>} />
        <Route path="brands" element={<CashierGuard><BrandsPage /></CashierGuard>} />
        <Route path="suppliers" element={<CashierGuard><SuppliersPage /></CashierGuard>} />
        <Route path="customers" element={<CashierGuard><CustomersPage /></CashierGuard>} />
        <Route path="purchases" element={<CashierGuard><PurchasesPage /></CashierGuard>} />
        <Route path="purchases/new" element={<CashierGuard><PurchaseFormPage /></CashierGuard>} />
        <Route path="sales" element={<CashierGuard><SalesPage /></CashierGuard>} />
        <Route path="sales/:id" element={<CashierGuard><SaleDetailPage /></CashierGuard>} />
        <Route path="returns" element={<CashierGuard><ReturnsPage /></CashierGuard>} />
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
        <Route path="control-panel" element={<CashierOnly><ControlPanelPage /></CashierOnly>} />
      </Route>
    </Routes>
  );
}

export default App;
