import React, { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import clsx from 'clsx';
import {
  LayoutDashboard,
  ShoppingCart,
  Package,
  Tags,
  Award,
  Warehouse,
  Truck,
  ShoppingBag,
  Users,
  UserCircle,
  RotateCcw,
  Receipt,
  BarChart3,
  Bell,
  Settings,
  LogOut,
  Sun,
  Moon,
  ChevronLeft,
  ChevronRight,
  X,
  Barcode,
  Calculator,
  ShieldAlert,
} from 'lucide-react';
import { useUIStore } from '../../stores/uiStore';
import { useAuthStore } from '../../stores/authStore';

interface NavItem {
  label: string;
  path: string;
  icon: React.ReactNode;
  adminOnly?: boolean;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const navigation: NavGroup[] = [
  {
    title: 'Main',
    items: [
      { label: 'Dashboard', path: '/', icon: <LayoutDashboard className="h-5 w-5" /> },
      { label: 'POS', path: '/pos', icon: <ShoppingCart className="h-5 w-5" /> },
    ],
  },
  {
    title: 'Products',
    items: [
      { label: 'Products', path: '/products', icon: <Package className="h-5 w-5" /> },
      { label: 'Barcode Generator', path: '/barcodes', icon: <Barcode className="h-5 w-5" /> },
      { label: 'Categories', path: '/categories', icon: <Tags className="h-5 w-5" /> },
      { label: 'Brands', path: '/brands', icon: <Award className="h-5 w-5" /> },
    ],
  },
  {
    title: 'Inventory',
    items: [
      { label: 'Inventory', path: '/inventory', icon: <Warehouse className="h-5 w-5" /> },
      { label: 'Damaged Products', path: '/inventory/damaged', icon: <ShieldAlert className="h-5 w-5" /> },
      { label: 'Suppliers', path: '/suppliers', icon: <Truck className="h-5 w-5" /> },
      { label: 'Purchases', path: '/purchases', icon: <ShoppingBag className="h-5 w-5" />, adminOnly: true },
    ],
  },
  {
    title: 'Sales',
    items: [
      { label: 'Sales', path: '/sales', icon: <Receipt className="h-5 w-5" /> },
      { label: 'Returns', path: '/returns', icon: <RotateCcw className="h-5 w-5" /> },
    ],
  },
  {
    title: 'Finance',
    items: [
      { label: 'Expenses', path: '/expenses', icon: <Receipt className="h-5 w-5" />, adminOnly: true },
      { label: 'Reports', path: '/reports', icon: <BarChart3 className="h-5 w-5" />, adminOnly: true },
      { label: 'Zakat Calculator', path: '/zakat', icon: <Calculator className="h-5 w-5" /> },
    ],
  },
  {
    title: 'Admin',
    items: [
      { label: 'Customers', path: '/customers', icon: <UserCircle className="h-5 w-5" /> },
      { label: 'Users', path: '/users', icon: <Users className="h-5 w-5" />, adminOnly: true },
      { label: 'Notifications', path: '/notifications', icon: <Bell className="h-5 w-5" /> },
      { label: 'Settings', path: '/settings', icon: <Settings className="h-5 w-5" />, adminOnly: true },
    ],
  },
];

export function Sidebar() {
  const location = useLocation();
  const { sidebarOpen, setSidebarOpen, sidebarCollapsed, toggleSidebarCollapse, darkMode, toggleDarkMode } =
    useUIStore();
  const { user, logout } = useAuthStore();
  const [hoveredItem, setHoveredItem] = useState<string | null>(null);

  const isAdmin = user?.role === 'ADMIN' || user?.role === 'STORE_MANAGER';
  const isCashier = user?.role === 'CASHIER';

  const renderNavItem = (item: NavItem) => {
    if (item.adminOnly && !isAdmin) return null;

    const isActive = location.pathname === item.path;
    const isCollapsed = sidebarCollapsed;

    return (
      <NavLink
        key={item.path}
        to={item.path}
        onMouseEnter={() => setHoveredItem(item.path)}
        onMouseLeave={() => setHoveredItem(null)}
        onClick={() => {
          if (window.innerWidth < 1024) setSidebarOpen(false);
        }}
        className={clsx(
          'relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
          isActive
            ? 'bg-gradient-to-r from-primary-500 to-primary-600 text-white shadow-sm shadow-primary-600/30 dark:from-primary-600 dark:to-primary-700'
            : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100',
          isCollapsed && 'justify-center px-2'
        )}
        title={isCollapsed ? item.label : undefined}
      >
        <span className="shrink-0">{item.icon}</span>
        {!isCollapsed && <span className="truncate">{item.label}</span>}
        {isCollapsed && hoveredItem === item.path && (
          <div className="absolute left-full ml-2 z-50 rounded-lg bg-gray-900 px-3 py-1.5 text-xs font-medium text-white shadow-lg whitespace-nowrap">
            {item.label}
          </div>
        )}
      </NavLink>
    );
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white dark:bg-sidebar-dark">
      {/* Logo */}
      <div className={clsx(
        'flex items-center border-b border-gray-200 dark:border-gray-700',
        sidebarCollapsed ? 'justify-center px-2 py-4' : 'justify-between px-4 py-4'
      )}>
        {!sidebarCollapsed && (
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-primary-400 to-primary-600 text-white font-bold text-sm shadow-sm shadow-primary-600/30">
              QB
            </div>
            <span className="text-lg font-bold text-gray-900 dark:text-white">QuickBill</span>
          </div>
        )}
        {sidebarCollapsed && (
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-600 text-white font-bold text-sm">
            QB
          </div>
        )}
        <button
          onClick={toggleSidebarCollapse}
          className={clsx(
            'rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800 dark:hover:text-gray-300',
            sidebarCollapsed && 'hidden'
          )}
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          onClick={toggleSidebarCollapse}
          className={clsx(
            'rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800 dark:hover:text-gray-300',
            !sidebarCollapsed && 'hidden'
          )}
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4">
        {isCashier ? (
          <div className="mb-4">
            <div className="space-y-0.5">
              {navigation
                .flatMap((group) => group.items)
                .filter((item) => ['/pos', '/products', '/barcodes', '/inventory', '/inventory/damaged', '/returns'].includes(item.path))
                .map((item) => renderNavItem(item))}
            </div>
          </div>
        ) : (
          navigation.map((group) => (
            <div key={group.title} className="mb-4">
              {!sidebarCollapsed && (
                <h3 className="mb-2 px-3 text-xs font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">
                  {group.title}
                </h3>
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => renderNavItem(item))}
              </div>
            </div>
          ))
        )}
      </nav>

      {/* Bottom Actions */}
      <div className={clsx(
        'border-t border-gray-200 dark:border-gray-700',
        sidebarCollapsed ? 'px-2 py-3' : 'px-3 py-3'
      )}>
        {/* Dark Mode Toggle */}
        <button
          onClick={toggleDarkMode}
          className={clsx(
            'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-gray-600 transition-colors',
            'hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100',
            sidebarCollapsed && 'justify-center px-2'
          )}
        >
          {darkMode ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          {!sidebarCollapsed && <span>{darkMode ? 'Light Mode' : 'Dark Mode'}</span>}
        </button>

        {/* User Info */}
        {!sidebarCollapsed && user && (
          <div className="mt-2 flex items-center gap-3 rounded-lg px-3 py-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-primary-400 to-primary-600 text-white text-sm font-medium shadow-sm shadow-primary-600/30 dark:from-primary-500 dark:to-primary-700">
              {(user.firstName || '').charAt(0).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <p className="truncate text-sm font-medium text-gray-900 dark:text-white">
                {user.firstName} {user.lastName}
              </p>
              <p className="truncate text-xs text-gray-500 dark:text-gray-400 capitalize">
                {user.role}
              </p>
            </div>
            <button
              onClick={logout}
              className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-red-600 dark:hover:bg-gray-800 dark:hover:text-red-400"
              title="Logout"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        )}
        {sidebarCollapsed && (
          <button
            onClick={logout}
            className="mt-2 flex w-full items-center justify-center rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-red-600 dark:hover:bg-gray-800 dark:hover:text-red-400"
            title="Logout"
          >
            <LogOut className="h-5 w-5" />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={clsx(
          'fixed inset-y-0 left-0 z-30 hidden lg:flex flex-col border-r border-gray-200 bg-white transition-all duration-300 dark:border-gray-700 dark:bg-sidebar-dark',
          sidebarCollapsed ? 'w-16' : 'w-64'
        )}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 z-50 w-64 bg-white shadow-xl dark:bg-sidebar-dark">
            <button
              onClick={() => setSidebarOpen(false)}
              className="absolute right-3 top-3 rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
