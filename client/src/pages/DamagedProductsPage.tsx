import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ShieldAlert, Package, AlertTriangle, Plus, Search, Pencil, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { queryKeys } from '../lib/queryKeys';
import { useAuthStore } from '../stores/authStore';
import { useDebounce } from '../lib/hooks';
import { Card } from '../components/ui/Card';
import { DataTable } from '../components/ui/DataTable';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { formatCurrency } from '../lib/format';
import type { StockMovement, PaginatedResponse, Product } from '../types';

interface DamagedData {
  movements: StockMovement[];
  summary: {
    totalRecords: number;
    totalQuantity: number;
    totalCost: number;
  };
}

export default function DamagedProductsPage() {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const canManage = user?.role === 'ADMIN' || user?.role === 'STORE_MANAGER';

  const [page, setPage] = useState(1);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ productId: '', quantity: '', notes: '' });
  const [search, setSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [editing, setEditing] = useState<StockMovement | null>(null);
  const [deleting, setDeleting] = useState<StockMovement | null>(null);
  const debouncedSearch = useDebounce(search, 300);

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.inventory.damaged({ page, search: debouncedSearch }),
    queryFn: async () => {
      const res = await api.get(
        `/inventory/damaged?page=${page}&limit=15&search=${encodeURIComponent(debouncedSearch)}`
      );
      return res.data as PaginatedResponse<StockMovement> & { data: DamagedData };
    },
  });

  const { data: products } = useQuery({
    queryKey: queryKeys.products.list({ damagedPage: true }),
    queryFn: async () => {
      const res = await api.get('/products?isActive=true&limit=100');
      return res.data.data as Product[];
    },
  });

  const selectedProduct = products?.find((p) => p.id === form.productId);

  const recordDamage = useMutation({
    mutationFn: async (data: { productId: string; quantity: number; notes?: string }) => {
      const res = await api.post('/inventory/adjust', {
        productId: data.productId,
        quantity: -Math.abs(data.quantity),
        type: 'DAMAGED',
        notes: data.notes,
      });
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory', 'movements'] });
      queryClient.invalidateQueries({ queryKey: queryKeys.inventory.summary });
      queryClient.invalidateQueries({ queryKey: queryKeys.inventory.damaged({}) });
      queryClient.invalidateQueries({ queryKey: queryKeys.products.all });
      toast.success('Damaged stock recorded');
      setShowModal(false);
      setForm({ productId: '', quantity: '', notes: '' });
    },
    onError: (error: Error & { response?: { data?: { message?: string } } }) => {
      toast.error(error.response?.data?.message || 'Failed to record damaged stock');
    },
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['inventory', 'movements'] });
    queryClient.invalidateQueries({ queryKey: queryKeys.inventory.summary });
    queryClient.invalidateQueries({ queryKey: queryKeys.inventory.damaged({}) });
    queryClient.invalidateQueries({ queryKey: queryKeys.products.all });
  };

  const updateDamage = useMutation({
    mutationFn: async (data: { id: string; quantity: number; notes?: string }) => {
      const res = await api.put(`/inventory/damaged/${data.id}`, {
        quantity: data.quantity,
        notes: data.notes,
      });
      return res.data;
    },
    onSuccess: () => {
      invalidateAll();
      toast.success('Damaged record updated');
      setShowModal(false);
      setEditing(null);
      setForm({ productId: '', quantity: '', notes: '' });
    },
    onError: (error: Error & { response?: { data?: { message?: string } } }) => {
      toast.error(error.response?.data?.message || 'Failed to update damaged record');
    },
  });

  const deleteDamage = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.delete(`/inventory/damaged/${id}`);
      return res.data;
    },
    onSuccess: () => {
      invalidateAll();
      toast.success('Damaged record deleted and stock restored');
      setDeleting(null);
    },
    onError: (error: Error & { response?: { data?: { message?: string } } }) => {
      toast.error(error.response?.data?.message || 'Failed to delete damaged record');
    },
  });

  const handleSubmit = () => {
    if (!form.productId) {
      toast.error('Please select a product');
      return;
    }
    const qty = parseInt(form.quantity);
    if (!qty || qty <= 0) {
      toast.error('Please enter a valid quantity');
      return;
    }
    if (!selectedProduct) {
      toast.error('Product not found');
      return;
    }
    if (qty > selectedProduct.stockQuantity && !editing) {
      toast.error(`Insufficient stock. Available: ${selectedProduct.stockQuantity}`);
      return;
    }
    if (editing) {
      updateDamage.mutate({ id: editing.id, quantity: qty, notes: form.notes });
    } else {
      recordDamage.mutate({ productId: form.productId, quantity: qty, notes: form.notes });
    }
  };

  const openModal = () => {
    setEditing(null);
    setForm({ productId: '', quantity: '', notes: '' });
    setProductSearch('');
    setShowModal(true);
  };

  const openEdit = (item: StockMovement) => {
    setEditing(item);
    setForm({
      productId: item.productId,
      quantity: String(Math.abs(item.quantity)),
      notes: item.notes || '',
    });
    setProductSearch('');
    setShowModal(true);
  };

  const selectProduct = (product: Product) => {
    if (product.stockQuantity <= 0) return;
    setForm({ ...form, productId: product.id });
    setProductSearch('');
  };

  const filteredProducts = (products || []).filter((p) => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      (p.sku || '').toLowerCase().includes(q) ||
      (p.barcode || '').toLowerCase().includes(q)
    );
  });

  const columns = [
    {
      key: 'date',
      header: 'Date',
      sortable: true,
      render: (item: StockMovement) => (
        <span className="text-gray-700 dark:text-gray-300">
          {new Date(item.createdAt).toLocaleDateString()}{' '}
          <span className="text-xs text-gray-400">{new Date(item.createdAt).toLocaleTimeString()}</span>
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
      key: 'quantity',
      header: 'Quantity',
      render: (item: StockMovement) => (
        <span className="font-semibold text-red-600 dark:text-red-400">
          -{item.quantity} {item.product?.unit || ''}
        </span>
      ),
    },
    {
      key: 'value',
      header: 'Damaged Value',
      render: (item: StockMovement) => (
        <span className="text-gray-700 dark:text-gray-300">
          {formatCurrency(Math.abs(item.quantity) * (item.product?.costPrice || 0))}
        </span>
      ),
    },
    {
      key: 'notes',
      header: 'Notes',
      render: (item: StockMovement) => (
        <span className="text-gray-600 dark:text-gray-400">{item.notes || '-'}</span>
      ),
    },
    {
      key: 'reference',
      header: 'Reference',
      render: (item: StockMovement) => (
        <span className="text-gray-500 dark:text-gray-400">{item.reference || '-'}</span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Damaged Products</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Record and track damaged stock
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by product name or SKU..."
              className="w-64 rounded-lg border border-gray-300 bg-gray-50 py-2 pl-10 pr-4 text-sm placeholder:text-gray-400 focus:border-primary-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-gray-600 dark:bg-gray-700 dark:text-white dark:placeholder:text-gray-500"
            />
          </div>
          {canManage && (
            <Button
              onClick={openModal}
              icon={<Plus className="h-4 w-4" />}
            >
              Record Damage
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-red-100 dark:bg-red-900/30">
              <ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />
            </div>
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Damaged Records</p>
              <p className="text-2xl font-bold text-gray-900 dark:text-white">
                {data?.data.summary.totalRecords ?? '...'}
              </p>
            </div>
          </div>
        </Card>
        <Card>
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-amber-100 dark:bg-amber-900/30">
              <Package className="h-6 w-6 text-amber-600 dark:text-amber-400" />
            </div>
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Total Quantity Damaged</p>
              <p className="text-2xl font-bold text-gray-900 dark:text-white">
                {data?.data.summary.totalQuantity ?? '...'}
              </p>
            </div>
          </div>
        </Card>
        <Card>
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-red-100 dark:bg-red-900/30">
              <AlertTriangle className="h-6 w-6 text-red-600 dark:text-red-400" />
            </div>
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Damaged Value</p>
              <p className="text-2xl font-bold text-gray-900 dark:text-white">
                {data ? formatCurrency(data.data.summary.totalCost) : '...'}
              </p>
            </div>
          </div>
        </Card>
      </div>

      <Card padding={false}>
        <DataTable
          columns={columns}
          data={(data?.data.movements || []) as StockMovement[]}
          loading={isLoading}
          keyExtractor={(item) => String(item.id)}
          emptyMessage="No damaged products recorded yet"
          actions={
            canManage
              ? [
                  {
                    label: 'Edit',
                    icon: <Pencil className="h-4 w-4" />,
                    onClick: (item) => openEdit(item),
                  },
                  {
                    label: 'Delete',
                    icon: <Trash2 className="h-4 w-4" />,
                    variant: 'danger',
                    onClick: (item) => setDeleting(item),
                  },
                ]
              : undefined
          }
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

      <Modal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title={editing ? 'Edit Damaged Stock' : 'Record Damaged Stock'}
        size="md"
      >
        <div className="space-y-4">
          {editing ? (
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">
                Product
              </label>
              <div className="flex items-center justify-between rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 dark:border-gray-600 dark:bg-gray-700">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-gray-900 dark:text-white">
                    {selectedProduct?.name || editing.product?.name || 'N/A'}
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {selectedProduct?.sku || editing.product?.sku}
                  </p>
                </div>
                <p className="shrink-0 text-xs text-gray-500 dark:text-gray-400">
                  Stock: {selectedProduct?.stockQuantity ?? '...'}
                </p>
              </div>
            </div>
          ) : (
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">
              Product *
            </label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Search product by name or SKU..."
                className="w-full rounded-lg border border-gray-300 bg-gray-50 py-2 pl-10 pr-4 text-sm placeholder:text-gray-400 focus:border-primary-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-gray-600 dark:bg-gray-700 dark:text-white dark:placeholder:text-gray-500"
              />
            </div>
            <div className="mt-2 max-h-48 overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-600">
              {filteredProducts.length === 0 ? (
                <p className="p-3 text-center text-sm text-gray-400">No products found</p>
              ) : (
                filteredProducts.map((p) => {
                  const isSelected = form.productId === p.id;
                  const outOfStock = p.stockQuantity <= 0;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => selectProduct(p)}
                      disabled={outOfStock}
                      className={`flex w-full items-center justify-between gap-2 border-b border-gray-100 px-3 py-2 text-left last:border-0 dark:border-gray-700 ${
                        isSelected
                          ? 'bg-primary-50 dark:bg-primary-900/30'
                          : 'hover:bg-gray-50 dark:hover:bg-gray-700'
                      } ${outOfStock ? 'cursor-not-allowed opacity-40' : ''}`}
                    >
                      <div className="min-w-0">
                        <p className={`truncate text-sm font-medium ${isSelected ? 'text-primary-700 dark:text-primary-400' : 'text-gray-900 dark:text-white'}`}>
                          {p.name}
                        </p>
                        <p className="text-xs text-gray-500 dark:text-gray-400">{p.sku}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-xs text-gray-600 dark:text-gray-300">Stock: {p.stockQuantity}</p>
                        <p className="text-xs text-gray-500 dark:text-gray-400">{formatCurrency(p.costPrice)}/unit</p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
          )}
          {!editing && selectedProduct && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Selected: {selectedProduct.name} - Available stock: {selectedProduct.stockQuantity}{' '}
              {selectedProduct.unit} at cost {formatCurrency(selectedProduct.costPrice)} each
            </p>
          )}
          <Input
            label="Quantity Damaged *"
            type="number"
            min="1"
            value={form.quantity}
            onChange={(e) => setForm({ ...form, quantity: e.target.value })}
            placeholder="Enter quantity"
            required
          />
          <Input
            label="Notes"
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            placeholder="Reason for damage (optional)"
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setShowModal(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleSubmit}
              loading={recordDamage.isPending || updateDamage.isPending}
              icon={<ShieldAlert className="h-4 w-4" />}
            >
              {editing ? 'Save Changes' : 'Record Damage'}
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && deleteDamage.mutate(deleting.id)}
        title="Delete Damaged Record"
        message={`Delete this damaged record for "${deleting?.product?.name || 'this product'}"? The damaged quantity will be restored to stock.`}
        confirmLabel="Delete"
        loading={deleteDamage.isPending}
      />
    </div>
  );
}
