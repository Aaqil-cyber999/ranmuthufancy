import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Package, Search, DollarSign, Warehouse } from 'lucide-react';
import api from '../lib/api';
import { formatCurrency } from '../lib/format';
import { queryKeys } from '../lib/queryKeys';
import { Card } from '../components/ui/Card';
import { Spinner } from '../components/ui/Spinner';
import type { Product } from '../types';

export default function ControlPanelPage() {
  const [search, setSearch] = useState('');

  const { data: productsData, isLoading } = useQuery({
    queryKey: queryKeys.products.all,
    queryFn: async () => {
      const res = await api.get('/products?limit=500&isActive=true');
      return res.data.data as Product[];
    },
  });

  const products = useMemo(() => {
    if (!productsData) return [];
    let list = Array.isArray(productsData) ? productsData : [];
    if (search) {
      const q = search.toLowerCase();
      list = list.filter((p) => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || p.barcode?.includes(q));
    }
    return list;
  }, [productsData, search]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Spinner size="lg" />
      </div>
    );
  }

  const totalStock = products.reduce((s, p) => s + p.stockQuantity, 0);
  const totalValue = products.reduce((s, p) => s + p.sellingPrice * p.stockQuantity, 0);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Control Panel</h2>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-100 dark:bg-blue-900/30">
              <Package className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Total Products</p>
              <p className="text-xl font-bold text-gray-900 dark:text-white">{products.length}</p>
            </div>
          </div>
        </Card>
        <Card>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-purple-100 dark:bg-purple-900/30">
              <Warehouse className="h-5 w-5 text-purple-600 dark:text-purple-400" />
            </div>
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Total Stock</p>
              <p className="text-xl font-bold text-gray-900 dark:text-white">{totalStock}</p>
            </div>
          </div>
        </Card>
        <Card>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-green-100 dark:bg-green-900/30">
              <DollarSign className="h-5 w-5 text-green-600 dark:text-green-400" />
            </div>
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Stock Value</p>
              <p className="text-xl font-bold text-gray-900 dark:text-white">{formatCurrency(totalValue)}</p>
            </div>
          </div>
        </Card>
      </div>

      <Card title="Products">
        <div className="mb-4 relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products..."
            className="w-full rounded-lg border border-gray-300 bg-gray-50 py-2 pl-10 pr-4 text-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 dark:border-gray-700">
                <th className="pb-3 text-left font-medium text-gray-500 dark:text-gray-400">Name</th>
                <th className="pb-3 text-right font-medium text-gray-500 dark:text-gray-400">SKU</th>
                <th className="pb-3 text-right font-medium text-gray-500 dark:text-gray-400">Stock</th>
                <th className="pb-3 text-right font-medium text-gray-500 dark:text-gray-400">Price</th>
              </tr>
            </thead>
            <tbody>
              {products.map((product) => (
                <tr key={product.id} className="border-b border-gray-100 dark:border-gray-800">
                  <td className="py-2.5 text-gray-900 dark:text-white">{product.name}</td>
                  <td className="py-2.5 text-right font-mono text-xs text-gray-500">{product.sku}</td>
                  <td className="py-2.5 text-right font-medium text-gray-900 dark:text-white">
                    {product.stockQuantity} {product.unit}
                  </td>
                  <td className="py-2.5 text-right text-green-600 dark:text-green-400">
                    {formatCurrency(product.sellingPrice)}
                  </td>
                </tr>
              ))}
              {products.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-gray-400">No products found</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
