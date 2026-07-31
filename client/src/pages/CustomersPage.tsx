import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Edit, Trash2, Phone, Mail } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { queryKeys } from '../lib/queryKeys';
import { formatCurrency } from '../lib/format';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { Input } from '../components/ui/Input';
import { Textarea } from '../components/ui/Textarea';
import { DataTable } from '../components/ui/DataTable';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import type { Customer, PaginatedResponse, CustomerFilters } from '../types';

const defaultFilters: CustomerFilters = { page: 1, limit: 10 };

export default function CustomersPage() {
  const queryClient = useQueryClient();
  const [filters, setFilters] = useState<CustomerFilters>(defaultFilters);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [deleting, setDeleting] = useState<Customer | null>(null);
  const [form, setForm] = useState({ name: '', email: '', phone: '', address: '' });

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.customers.list(filters),
    queryFn: async () => {
      const params = new URLSearchParams();
      if (filters.search) params.set('search', filters.search);
      if (filters.page) params.set('page', String(filters.page));
      if (filters.limit) params.set('limit', String(filters.limit));
      const res = await api.get(`/customers?${params}`);
      return res.data as PaginatedResponse<Customer>;
    },
  });

  const createMutation = useMutation({
    mutationFn: async (d: typeof form) => api.post('/customers', d),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: queryKeys.customers.all }); toast.success('Customer created'); setShowModal(false); resetForm(); },
    onError: () => toast.error('Failed to create customer'),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: typeof form }) => api.put(`/customers/${id}`, data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: queryKeys.customers.all }); toast.success('Customer updated'); setShowModal(false); resetForm(); },
    onError: () => toast.error('Failed to update customer'),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => api.delete(`/customers/${id}`),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: queryKeys.customers.all }); toast.success('Customer deleted'); setDeleting(null); },
    onError: () => toast.error('Failed to delete customer'),
  });

  const resetForm = () => { setForm({ name: '', email: '', phone: '', address: '' }); setEditing(null); };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editing) updateMutation.mutate({ id: editing.id, data: form });
    else createMutation.mutate(form);
  };

  const columns = [
    { key: 'name', header: 'Customer', render: (item: Customer) => <span className="font-medium text-gray-900 dark:text-white">{item.name}</span> },
    { key: 'contact', header: 'Contact', render: (item: Customer) => <div className="flex flex-col gap-0.5">{item.phone && <span className="flex items-center gap-1 text-sm text-gray-600 dark:text-gray-400"><Phone className="h-3 w-3" />{item.phone}</span>}{item.email && <span className="flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400"><Mail className="h-3 w-3" />{item.email}</span>}</div> },
    { key: 'creditBalance', header: 'Credit Balance', render: (item: Customer) => <span className={`font-medium ${item.creditBalance > 0 ? 'text-green-600 dark:text-green-400' : 'text-gray-900 dark:text-white'}`}>{formatCurrency(item.creditBalance)}</span> },
    { key: 'loyaltyPoints', header: 'Loyalty Points', render: (item: Customer) => <span className="text-gray-600 dark:text-gray-400">{item.loyaltyPoints}</span> },
    { key: 'status', header: 'Status', render: (item: Customer) => <StatusBadge status={item.isActive ? 'active' : 'inactive'} /> },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Customers</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">Manage your customers</p>
        </div>
        <Button onClick={() => { resetForm(); setShowModal(true); }} icon={<Plus className="h-4 w-4" />}>Add Customer</Button>
      </div>

      <Card padding={false}>
        <DataTable
          columns={columns}
          data={(data?.data || []) as Customer[]}
          loading={isLoading}
          searchable
          searchPlaceholder="Search customers..."
          searchKeys={['name', 'phone', 'email']}
          keyExtractor={(item) => String(item.id)}
          emptyMessage="No customers found"
          actions={[
            { label: 'Edit', icon: <Edit className="h-4 w-4" />, onClick: (item) => { const c = item as unknown as Customer; setEditing(c); setForm({ name: c.name, email: c.email || '', phone: c.phone || '', address: c.address || '' }); setShowModal(true); } },
            { label: 'Delete', icon: <Trash2 className="h-4 w-4" />, variant: 'danger', onClick: (item) => setDeleting(item as unknown as Customer) },
          ]}
          pagination={data?.pagination ? { currentPage: data.pagination.page, totalPages: data.pagination.totalPages, totalItems: data.pagination.total, itemsPerPage: data.pagination.limit, onPageChange: (p) => setFilters({ ...filters, page: p }) } : undefined}
        />
      </Card>

      <Modal isOpen={showModal} onClose={() => { setShowModal(false); resetForm(); }} title={editing ? 'Edit Customer' : 'Add Customer'} size="lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label="Customer Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            <Input label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <Input label="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </div>
          <div className="flex justify-end gap-3 pt-4">
            <Button type="button" variant="outline" onClick={() => { setShowModal(false); resetForm(); }}>Cancel</Button>
            <Button type="submit" loading={createMutation.isPending || updateMutation.isPending}>{editing ? 'Update' : 'Create'}</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog isOpen={!!deleting} onClose={() => setDeleting(null)} onConfirm={() => deleting && deleteMutation.mutate(deleting.id)} title="Delete Customer" message={`Delete "${deleting?.name}"? This action cannot be undone.`} loading={deleteMutation.isPending} confirmLabel="Delete" />
    </div>
  );
}
