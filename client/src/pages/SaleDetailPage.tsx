import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Printer } from 'lucide-react';
import api from '../lib/api';
import { queryKeys } from '../lib/queryKeys';
import { formatCurrency } from '../lib/format';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Spinner } from '../components/ui/Spinner';
import type { Sale } from '../types';

export default function SaleDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data: sale, isLoading } = useQuery({
    queryKey: queryKeys.sales.detail(id!),
    queryFn: async () => {
      const res = await api.get(`/sales/${id}`);
      return res.data.data as Sale;
    },
    enabled: !!id,
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Spinner size="lg" />
      </div>
    );
  }

  if (!sale) {
    return (
      <div className="py-20 text-center">
        <p className="text-gray-500 dark:text-gray-400">Sale not found</p>
        <Button variant="outline" onClick={() => navigate('/sales')} className="mt-4">Go Back</Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <button onClick={() => navigate('/sales')} className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Sale {sale.invoiceNumber}</h2>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {new Date(sale.createdAt).toLocaleString()}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={sale.status} />
          <Button variant="outline" icon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>Print</Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          {/* Items */}
          <Card title="Sale Items">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-700">
                    <th className="pb-2 text-left font-medium text-gray-500 dark:text-gray-400">Product</th>
                    <th className="pb-2 text-right font-medium text-gray-500 dark:text-gray-400">Price</th>
                    <th className="pb-2 text-right font-medium text-gray-500 dark:text-gray-400">Qty</th>
                    <th className="pb-2 text-right font-medium text-gray-500 dark:text-gray-400">Discount</th>
                    <th className="pb-2 text-right font-medium text-gray-500 dark:text-gray-400">Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {sale.items.map((item) => (
                    <tr key={item.id} className="border-b border-gray-100 dark:border-gray-800">
                      <td className="py-3">
                        <p className="font-medium text-gray-900 dark:text-white">{item.product?.name || 'Unknown'}</p>
                        <p className="text-xs text-gray-500 dark:text-gray-400">{item.product?.sku}</p>
                      </td>
                      <td className="py-3 text-right text-gray-700 dark:text-gray-300">{formatCurrency(item.unitPrice)}</td>
                      <td className="py-3 text-right text-gray-700 dark:text-gray-300">{item.quantity}</td>
                      <td className="py-3 text-right text-gray-700 dark:text-gray-300">{formatCurrency(item.discount)}</td>
                      <td className="py-3 text-right font-medium text-gray-900 dark:text-white">{formatCurrency(item.subtotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Payments - paidAmount and changeAmount from sale */}
          <Card title="Payment Info">
            <div className="space-y-2 text-sm">
              <div className="flex justify-between text-gray-600 dark:text-gray-400">
                <span>Payment Method</span>
                <span className="capitalize">{sale.paymentMethod?.replace('_', ' ') || 'N/A'}</span>
              </div>
              <div className="flex justify-between text-green-600 dark:text-green-400">
                <span>Paid Amount</span>
                <span>{formatCurrency(sale.paidAmount)}</span>
              </div>
              {sale.changeAmount > 0 && (
                <div className="flex justify-between text-gray-600 dark:text-gray-400">
                  <span>Change</span>
                  <span>{formatCurrency(sale.changeAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-gray-600 dark:text-gray-400">
                <span>Payment Status</span>
                <span className="capitalize">{sale.paymentStatus}</span>
              </div>
            </div>
          </Card>
        </div>

        {/* Summary */}
        <div className="space-y-6">
          <Card title="Order Summary">
            <div className="space-y-3 text-sm">
              <div className="flex justify-between text-gray-600 dark:text-gray-400">
                <span>Subtotal</span>
                <span>{formatCurrency(sale.subtotal)}</span>
              </div>
              <div className="flex justify-between text-gray-600 dark:text-gray-400">
                <span>Discount</span>
                <span>-{formatCurrency(sale.discountAmount)}</span>
              </div>
              <div className="border-t border-gray-200 pt-3 dark:border-gray-700">
                <div className="flex justify-between text-lg font-bold text-gray-900 dark:text-white">
                  <span>Total</span>
                  <span>{formatCurrency(sale.totalAmount)}</span>
                </div>
              </div>
              <div className="flex justify-between text-green-600 dark:text-green-400">
                <span>Paid</span>
                <span>{formatCurrency(sale.paidAmount)}</span>
              </div>
              {sale.totalAmount - sale.paidAmount > 0 && (
                <div className="flex justify-between text-red-600 dark:text-red-400">
                  <span>Due</span>
                  <span>{formatCurrency(sale.totalAmount - sale.paidAmount)}</span>
                </div>
              )}
            </div>
          </Card>

          <Card title="Customer Info">
            {sale.customer ? (
              <div className="space-y-2 text-sm">
                <p className="font-medium text-gray-900 dark:text-white">{sale.customer.name}</p>
                {sale.customer.phone && <p className="text-gray-600 dark:text-gray-400">{sale.customer.phone}</p>}
                {sale.customer.email && <p className="text-gray-600 dark:text-gray-400">{sale.customer.email}</p>}
              </div>
            ) : (
              <p className="text-sm text-gray-500 dark:text-gray-400">Walk-in Customer</p>
            )}
          </Card>

          {sale.notes && (
            <Card title="Notes">
              <p className="text-sm text-gray-600 dark:text-gray-400">{sale.notes}</p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
