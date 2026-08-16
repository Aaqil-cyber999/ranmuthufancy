import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowUp, ArrowDown, RefreshCw, Filter, History, Package, AlertTriangle, ArrowLeft } from 'lucide-react';
import api from '../lib/api';
import { queryKeys } from '../lib/queryKeys';
import { useAuthStore } from '../stores/authStore';
import { Card } from '../components/ui/Card';
import { DataTable } from '../components/ui/DataTable';
import { Select } from '../components/ui/Select';
import { DatePicker } from '../components/ui/DatePicker';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Button } from '../components/ui/Button';
import InventorySummary from '../components/inventory/InventorySummary';
import { formatCurrency } from '../lib/format';
import type { StockMovement, PaginatedResponse, Product } from '../types';

export default function InventoryPage() {
  const user = useAuthStore((s) => s.user);
  const isCashier = user?.role === 'CASHIER';
  const [showHistory, setShowHistory] = useState(false);

  const [page, setPage] = useState(1);
  const [type, setType] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  const queryParams = new URLSearchParams({ page: String(page), limit: '15' });
  if (type) queryParams.set('type', type);
  if (startDate) queryParams.set('startDate', startDate);
  if (endDate) queryParams.set('endDate', endDate);

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.inventory.movements({ page, type, startDate, endDate }),
    queryFn: async () => {
      const res = await api.get(`/inventory/movements?${queryParams}`);
      return res.data as PaginatedResponse<StockMovement>;
    },
    enabled: !isCashier || showHistory,
  });

  const { data: summary } = useQuery({
    queryKey: queryKeys.products.list({ inventorySummary: true }),
    queryFn: async () => {
      const [productsRes, lowStockRes] = await Promise.all([
        api.get('/products?isActive=true&limit=1'),
        api.get('/products/low-stock'),
      ]);
      return {
        totalProducts: (productsRes.data.pagination?.total as number) ?? 0,
        lowStock: (lowStockRes.data.data as Product[]) ?? [],
      };
    },
    enabled: isCashier && !showHistory,
  });

  const getMovementIcon = (t: string) => {
    switch (t) {
      case 'PURCHASE':
      case 'TRANSFER_IN':
      case 'RETURN':
        return <ArrowDown className="h-4 w-4 text-green-500" />;
      case 'SALE':
      case 'TRANSFER_OUT':
      case 'DAMAGED':
      case 'EXPIRED':
        return <ArrowUp className="h-4 w-4 text-red-500" />;
      default:
        return <RefreshCw className="h-4 w-4 text-blue-500" />;
    }
  };

  const movementColumns = [
    {
      key: 'date',
      header: 'Date',
      sortable: true,
      render: (item: StockMovement) => (
        <span className="text-gray-700 dark:text-gray-300">
          {new Date(item.createdAt).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: 'product',
      header: 'Product',
      render: (item: StockMovement) => (
        <div>
          <p className="font-medium text-gray-900 dark:text-white">{item.product?.name || 'N/A'}</p>
          <p className="text-xs text-gray-500 dark:text-gray-400">{item.product?.sku}</p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      render: (item: StockMovement) => (
        <div className="flex items-center gap-2">
          {getMovementIcon(item.type)}
          <StatusBadge status={item.type} />
        </div>
      ),
    },
    {
      key: 'quantity',
      header: 'Quantity',
      render: (item: StockMovement) => (
        <span className={['SALE', 'TRANSFER_OUT', 'DAMAGED', 'EXPIRED'].includes(item.type) ? 'text-red-600 dark:text-red-400' : 'text-green-600 dark:text-green-400'}>
          {['SALE', 'TRANSFER_OUT', 'DAMAGED', 'EXPIRED'].includes(item.type) ? '-' : '+'}{item.quantity}
        </span>
      ),
    },
    {
      key: 'reference',
      header: 'Reference',
      render: (item: StockMovement) => (
        <span className="text-gray-600 dark:text-gray-400">{item.reference || '-'}</span>
      ),
    },
  ];

  const lowStockColumns = [
    {
      key: 'name',
      header: 'Product',
      render: (item: Product) => (
        <div>
          <p className="font-medium text-gray-900 dark:text-white">{item.name}</p>
          <p className="text-xs text-gray-500 dark:text-gray-400">{item.sku}</p>
        </div>
      ),
    },
    {
      key: 'stockQuantity',
      header: 'Stock',
      render: (item: Product) => (
        <span className="font-medium text-red-600 dark:text-red-400">
          {item.stockQuantity} {item.unit}
        </span>
      ),
    },
    {
      key: 'minStockLevel',
      header: 'Min Level',
      render: (item: Product) => (
        <span className="text-gray-600 dark:text-gray-400">{item.minStockLevel}</span>
      ),
    },
    {
      key: 'sellingPrice',
      header: 'Price',
      render: (item: Product) => (
        <span className="text-gray-700 dark:text-gray-300">{formatCurrency(item.sellingPrice)}</span>
      ),
    },
  ];

  if (isCashier && !showHistory) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Inventory</h2>
            <p className="text-sm text-gray-500 dark:text-gray-400">Stock overview</p>
          </div>
          <Button
            onClick={() => setShowHistory(true)}
            icon={<History className="h-4 w-4" />}
          >
            History
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Card accent="blue">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-blue-100 dark:bg-blue-900/30">
                <Package className="h-6 w-6 text-blue-600 dark:text-blue-400" />
              </div>
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">Total Products</p>
                <p className="text-2xl font-bold text-gray-900 dark:text-white">
                  {summary ? summary.totalProducts : '...'}
                </p>
              </div>
            </div>
          </Card>
          <Card accent="amber">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-amber-100 dark:bg-amber-900/30">
                <AlertTriangle className="h-6 w-6 text-amber-600 dark:text-amber-400" />
              </div>
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">Low Stock Products</p>
                <p className="text-2xl font-bold text-gray-900 dark:text-white">
                  {summary ? summary.lowStock.length : '...'}
                </p>
              </div>
            </div>
          </Card>
        </div>

        <Card
          title="Low Stock Products"
          subtitle="Products at or below their minimum stock level"
          padding={false}
        >
          <DataTable
            columns={lowStockColumns}
            data={(summary?.lowStock ?? []) as Product[]}
            loading={!summary}
            keyExtractor={(item) => String(item.id)}
            emptyMessage="No low stock products"
          />
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {isCashier ? (
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Inventory Movements</h2>
            <p className="text-sm text-gray-500 dark:text-gray-400">Track stock movements and adjustments</p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              onClick={() => setShowHistory(false)}
              icon={<ArrowLeft className="h-4 w-4" />}
            >
              Back
            </Button>
            <button
              onClick={() => setShowFilters(!showFilters)}
              className="flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700"
            >
              <Filter className="h-4 w-4" />
              Filters
            </button>
          </div>
        </div>
      ) : (
        <>
          <div>
            <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Inventory</h2>
            <p className="text-sm text-gray-500 dark:text-gray-400">Overview of stock levels, value, and movement history</p>
          </div>
          <InventorySummary />
          <div className="flex items-center justify-between pt-2">
            <div>
              <h3 className="text-xl font-bold text-gray-900 dark:text-white">Inventory Movements</h3>
              <p className="text-sm text-gray-500 dark:text-gray-400">Track stock movements and adjustments</p>
            </div>
            <button
              onClick={() => setShowFilters(!showFilters)}
              className="flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700"
            >
              <Filter className="h-4 w-4" />
              Filters
            </button>
          </div>
        </>
      )}

      {showFilters && (
        <Card>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Select
              label="Movement Type"
              value={type}
              onChange={(e) => { setType(e.target.value); setPage(1); }}
              options={[
                { value: 'PURCHASE', label: 'Purchase' },
                { value: 'SALE', label: 'Sale' },
                { value: 'RETURN', label: 'Return' },
                { value: 'ADJUSTMENT', label: 'Adjustment' },
                { value: 'TRANSFER_IN', label: 'Transfer In' },
                { value: 'TRANSFER_OUT', label: 'Transfer Out' },
                { value: 'DAMAGED', label: 'Damaged' },
                { value: 'EXPIRED', label: 'Expired' },
                { value: 'MANUAL', label: 'Manual' },
              ]}
              placeholder="All Types"
            />
            <DatePicker
              label="Start Date"
              value={startDate}
              onChange={(e) => { setStartDate(e.target.value); setPage(1); }}
            />
            <DatePicker
              label="End Date"
              value={endDate}
              onChange={(e) => { setEndDate(e.target.value); setPage(1); }}
            />
          </div>
        </Card>
      )}

      <Card padding={false}>
        <DataTable
          columns={movementColumns}
          data={(data?.data || []) as StockMovement[]}
          loading={isLoading}
          keyExtractor={(item) => String(item.id)}
          emptyMessage="No inventory movements found"
          pagination={
            data?.pagination
              ? {
                  currentPage: data.pagination.page,
                  totalPages: data.pagination.totalPages,
                  totalItems: data.pagination.total,
                  itemsPerPage: data.pagination.limit,
                  onPageChange: setPage,
                }
              : undefined
          }
        />
      </Card>
    </div>
  );
}
