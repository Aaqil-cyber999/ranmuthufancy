import { useQuery } from '@tanstack/react-query';
import { Calculator, Printer, Download, Package, TrendingUp } from 'lucide-react';
import api from '../lib/api';
import { formatCurrency } from '../lib/format';
import { Card } from '../components/ui/Card';
import { Spinner } from '../components/ui/Spinner';
import type { Product } from '../types';

const ZAKAT_RATE = 0.025;

export default function ZakatPage() {
  const { data: products, isLoading } = useQuery({
    queryKey: ['zakat', 'products'],
    queryFn: async () => {
      const all: Product[] = [];
      let page = 1;
      while (true) {
        const res = await api.get(`/products?page=${page}&limit=100&isActive=true`);
        const items = res.data.data as Product[];
        all.push(...items);
        if (items.length < 100) break;
        page++;
      }
      return all;
    },
  });

  if (isLoading) {
    return <div className="flex items-center justify-center py-20"><Spinner size="lg" /></div>;
  }

  const items = (products || []).filter((p) => p.stockQuantity > 0);

  const totalStockValue = items.reduce((sum, p) => sum + p.sellingPrice * p.stockQuantity, 0);
  const totalCostValue = items.reduce((sum, p) => sum + p.costPrice * p.stockQuantity, 0);
  const totalProfit = totalStockValue - totalCostValue;
  const zakatAmount = totalStockValue * ZAKAT_RATE;

  // Group by category
  const categoryMap = new Map<string, { name: string; quantity: number; value: number; zakat: number }>();
  for (const p of items) {
    const catName = p.category?.name || 'Uncategorized';
    const existing = categoryMap.get(catName) || { name: catName, quantity: 0, value: 0, zakat: 0 };
    existing.quantity += p.stockQuantity;
    existing.value += p.sellingPrice * p.stockQuantity;
    existing.zakat = existing.value * ZAKAT_RATE;
    categoryMap.set(catName, existing);
  }
  const categories = Array.from(categoryMap.values()).sort((a, b) => b.value - a.value);

  const handlePrint = () => {
    const w = window.open('', '_blank', 'width=800,height=600');
    if (!w) return;
    w.document.write(`<!DOCTYPE html><html><head><title>Zakat Calculator</title>
      <style>
        *{margin:0;padding:0;box-sizing:border-box}
        body{font-family:Arial,sans-serif;padding:15mm;color:#111}
        h1{text-align:center;font-size:22px;margin-bottom:4px}
        .subtitle{text-align:center;color:#666;font-size:12px;margin-bottom:20px}
        .summary{display:flex;gap:20px;margin-bottom:20px;justify-content:center}
        .stat{text-align:center;padding:15px 25px;border:2px solid #3b82f6;border-radius:8px;min-width:160px}
        .stat.zakat{border-color:#f59e0b;background:#fffbeb}
        .stat .label{font-size:11px;color:#666;text-transform:uppercase;letter-spacing:1px}
        .stat .value{font-size:22px;font-weight:bold;margin-top:4px}
        .stat.zakat .value{color:#d97706;font-size:28px}
        table{width:100%;border-collapse:collapse;font-size:12px;margin-top:15px}
        th{background:#f3f4f6;padding:8px;text-align:left;border-bottom:2px solid #d1d5db;font-size:11px;text-transform:uppercase}
        td{padding:7px 8px;border-bottom:1px solid #e5e7eb}
        tr:last-child td{border-bottom:2px solid #d1d5db;font-weight:bold}
        .right{text-align:right}
        .footer{margin-top:20px;padding-top:10px;border-top:1px solid #ccc;text-align:center;font-size:10px;color:#888}
        @media print{@page{size:A4 portrait;margin:12mm}}
      </style></head><body>
      <h1>Zakat on Trading Stock</h1>
      <p class="subtitle">Calculated at ${ZAKAT_RATE * 100}% of Total Selling Value of Inventory | ${new Date().toLocaleDateString()}</p>
      <div class="summary">
        <div class="stat"><div class="label">Total Stock Value</div><div class="value">${totalStockValue.toLocaleString()}</div></div>
        <div class="stat"><div class="label">Total Items</div><div class="value">${items.reduce((s, p) => s + p.stockQuantity, 0).toLocaleString()}</div></div>
        <div class="stat zakat"><div class="label">Zakat Due (${ZAKAT_RATE * 100}%)</div><div class="value">${zakatAmount.toLocaleString()}</div></div>
      </div>
      <table>
        <thead><tr><th>Category</th><th class="right">Qty</th><th class="right">Stock Value</th><th class="right">Zakat</th></tr></thead>
        <tbody>
          ${categories.map(c => `<tr><td>${c.name}</td><td class="right">${c.quantity}</td><td class="right">Rs. ${c.value.toLocaleString()}</td><td class="right">Rs. ${c.zakat.toLocaleString()}</td></tr>`).join('')}
          <tr><td><strong>TOTAL</strong></td><td class="right"><strong>${items.reduce((s, p) => s + p.stockQuantity, 0)}</strong></td><td class="right"><strong>Rs. ${totalStockValue.toLocaleString()}</strong></td><td class="right"><strong>Rs. ${zakatAmount.toLocaleString()}</strong></td></tr>
        </tbody>
      </table>
      <div class="footer">Zakat rate: 2.5% of total selling price of trading stock (Nisab threshold applies)</div>
      <script>setTimeout(()=>window.print(),500)</script>
      </body></html>`);
    w.document.close();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Zakat Calculator</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            2.5% of total selling value of trading stock
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={handlePrint} className="flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700">
            <Printer className="h-4 w-4" /> Print Report
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-100 dark:bg-blue-900/30">
              <Package className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400">Total Products</p>
              <p className="text-xl font-bold text-gray-900 dark:text-white">{items.length}</p>
            </div>
          </div>
        </Card>
        <Card>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-purple-100 dark:bg-purple-900/30">
              <Package className="h-5 w-5 text-purple-600 dark:text-purple-400" />
            </div>
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400">Total Units in Stock</p>
              <p className="text-xl font-bold text-gray-900 dark:text-white">{items.reduce((s, p) => s + p.stockQuantity, 0).toLocaleString()}</p>
            </div>
          </div>
        </Card>
        <Card>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-green-100 dark:bg-green-900/30">
              <TrendingUp className="h-5 w-5 text-green-600 dark:text-green-400" />
            </div>
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400">Total Stock Value (Selling)</p>
              <p className="text-xl font-bold text-green-600 dark:text-green-400">{formatCurrency(totalStockValue)}</p>
            </div>
          </div>
        </Card>
        <Card>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-100 dark:bg-amber-900/30">
              <Calculator className="h-5 w-5 text-amber-600 dark:text-amber-400" />
            </div>
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400">Zakat Due (2.5%)</p>
              <p className="text-2xl font-bold text-amber-600 dark:text-amber-400">{formatCurrency(zakatAmount)}</p>
            </div>
          </div>
        </Card>
      </div>

      {/* Zakat Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Zakat Formula Card */}
        <Card title="Zakat Calculation" className="lg:col-span-1">
          <div className="space-y-4">
            <div className="rounded-lg bg-amber-50 p-4 dark:bg-amber-900/20">
              <p className="text-sm font-medium text-amber-800 dark:text-amber-300">Formula</p>
              <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                Zakat = Total Selling Value of Stock x 2.5%
              </p>
            </div>
            <div className="space-y-3">
              <div className="flex justify-between text-sm">
                <span className="text-gray-500 dark:text-gray-400">Stock Value (Selling)</span>
                <span className="font-medium text-gray-900 dark:text-white">{formatCurrency(totalStockValue)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500 dark:text-gray-400">Stock Value (Cost)</span>
                <span className="font-medium text-gray-900 dark:text-white">{formatCurrency(totalCostValue)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500 dark:text-gray-400">Potential Profit</span>
                <span className="font-medium text-green-600 dark:text-green-400">{formatCurrency(totalProfit)}</span>
              </div>
              <div className="border-t border-gray-200 pt-3 dark:border-gray-700">
                <div className="flex justify-between">
                  <span className="text-sm font-bold text-gray-900 dark:text-white">Zakat Due (2.5%)</span>
                  <span className="text-lg font-bold text-amber-600 dark:text-amber-400">{formatCurrency(zakatAmount)}</span>
                </div>
              </div>
            </div>
          </div>
        </Card>

        {/* Category Breakdown */}
        <Card title="Breakdown by Category" className="lg:col-span-2">
          {categories.length === 0 ? (
            <p className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">No stock available</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-700">
                    <th className="pb-2 font-medium text-gray-500 dark:text-gray-400">Category</th>
                    <th className="pb-2 text-right font-medium text-gray-500 dark:text-gray-400">Qty</th>
                    <th className="pb-2 text-right font-medium text-gray-500 dark:text-gray-400">Stock Value</th>
                    <th className="pb-2 text-right font-medium text-gray-500 dark:text-gray-400">Zakat (2.5%)</th>
                    <th className="pb-2 text-right font-medium text-gray-500 dark:text-gray-400">%</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {categories.map((cat) => (
                    <tr key={cat.name}>
                      <td className="py-2.5 font-medium text-gray-900 dark:text-white">{cat.name}</td>
                      <td className="py-2.5 text-right text-gray-600 dark:text-gray-400">{cat.quantity.toLocaleString()}</td>
                      <td className="py-2.5 text-right font-medium text-gray-900 dark:text-white">{formatCurrency(cat.value)}</td>
                      <td className="py-2.5 text-right font-medium text-amber-600 dark:text-amber-400">{formatCurrency(cat.zakat)}</td>
                      <td className="py-2.5 text-right text-gray-500 dark:text-gray-400">
                        {totalStockValue > 0 ? ((cat.value / totalStockValue) * 100).toFixed(1) : 0}%
                      </td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-gray-300 dark:border-gray-600">
                    <td className="py-2.5 font-bold text-gray-900 dark:text-white">TOTAL</td>
                    <td className="py-2.5 text-right font-bold text-gray-900 dark:text-white">{items.reduce((s, p) => s + p.stockQuantity, 0).toLocaleString()}</td>
                    <td className="py-2.5 text-right font-bold text-gray-900 dark:text-white">{formatCurrency(totalStockValue)}</td>
                    <td className="py-2.5 text-right font-bold text-amber-600 dark:text-amber-400">{formatCurrency(zakatAmount)}</td>
                    <td className="py-2.5 text-right font-bold text-gray-900 dark:text-white">100%</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {/* Top Items by Zakat Value */}
      <Card title="Top Items by Zakat Value">
        {items.length === 0 ? (
          <p className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">No stock available</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-700">
                  <th className="pb-2 font-medium text-gray-500 dark:text-gray-400">#</th>
                  <th className="pb-2 font-medium text-gray-500 dark:text-gray-400">Product</th>
                  <th className="pb-2 font-medium text-gray-500 dark:text-gray-400">Category</th>
                  <th className="pb-2 text-right font-medium text-gray-500 dark:text-gray-400">Qty</th>
                  <th className="pb-2 text-right font-medium text-gray-500 dark:text-gray-400">Price</th>
                  <th className="pb-2 text-right font-medium text-gray-500 dark:text-gray-400">Value</th>
                  <th className="pb-2 text-right font-medium text-gray-500 dark:text-gray-400">Zakat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {items
                  .map((p) => ({
                    ...p,
                    value: p.sellingPrice * p.stockQuantity,
                    zakat: p.sellingPrice * p.stockQuantity * ZAKAT_RATE,
                  }))
                  .sort((a, b) => b.value - a.value)
                  .slice(0, 20)
                  .map((p, idx) => (
                    <tr key={p.id}>
                      <td className="py-2 text-gray-400">{idx + 1}</td>
                      <td className="py-2">
                        <p className="font-medium text-gray-900 dark:text-white">{p.name}</p>
                        <p className="text-xs text-gray-500 dark:text-gray-400">{p.sku}</p>
                      </td>
                      <td className="py-2 text-gray-500 dark:text-gray-400">{p.category?.name || '-'}</td>
                      <td className="py-2 text-right text-gray-900 dark:text-white">{p.stockQuantity}</td>
                      <td className="py-2 text-right text-gray-900 dark:text-white">{formatCurrency(p.sellingPrice)}</td>
                      <td className="py-2 text-right font-medium text-gray-900 dark:text-white">{formatCurrency(p.value)}</td>
                      <td className="py-2 text-right font-medium text-amber-600 dark:text-amber-400">{formatCurrency(p.zakat)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
