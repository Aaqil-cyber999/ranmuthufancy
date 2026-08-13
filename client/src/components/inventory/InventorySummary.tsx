import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Package,
  Boxes,
  DollarSign,
  AlertTriangle,
  PackageX,
  Activity,
  TrendingUp,
  TrendingDown,
  Calendar,
} from 'lucide-react';
import clsx from 'clsx';
import api from '../../lib/api';
import { queryKeys } from '../../lib/queryKeys';
import { Card } from '../ui/Card';
import { Spinner } from '../ui/Spinner';
import { formatCurrency } from '../../lib/format';

interface MovementProduct {
  id: string;
  name: string;
  sku: string;
  unit: string;
  stockQuantity: number;
  sold: number;
}

export interface InventorySummaryData {
  totalProducts: number;
  totalStockQuantity: number;
  totalStockValue: number;
  lowStockCount: number;
  outOfStockCount: number;
  todayMovements: { total: number; added: number; removed: number };
  fastMoving: { month: MovementProduct[]; today: MovementProduct[] };
  slowMoving: { month: MovementProduct[]; today: MovementProduct[] };
}

const accentStyles: Record<string, string> = {
  blue: 'bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400',
  green: 'bg-green-100 text-green-600 dark:bg-green-900/30 dark:text-green-400',
  emerald: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400',
  amber: 'bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400',
  red: 'bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400',
  purple: 'bg-purple-100 text-purple-600 dark:bg-purple-900/30 dark:text-purple-400',
};

function StatCard({
  icon,
  label,
  value,
  subtitle,
  accent,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  subtitle?: string;
  accent: string;
}) {
  return (
    <Card className="flex flex-col justify-between">
      <div className="flex items-center gap-3">
        <div className={clsx('flex h-10 w-10 shrink-0 items-center justify-center rounded-lg', accentStyles[accent])}>
          {icon}
        </div>
        <p className="text-sm font-medium text-gray-500 dark:text-gray-400">{label}</p>
      </div>
      <div className="mt-4">
        <p className="text-2xl font-bold text-gray-900 dark:text-white">{value}</p>
        {subtitle && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{subtitle}</p>}
      </div>
    </Card>
  );
}

function MovementListCard({
  title,
  icon,
  accent,
  month,
  today,
  emptyHint,
}: {
  title: string;
  icon: ReactNode;
  accent: string;
  month: MovementProduct[];
  today: MovementProduct[];
  emptyHint: string;
}) {
  const [tab, setTab] = useState<'month' | 'today'>('month');
  const items = tab === 'month' ? month : today;

  return (
    <Card
      title={title}
      subtitle={`Ranked by units sold — Last 30 Days / Today`}
      actions={
        <div className="flex rounded-lg border border-gray-300 p-0.5 dark:border-gray-600">
          {(['month', 'today'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={clsx(
                'rounded-md px-3 py-1 text-xs font-medium transition-colors',
                tab === t
                  ? 'bg-primary-600 text-white'
                  : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100'
              )}
            >
              {t === 'month' ? 'Month' : 'Today'}
            </button>
          ))}
        </div>
      }
    >
      {items.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-8 text-center">
          <div className={clsx('mb-3 flex h-12 w-12 items-center justify-center rounded-full', accentStyles[accent])}>
            {icon}
          </div>
          <p className="text-sm text-gray-500 dark:text-gray-400">{emptyHint}</p>
        </div>
      ) : (
        <ol className="divide-y divide-gray-100 dark:divide-gray-700">
          {items.map((item, idx) => (
            <li key={item.id} className="flex items-center gap-3 py-2.5">
              <span
                className={clsx(
                  'flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold',
                  idx < 3
                    ? 'bg-primary-100 text-primary-700 dark:bg-primary-900/40 dark:text-primary-300'
                    : 'bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400'
                )}
              >
                {idx + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-gray-900 dark:text-white">{item.name}</p>
                <p className="truncate text-xs text-gray-500 dark:text-gray-400">
                  {item.sku} · {item.stockQuantity} {item.unit} in stock
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-sm font-semibold text-gray-900 dark:text-white">{item.sold}</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">sold</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

export default function InventorySummary() {
  const { data, isLoading, error } = useQuery({
    queryKey: queryKeys.inventory.summary,
    queryFn: async () => {
      const res = await api.get('/inventory/summary');
      return res.data.data as InventorySummaryData;
    },
  });

  if (isLoading) {
    return (
      <Card className="flex items-center justify-center py-10">
        <Spinner />
      </Card>
    );
  }

  if (error || !data) {
    return (
      <Card className="py-6 text-center text-sm text-red-600 dark:text-red-400">
        Failed to load inventory summary
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <StatCard
          icon={<Package className="h-5 w-5" />}
          label="Total Products"
          value={data.totalProducts.toLocaleString()}
          subtitle="Active products"
          accent="blue"
        />
        <StatCard
          icon={<Boxes className="h-5 w-5" />}
          label="Total Stock Quantity"
          value={data.totalStockQuantity.toLocaleString()}
          subtitle="Units available"
          accent="green"
        />
        <StatCard
          icon={<DollarSign className="h-5 w-5" />}
          label="Total Stock Value"
          value={formatCurrency(data.totalStockValue)}
          subtitle="At purchase price"
          accent="emerald"
        />
        <StatCard
          icon={<AlertTriangle className="h-5 w-5" />}
          label="Low Stock Items"
          value={data.lowStockCount.toLocaleString()}
          subtitle="Below minimum level"
          accent="amber"
        />
        <StatCard
          icon={<PackageX className="h-5 w-5" />}
          label="Out of Stock"
          value={data.outOfStockCount.toLocaleString()}
          subtitle="Zero available"
          accent="red"
        />
        <StatCard
          icon={<Activity className="h-5 w-5" />}
          label="Today's Movements"
          value={data.todayMovements.total.toLocaleString()}
          subtitle={`+${data.todayMovements.added} added / -${data.todayMovements.removed} removed`}
          accent="purple"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <MovementListCard
          title="Fast Moving Stock"
          icon={<TrendingUp className="h-6 w-6" />}
          accent="green"
          month={data.fastMoving.month}
          today={data.fastMoving.today}
          emptyHint="No sales recorded in the selected period"
        />
        <MovementListCard
          title="Slow Moving Stock"
          icon={<TrendingDown className="h-6 w-6" />}
          accent="red"
          month={data.slowMoving.month}
          today={data.slowMoving.today}
          emptyHint="No slow-moving items in the selected period"
        />
      </div>
    </div>
  );
}
