import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ShoppingCart, Package, Tag, Warehouse, Truck, Barcode as BarcodeIcon, Boxes, Ruler, AlertTriangle, Award } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { formatCurrency } from '../lib/format';
import { queryKeys } from '../lib/queryKeys';
import { useAuthStore } from '../stores/authStore';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Spinner } from '../components/ui/Spinner';
import type { Product } from '../types';

export default function ProductDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const isCashier = user?.role === 'CASHIER';
  const [adding, setAdding] = useState(false);

  const { data: product, isLoading } = useQuery({
    queryKey: queryKeys.products.detail(id || ''),
    queryFn: async () => {
      const res = await api.get(`/products/${id}`);
      return res.data.data as Product;
    },
    enabled: !!id,
  });

  const handleAddToCart = () => {
    if (!product || adding) return;
    if (product.stockQuantity <= 0) {
      toast.error('Product is out of stock');
      return;
    }
    setAdding(true);
    toast.success(`${product.name} added to cart`);
    navigate(`/pos?add=${product.id}`);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Spinner size="lg" />
      </div>
    );
  }

  if (!product) {
    return (
      <div className="mx-auto max-w-2xl py-16 text-center">
        <Package className="mx-auto mb-4 h-12 w-12 text-gray-300" />
        <h2 className="text-xl font-bold text-gray-900 dark:text-white">Product not found</h2>
        <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
          The product may have been deleted or you followed an invalid link.
        </p>
        <Button variant="outline" className="mt-6" onClick={() => navigate('/products')} icon={<ArrowLeft className="h-4 w-4" />}>
          Back to Products
        </Button>
      </div>
    );
  }

  const lowStock = product.stockQuantity <= product.minStockLevel;

  const infoRows = [
    { icon: <BarcodeIcon className="h-4 w-4" />, label: 'Barcode', value: product.barcode || '-' },
    { icon: <Boxes className="h-4 w-4" />, label: 'SKU', value: product.sku || '-' },
    { icon: <Tag className="h-4 w-4" />, label: 'Category', value: product.category?.name || '-' },
    { icon: <Award className="h-4 w-4" />, label: 'Brand', value: product.brand?.name || '-' },
    { icon: <Truck className="h-4 w-4" />, label: 'Supplier', value: product.supplier?.name || '-' },
    { icon: <Ruler className="h-4 w-4" />, label: 'Unit', value: product.unit || '-' },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Button variant="outline" size="sm" onClick={() => navigate(-1)} icon={<ArrowLeft className="h-4 w-4" />}>
        Back
      </Button>

      <Card>
        <div className="flex flex-col gap-6 sm:flex-row">
          {/* Image */}
          <div className="flex shrink-0 items-center justify-center">
            {product.image ? (
              <img
                src={product.image}
                alt={product.name}
                className="h-40 w-40 rounded-xl border border-gray-200 object-cover dark:border-gray-600"
              />
            ) : (
              <div className="flex h-40 w-40 items-center justify-center rounded-xl border border-gray-200 bg-gray-50 text-gray-300 dark:border-gray-600 dark:bg-gray-700">
                <Package className="h-16 w-16" />
              </div>
            )}
          </div>

          {/* Details */}
          <div className="flex-1">
            <h2 className="text-2xl font-bold text-gray-900 dark:text-white">{product.name}</h2>
            {product.description && (
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{product.description}</p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <div className="rounded-lg bg-primary-50 px-3 py-1.5 text-lg font-bold text-primary-700 dark:bg-primary-900/30 dark:text-primary-400">
                <span className="flex items-center gap-2">
                  {formatCurrency(product.discountRate > 0 ? Math.round(product.sellingPrice * (1 - product.discountRate / 100) * 100) / 100 : product.sellingPrice)}
                  {product.discountRate > 0 && (
                    <>
                      <span className="text-xs font-normal text-gray-400 line-through">
                        {formatCurrency(product.sellingPrice)}
                      </span>
                      <span className="rounded bg-red-100 px-1 py-0.5 text-[10px] font-bold text-red-600 dark:bg-red-900/30 dark:text-red-400">
                        -{product.discountRate}%
                      </span>
                    </>
                  )}
                </span>
              </div>
              {product.sellingPrice2 != null && product.sellingPrice2 > 0 && (
                <div className="rounded-lg bg-primary-50 px-3 py-1.5 text-lg font-bold text-primary-700 dark:bg-primary-900/30 dark:text-primary-400">
                  <span className="flex items-center gap-2">
                    {formatCurrency((product.discountRate2 ?? 0) > 0 ? Math.round(product.sellingPrice2 * (1 - (product.discountRate2 ?? 0) / 100) * 100) / 100 : product.sellingPrice2)}
                    {(product.discountRate2 ?? 0) > 0 && (
                      <>
                        <span className="text-xs font-normal text-gray-400 line-through">
                          {formatCurrency(product.sellingPrice2)}
                        </span>
                        <span className="rounded bg-red-100 px-1 py-0.5 text-[10px] font-bold text-red-600 dark:bg-red-900/30 dark:text-red-400">
                          -{product.discountRate2}%
                        </span>
                      </>
                    )}
                  </span>
                </div>
              )}
              <div className="rounded-lg bg-green-50 px-3 py-1.5 text-sm font-medium text-green-700 dark:bg-green-900/20 dark:text-green-400">
                {product.stockQuantity} in stock
              </div>
              {lowStock && (
                <div className="inline-flex items-center gap-1 rounded-lg bg-red-50 px-3 py-1.5 text-sm font-medium text-red-700 dark:bg-red-900/20 dark:text-red-400">
                  <AlertTriangle className="h-4 w-4" />
                  Low stock (min {product.minStockLevel})
                </div>
              )}
            </div>

            <div className="mt-5 flex flex-wrap gap-3">
              <Button
                onClick={handleAddToCart}
                disabled={product.stockQuantity <= 0}
                icon={<ShoppingCart className="h-4 w-4" />}
              >
                Add to Cart
              </Button>
              {!isCashier && (
                <Button variant="outline" onClick={() => navigate(`/products?edit=${product.id}`)}>
                  Edit Product
                </Button>
              )}
            </div>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {infoRows.map((row) => (
          <div
            key={row.label}
            className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 dark:border-gray-600 dark:bg-gray-800"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-300">
              {row.icon}
            </span>
            <div className="min-w-0">
              <p className="text-xs text-gray-500 dark:text-gray-400">{row.label}</p>
              <p className="truncate text-sm font-medium text-gray-900 dark:text-white">{row.value}</p>
            </div>
          </div>
        ))}
        <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 dark:border-gray-600 dark:bg-gray-800">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-300">
            <Warehouse className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-xs text-gray-500 dark:text-gray-400">Minimum Stock Level</p>
            <p className="text-sm font-medium text-gray-900 dark:text-white">{product.minStockLevel} {product.unit}</p>
          </div>
        </div>
        {!isCashier && (
          <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 dark:border-gray-600 dark:bg-gray-800">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-300">
              <Boxes className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs text-gray-500 dark:text-gray-400">Cost Price</p>
              <p className="text-sm font-medium text-gray-900 dark:text-white">{formatCurrency(product.costPrice)}</p>
            </div>
          </div>
        )}
      </div>

      {/* Recent stock movements */}
      {(product as unknown as { stockMovements?: { id: string; type: string; quantity: number; notes?: string; createdAt: string }[] }).stockMovements &&
        (
          <Card title="Recent Stock Movements" subtitle="Latest inventory changes for this product">
            <div className="space-y-3">
              {(product as unknown as { stockMovements: { id: string; type: string; quantity: number; notes?: string; createdAt: string }[] }).stockMovements
                .slice(0, 8)
                .map((m) => (
                  <div key={m.id} className="flex items-center justify-between border-b border-gray-100 pb-2 last:border-0 dark:border-gray-700">
                    <div>
                      <span className="inline-block rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-gray-600 dark:bg-gray-700 dark:text-gray-300">
                        {m.type}
                      </span>
                      <span className="ml-2 text-sm text-gray-600 dark:text-gray-300">{m.notes || m.type}</span>
                    </div>
                    <div className="text-right">
                      <span className={`text-sm font-semibold ${m.quantity < 0 ? 'text-red-600' : 'text-green-600'}`}>
                        {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                      </span>
                      <p className="text-xs text-gray-400">{new Date(m.createdAt).toLocaleString()}</p>
                    </div>
                  </div>
                ))}
            </div>
          </Card>
        )}
    </div>
  );
}
