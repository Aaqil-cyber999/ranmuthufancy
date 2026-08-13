import { useQuery } from '@tanstack/react-query';
import {
  DollarSign,
  ShoppingCart,
  Package,
  Users,
  TrendingUp,
  AlertTriangle,
  Warehouse,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import api from '../lib/api';
import { formatCurrency } from '../lib/format';
import { queryKeys } from '../lib/queryKeys';
import { StatsCard } from '../components/ui/StatsCard';
import { Card } from '../components/ui/Card';
import { Spinner } from '../components/ui/Spinner';
import type { DashboardData } from '../types';

const CHART_COLORS = ['#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6'];

export default function DashboardPage() {
  const { data: dashboard, isLoading } = useQuery({
    queryKey: queryKeys.reports.dashboard,
    queryFn: async () => {
      const res = await api.get('/reports/dashboard');
      return res.data.data as DashboardData;
    },
    refetchInterval: 60000,
  });

  const parseNum = (v: string | number | undefined) => {
    if (v === undefined || v === null) return 0;
    return typeof v === 'string' ? parseFloat(v) || 0 : v;
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Spinner size="lg" />
      </div>
    );
  }

  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const monthLabel = new Date().toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });

  const totalSales = parseNum(dashboard?.monthlySales?.revenue);
  const todaySales = parseNum(dashboard?.todaySales?.revenue);
  const netProfit = dashboard?.profit || 0;
  const totalExpenses = parseNum(dashboard?.monthlyExpenses?.total);
  const totalStockValue = parseNum(dashboard?.totalStockValue?.total);
  const lowStockCount = dashboard?.lowStockProducts?.length || 0;

  return (
    <div className="space-y-6">
      {/* Stats Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatsCard
          icon={<DollarSign className="h-6 w-6" />}
          label="Total Sales (Monthly)"
          value={formatCurrency(totalSales)}
          subtitle={monthLabel}
          accent="blue"
        />
        <StatsCard
          icon={<ShoppingCart className="h-6 w-6" />}
          label="Today's Sales"
          value={formatCurrency(todaySales)}
          subtitle={todayLabel}
          accent="blue"
        />
        <StatsCard
          icon={<Package className="h-6 w-6" />}
          label="Total Products"
          value={dashboard?.totalProducts || 0}
          accent="indigo"
        />
        <StatsCard
          icon={<Users className="h-6 w-6" />}
          label="Total Customers"
          value={dashboard?.totalCustomers || 0}
          accent="purple"
        />
      </div>

      {/* Second row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatsCard
          icon={<TrendingUp className="h-6 w-6" />}
          label="Net Profit"
          value={formatCurrency(netProfit)}
          accent="green"
        />
        <StatsCard
          icon={<DollarSign className="h-6 w-6" />}
          label="Total Expenses (Monthly)"
          value={formatCurrency(totalExpenses)}
          accent="amber"
        />
        <StatsCard
          icon={<Warehouse className="h-6 w-6" />}
          label="Total Stock Value"
          value={formatCurrency(totalStockValue)}
          accent="sky"
        />
        <StatsCard
          icon={<AlertTriangle className="h-6 w-6" />}
          label="Low Stock Items"
          value={lowStockCount}
          accent="red"
        />
      </div>

      {/* Top Products Chart */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Top Selling Products">
          {dashboard?.topProducts && dashboard.topProducts.length > 0 ? (
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={dashboard.topProducts.map((p) => ({ name: p.name, revenue: p.totalRevenue, quantity: p.totalQty }))}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="name" fontSize={12} tickLine={false} />
                <YAxis fontSize={12} tickLine={false} />
                <Tooltip />
                <Bar dataKey="revenue" fill="#3b82f6" radius={[4, 4, 0, 0]} name="Revenue" />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p className="py-4 text-center text-sm text-gray-500 dark:text-gray-400">
              No sales data yet
            </p>
          )}
        </Card>

        {/* Top Products List */}
        <Card title="Top Products">
          {dashboard?.topProducts && dashboard.topProducts.length > 0 ? (
            <div className="space-y-3">
              {dashboard.topProducts.map((product, idx) => (
                <div key={product.id} className="flex items-center gap-3">
                  <div
                    className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-white"
                    style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                  >
                    {idx + 1}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="truncate text-sm font-medium text-gray-900 dark:text-white">
                      {product.name}
                    </p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {product.totalQty} sold
                    </p>
                  </div>
                  <p className="text-sm font-semibold text-gray-900 dark:text-white">
                    {formatCurrency(product.totalRevenue)}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="py-4 text-center text-sm text-gray-500 dark:text-gray-400">
              No sales data yet
            </p>
          )}
        </Card>
      </div>

      {/* Bottom section */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Recent Sales */}
        <Card title="Recent Sales">
          {dashboard?.recentSales && dashboard.recentSales.length > 0 ? (
            <div className="space-y-3">
              {dashboard.recentSales.map((sale) => (
                <div key={sale.id} className="flex items-center justify-between">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-gray-900 dark:text-white">
                      {sale.invoiceNumber}
                    </p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {sale.customer?.name || 'Walk-in'}
                    </p>
                  </div>
                  <p className="text-sm font-semibold text-gray-900 dark:text-white">
                    {formatCurrency(parseNum(sale.totalAmount))}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="py-4 text-center text-sm text-gray-500 dark:text-gray-400">
              No recent sales
            </p>
          )}
        </Card>

        {/* Low Stock Alert */}
        <Card title="Low Stock Alert">
          {dashboard?.lowStockProducts && dashboard.lowStockProducts.length > 0 ? (
            <div className="space-y-3">
              {dashboard.lowStockProducts.map((product) => (
                <div key={product.id} className="flex items-center gap-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-red-100 dark:bg-red-900/30">
                    <AlertTriangle className="h-4 w-4 text-red-600 dark:text-red-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="truncate text-sm font-medium text-gray-900 dark:text-white">
                      {product.name}
                    </p>
                    <p className="text-xs text-red-500 dark:text-red-400">
                      {product.stockQuantity} remaining (min: {product.minStockLevel})
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="py-4 text-center text-sm text-gray-500 dark:text-gray-400">
              All products are well stocked
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}
