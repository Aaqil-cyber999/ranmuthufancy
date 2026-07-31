import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Edit, Trash2, Phone, Mail } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { formatCurrency } from '../lib/format';
import { queryKeys } from '../lib/queryKeys';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { Input } from '../components/ui/Input';
import { Textarea } from '../components/ui/Textarea';
import { DataTable } from '../components/ui/DataTable';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import type { Supplier, PaginatedResponse, SupplierFilters } from '../types';

const defaultFilters: SupplierFilters = { page: 1, limit: 10 };

export default function SuppliersPage() {
  const queryClient = useQueryClient();
  const [filters, setFilters] = useState<SupplierFilters>(defaultFilters);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [deleting, setDeleting] = useState<Supplier | null>(null);
  const [form, setForm] = useState({ name: '', contactPerson: '', email: '', phone: '', address: '', notes: '' });

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.suppliers.list(filters),
    queryFn: async () => {
      const params = new URLSearchParams();
      if (filters.search) params.set('search', filters.search);
      if (filters.page) params.set('page', String(filters.page));
      if (filters.limit) params.set('limit', String(filters.limit));
      const res = await api.get(`/suppliers?${params}`);
      return res.data as PaginatedResponse<Supplier>;
    },
  });

  const createMutation = useMutation({
    mutationFn: async (d: typeof form) => api.post('/suppliers', d),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: queryKeys.suppliers.all }); toast.success('Supplier created'); setShowModal(false); resetForm(); },
    onError: () => toast.error('Failed to create supplier'),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: typeof form }) => api.put(`/suppliers/${id}`, data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: queryKeys.suppliers.all }); toast.success('Supplier updated'); setShowModal(false); resetForm(); },
    onError: () => toast.error('Failed to update supplier'),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => api.delete(`/suppliers/${id}`),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: queryKeys.suppliers.all }); toast.success('Supplier deleted'); setDeleting(null); },
    onError: () => toast.error('Failed to delete supplier'),
  });

  const resetForm = () => { setForm({ name: '', contactPerson: '', email: '', phone: '', address: '', notes: '' }); setEditing(null); };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editing) updateMutation.mutate({ id: editing.id, data: form });
    else createMutation.mutate(form);
  };

  const columns = [
    { key: 'name', header: 'Supplier', render: (item: Supplier) => <div><p className="font-medium text-gray-900 dark:text-white">{item.name}</p>{item.contactPerson && <p className="text-xs text-gray-500 dark:text-gray-400">{item.contactPerson}</p>}</div> },
    { key: 'phone', header: 'Contact', render: (item: Supplier) => <div className="flex flex-col gap-0.5">{item.phone && <span className="flex items-center gap-1 text-sm text-gray-600 dark:text-gray-400"><Phone className="h-3 w-3" />{item.phone}</span>}{item.email && <span className="flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400"><Mail className="h-3 w-3" />{item.email}</span>}</div> },
    { key: 'status', header: 'Status', render: (item: Supplier) => <StatusBadge status={item.isActive ? 'active' : 'inactive'} /> },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Suppliers</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">Manage your suppliers</p>
        </div>
        <Button onClick={() => { resetForm(); setShowModal(true); }} icon={<Plus className="h-4 w-4" />}>Add Supplier</Button>
      </div>

      <Card padding={false}>
        <DataTable
          columns={columns}
          data={(data?.data || []) as Supplier[]}
          loading={isLoading}
          searchable
          searchPlaceholder="Search suppliers..."
          searchKeys={['name', 'contactPerson', 'phone', 'email']}
          keyExtractor={(item) => String(item.id)}
          emptyMessage="No suppliers found"
          actions={[
            { label: 'Edit', icon: <Edit className="h-4 w-4" />, onClick: (item) => { const s = item as unknown as Supplier; setEditing(s); setForm({ name: s.name, contactPerson: s.contactPerson || '', email: s.email || '', phone: s.phone, address: s.address || '', notes: s.notes || '' }); setShowModal(true); } },
            { label: 'Delete', icon: <Trash2 className="h-4 w-4" />, variant: 'danger', onClick: (item) => setDeleting(item as unknown as Supplier) },
          ]}
          pagination={data?.pagination ? { currentPage: data.pagination.page, totalPages: data.pagination.totalPages, totalItems: data.pagination.total, itemsPerPage: data.pagination.limit, onPageChange: (p) => setFilters({ ...filters, page: p }) } : undefined}
        />
      </Card>

      <Modal isOpen={showModal} onClose={() => { setShowModal(false); resetForm(); }} title={editing ? 'Edit Supplier' : 'Add Supplier'} size="lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label="Supplier Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            <Input label="Contact Person" value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
            <Input label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </div>
          <Textarea label="Notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={2} />
          <div className="flex justify-end gap-3 pt-4">
            <Button type="button" variant="outline" onClick={() => { setShowModal(false); resetForm(); }}>Cancel</Button>
            <Button type="submit" loading={createMutation.isPending || updateMutation.isPending}>{editing ? 'Update' : 'Create'}</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog isOpen={!!deleting} onClose={() => setDeleting(null)} onConfirm={() => deleting && deleteMutation.mutate(deleting.id)} title="Delete Supplier" message={`Delete "${deleting?.name}"? This action cannot be undone.`} loading={deleteMutation.isPending} confirmLabel="Delete" />
    </div>
  );
}
