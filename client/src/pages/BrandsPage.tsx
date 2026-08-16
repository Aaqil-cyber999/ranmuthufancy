import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Edit, Trash2, Package } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { queryKeys } from '../lib/queryKeys';
import { formatCurrency } from '../lib/format';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { Input } from '../components/ui/Input';
import { DataTable } from '../components/ui/DataTable';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Spinner } from '../components/ui/Spinner';
import type { Brand, Product } from '../types';

export default function BrandsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [showModal, setShowModal] = useState(false);
  const [editingBrand, setEditingBrand] = useState<Brand | null>(null);
  const [deletingBrand, setDeletingBrand] = useState<Brand | null>(null);
  const [selectedBrand, setSelectedBrand] = useState<Brand | null>(null);
  const [name, setName] = useState('');
  const [logo, setLogo] = useState('');

  const { data: brandProducts, isLoading: brandProductsLoading } = useQuery({
    queryKey: ['brands', selectedBrand?.id, 'products'],
    queryFn: async () => {
      const res = await api.get(`/products?brandId=${selectedBrand!.id}&limit=100`);
      return res.data.data as Product[];
    },
    enabled: !!selectedBrand,
  });

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.brands.all,
    queryFn: async () => {
      const res = await api.get('/brands');
      return res.data.data as Brand[];
    },
  });

  const createMutation = useMutation({
    mutationFn: async (data: { name: string; logo?: string }) => api.post('/brands', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.brands.all });
      toast.success('Brand created');
      setShowModal(false);
      resetForm();
    },
    onError: () => toast.error('Failed to create brand'),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: { name: string; logo?: string } }) =>
      api.put(`/brands/${id}`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.brands.all });
      toast.success('Brand updated');
      setShowModal(false);
      resetForm();
    },
    onError: () => toast.error('Failed to update brand'),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => api.delete(`/brands/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.brands.all });
      toast.success('Brand deleted');
      setDeletingBrand(null);
    },
    onError: () => toast.error('Failed to delete brand'),
  });

  const resetForm = () => { setName(''); setLogo(''); setEditingBrand(null); };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingBrand) {
      updateMutation.mutate({ id: editingBrand.id, data: { name, logo } });
    } else {
      createMutation.mutate({ name, logo });
    }
  };

  const columns = [
    { key: 'name', header: 'Name', render: (item: Brand) => <span className="font-medium text-gray-900 dark:text-white">{item.name}</span> },
    { key: 'logo', header: 'Logo', render: (item: Brand) => item.logo ? <img src={item.logo} alt={item.name} className="h-8 w-8 rounded object-cover" /> : <span className="text-gray-400">-</span> },
    {
      key: 'products', header: 'Products',
      render: (item: Brand) => (
        <span className="inline-flex items-center rounded-full bg-primary-100 px-2.5 py-0.5 text-xs font-semibold text-primary-700 dark:bg-primary-900/30 dark:text-primary-400">
          {item._count?.products ?? 0}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Brands</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">Manage product brands</p>
        </div>
        <Button onClick={() => { resetForm(); setShowModal(true); }} icon={<Plus className="h-4 w-4" />}>
          Add Brand
        </Button>
      </div>

      <Card padding={false}>
        <DataTable
          columns={columns}
          data={(data || []) as Brand[]}
          loading={isLoading}
          searchable
          searchPlaceholder="Search brands..."
          searchKeys={['name']}
          keyExtractor={(item) => String(item.id)}
          emptyMessage="No brands found"
          onRowClick={(item) => setSelectedBrand(item as unknown as Brand)}
          actions={[
            { label: 'Edit', icon: <Edit className="h-4 w-4" />, onClick: (item) => { setEditingBrand(item as unknown as Brand); setName(String(item.name)); setLogo(String(item.logo || '')); setShowModal(true); } },
            { label: 'Delete', icon: <Trash2 className="h-4 w-4" />, variant: 'danger', onClick: (item) => setDeletingBrand(item as unknown as Brand) },
          ]}
        />
      </Card>

      <Modal isOpen={showModal} onClose={() => { setShowModal(false); resetForm(); }} title={editingBrand ? 'Edit Brand' : 'Add Brand'}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input label="Brand Name" value={name} onChange={(e) => setName(e.target.value)} required />
          <Input label="Logo URL" value={logo} onChange={(e) => setLogo(e.target.value)} placeholder="Optional logo URL" />
          <div className="flex justify-end gap-3 pt-4">
            <Button type="button" variant="outline" onClick={() => { setShowModal(false); resetForm(); }}>Cancel</Button>
            <Button type="submit" loading={createMutation.isPending || updateMutation.isPending}>
              {editingBrand ? 'Update' : 'Create'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={!!deletingBrand}
        onClose={() => setDeletingBrand(null)}
        onConfirm={() => deletingBrand && deleteMutation.mutate(deletingBrand.id)}
        title="Delete Brand"
        message={`Delete "${deletingBrand?.name}"? This action cannot be undone.`}
        loading={deleteMutation.isPending}
        confirmLabel="Delete"
      />

      {/* Brand Products Modal */}
      <Modal isOpen={!!selectedBrand} onClose={() => setSelectedBrand(null)} title={`${selectedBrand?.name || ''} Products`} size="lg">
        {brandProductsLoading ? (
          <div className="flex items-center justify-center py-8">
            <Spinner />
          </div>
        ) : brandProducts && brandProducts.length > 0 ? (
          <div className="max-h-[60vh] space-y-2 overflow-y-auto">
            {brandProducts.map((p) => (
              <button
                key={p.id}
                onClick={() => { setSelectedBrand(null); navigate(`/products?edit=${p.id}`); }}
                className="flex w-full items-center justify-between gap-3 rounded-lg border border-gray-200 p-3 text-left transition-colors hover:border-primary-300 hover:bg-gray-50 dark:border-gray-600 dark:hover:border-primary-600 dark:hover:bg-gray-700"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-gray-900 dark:text-white">{p.name}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {p.sku} · {p.barcode}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm font-bold text-gray-900 dark:text-white">{formatCurrency(p.sellingPrice)}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Stock: {p.stockQuantity}</p>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-12 text-gray-400">
            <Package className="mb-2 h-8 w-8" />
            <p className="text-sm">No products assigned to this brand</p>
          </div>
        )}
      </Modal>
    </div>
  );
}
