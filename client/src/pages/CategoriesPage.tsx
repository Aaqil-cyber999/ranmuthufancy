import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Edit, Trash2, Package } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { queryKeys } from '../lib/queryKeys';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { Input } from '../components/ui/Input';
import { Textarea } from '../components/ui/Textarea';
import { DataTable } from '../components/ui/DataTable';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Spinner } from '../components/ui/Spinner';
import { formatCurrency } from '../lib/format';
import type { Category, Product } from '../types';

export default function CategoriesPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [showModal, setShowModal] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [deletingCategory, setDeletingCategory] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<Category | null>(null);

  const { data: categoryProducts, isLoading: productsLoading } = useQuery({
    queryKey: ['categories', selectedCategory?.id, 'products'],
    queryFn: async () => {
      const res = await api.get(`/products?categoryId=${selectedCategory?.id}&limit=100`);
      return res.data.data as Product[];
    },
    enabled: !!selectedCategory,
  });

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.categories.all,
    queryFn: async () => {
      const res = await api.get('/categories');
      return res.data.data as Category[];
    },
  });

  const createMutation = useMutation({
    mutationFn: async (data: { name: string; description?: string }) => api.post('/categories', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.categories.all });
      toast.success('Category created');
      setShowModal(false);
      resetForm();
    },
    onError: () => toast.error('Failed to create category'),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: { name: string; description?: string } }) =>
      api.put(`/categories/${id}`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.categories.all });
      toast.success('Category updated');
      setShowModal(false);
      resetForm();
    },
    onError: () => toast.error('Failed to update category'),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => api.delete(`/categories/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.categories.all });
      toast.success('Category deleted');
      setDeletingCategory(null);
    },
    onError: () => toast.error('Failed to delete category'),
  });

  const resetForm = () => { setName(''); setDescription(''); setEditingCategory(null); };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingCategory) {
      updateMutation.mutate({ id: editingCategory.id, data: { name, description } });
    } else {
      createMutation.mutate({ name, description });
    }
  };

  const columns = [
    {
      key: 'name',
      header: 'Name',
      render: (item: Category) => (
        <span className="font-medium text-gray-900 dark:text-white">{item.name}</span>
      ),
    },
    { key: 'description', header: 'Description', render: (item: Category) => <span className="text-gray-600 dark:text-gray-400">{item.description || '-'}</span> },
    {
      key: 'products',
      header: 'Products',
      render: (item: Category) => (
        <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-medium text-blue-800 dark:bg-blue-900 dark:text-blue-200">
          <Package className="h-3 w-3" />
          {item._count?.products ?? 0}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Categories</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">Manage product categories</p>
        </div>
        <Button onClick={() => { resetForm(); setShowModal(true); }} icon={<Plus className="h-4 w-4" />}>
          Add Category
        </Button>
      </div>

      <Card padding={false}>
        <DataTable
          columns={columns}
          data={(data || []) as Category[]}
          loading={isLoading}
          searchable
          searchPlaceholder="Search categories..."
          searchKeys={['name']}
          keyExtractor={(item) => String(item.id)}
          onRowClick={(item) => setSelectedCategory(item as Category)}
          emptyMessage="No categories found"
          actions={[
            { label: 'Edit', icon: <Edit className="h-4 w-4" />, onClick: (item) => { setEditingCategory(item as unknown as Category); setName(String(item.name)); setDescription(String(item.description || '')); setShowModal(true); } },
            { label: 'Delete', icon: <Trash2 className="h-4 w-4" />, variant: 'danger', onClick: (item) => setDeletingCategory(item as unknown as Category) },
          ]}
        />
      </Card>

      <Modal isOpen={showModal} onClose={() => { setShowModal(false); resetForm(); }} title={editingCategory ? 'Edit Category' : 'Add Category'}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input label="Category Name" value={name} onChange={(e) => setName(e.target.value)} required />
          <Textarea label="Description" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
          <div className="flex justify-end gap-3 pt-4">
            <Button type="button" variant="outline" onClick={() => { setShowModal(false); resetForm(); }}>Cancel</Button>
            <Button type="submit" loading={createMutation.isPending || updateMutation.isPending}>
              {editingCategory ? 'Update' : 'Create'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={!!selectedCategory} onClose={() => setSelectedCategory(null)} title={`Products in "${selectedCategory?.name ?? ''}"`} size="lg">
        {productsLoading ? (
          <div className="flex justify-center py-12"><Spinner /></div>
        ) : !categoryProducts?.length ? (
          <div className="py-12 text-center">
            <Package className="mx-auto mb-3 h-10 w-10 text-gray-400" />
            <p className="text-gray-600 dark:text-gray-400">No products in this category yet.</p>
          </div>
        ) : (
          <div className="max-h-[60vh] space-y-2 overflow-y-auto">
            {categoryProducts.map((p) => (
              <button
                key={p.id}
                onClick={() => { setSelectedCategory(null); navigate(`/products?edit=${p.id}`); }}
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
        )}
      </Modal>

      <ConfirmDialog
        isOpen={!!deletingCategory}
        onClose={() => setDeletingCategory(null)}
        onConfirm={() => deletingCategory && deleteMutation.mutate(deletingCategory.id)}
        title="Delete Category"
        message={`Delete "${deletingCategory?.name}"? Products in this category will become uncategorized.`}
        loading={deleteMutation.isPending}
        confirmLabel="Delete"
      />
    </div>
  );
}
