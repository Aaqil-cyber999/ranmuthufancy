import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Edit, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { queryKeys } from '../lib/queryKeys';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { Input } from '../components/ui/Input';
import { DataTable } from '../components/ui/DataTable';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import type { Brand } from '../types';

export default function BrandsPage() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [editingBrand, setEditingBrand] = useState<Brand | null>(null);
  const [deletingBrand, setDeletingBrand] = useState<Brand | null>(null);
  const [name, setName] = useState('');
  const [logo, setLogo] = useState('');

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
    </div>
  );
}
