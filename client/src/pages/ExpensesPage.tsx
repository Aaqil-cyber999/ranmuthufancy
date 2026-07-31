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
import { Select } from '../components/ui/Select';
import { Textarea } from '../components/ui/Textarea';
import { DatePicker } from '../components/ui/DatePicker';
import { DataTable } from '../components/ui/DataTable';
import { formatCurrency } from '../lib/format';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import type { Expense, PaginatedResponse, ExpenseFilters } from '../types';

const expenseCategories = [
  'RENT', 'ELECTRICITY', 'SALARIES', 'FUEL', 'INTERNET', 'MAINTENANCE',
  'SUPPLIES', 'MISCELLANEOUS',
];

const defaultFilters: ExpenseFilters = { page: 1, limit: 10 };

export default function ExpensesPage() {
  const queryClient = useQueryClient();
  const [filters, setFilters] = useState<ExpenseFilters>(defaultFilters);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [deleting, setDeleting] = useState<Expense | null>(null);
  const [form, setForm] = useState({ description: '', amount: 0, category: '', date: new Date().toISOString().split('T')[0], notes: '' });

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.expenses.list(filters),
    queryFn: async () => {
      const params = new URLSearchParams();
      if (filters.search) params.set('search', filters.search);
      if (filters.category) params.set('category', filters.category);
      if (filters.startDate) params.set('startDate', filters.startDate);
      if (filters.endDate) params.set('endDate', filters.endDate);
      if (filters.page) params.set('page', String(filters.page));
      if (filters.limit) params.set('limit', String(filters.limit));
      const res = await api.get(`/expenses?${params}`);
      return res.data as PaginatedResponse<Expense>;
    },
  });

  const createMutation = useMutation({
    mutationFn: async (d: typeof form) => api.post('/expenses', d),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all }); toast.success('Expense added'); setShowModal(false); resetForm(); },
    onError: () => toast.error('Failed to add expense'),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: typeof form }) => api.put(`/expenses/${id}`, data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all }); toast.success('Expense updated'); setShowModal(false); resetForm(); },
    onError: () => toast.error('Failed to update expense'),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => api.delete(`/expenses/${id}`),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all }); toast.success('Expense deleted'); setDeleting(null); },
    onError: () => toast.error('Failed to delete expense'),
  });

  const resetForm = () => { setForm({ description: '', amount: 0, category: '', date: new Date().toISOString().split('T')[0], notes: '' }); setEditing(null); };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editing) updateMutation.mutate({ id: editing.id, data: form });
    else createMutation.mutate(form);
  };

  const columns = [
    { key: 'date', header: 'Date', sortable: true, render: (item: Expense) => <span className="text-gray-700 dark:text-gray-300">{new Date(item.date).toLocaleDateString()}</span> },
    { key: 'description', header: 'Description', render: (item: Expense) => <span className="font-medium text-gray-900 dark:text-white">{item.description}</span> },
    { key: 'category', header: 'Category', render: (item: Expense) => <span className="inline-flex rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700 dark:bg-gray-700 dark:text-gray-300">{item.category}</span> },
    { key: 'amount', header: 'Amount', sortable: true, render: (item: Expense) => <span className="font-medium text-red-600 dark:text-red-400">{formatCurrency(item.amount)}</span> },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Expenses</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">Track and manage business expenses</p>
        </div>
        <Button onClick={() => { resetForm(); setShowModal(true); }} icon={<Plus className="h-4 w-4" />}>Add Expense</Button>
      </div>

      <Card padding={false}>
        <DataTable
          columns={columns}
          data={(data?.data || []) as Expense[]}
          loading={isLoading}
          searchable
          searchPlaceholder="Search expenses..."
          searchKeys={['description', 'category']}
          keyExtractor={(item) => String(item.id)}
          emptyMessage="No expenses found"
          actions={[
            { label: 'Edit', icon: <Edit className="h-4 w-4" />, onClick: (item) => { const e = item as unknown as Expense; setEditing(e); setForm({ description: e.description, amount: e.amount, category: e.category, date: e.date, notes: e.notes || '' }); setShowModal(true); } },
            { label: 'Delete', icon: <Trash2 className="h-4 w-4" />, variant: 'danger', onClick: (item) => setDeleting(item as unknown as Expense) },
          ]}
          pagination={data?.pagination ? { currentPage: data.pagination.page, totalPages: data.pagination.totalPages, totalItems: data.pagination.total, itemsPerPage: data.pagination.limit, onPageChange: (p) => setFilters({ ...filters, page: p }) } : undefined}
        />
      </Card>

      <Modal isOpen={showModal} onClose={() => { setShowModal(false); resetForm(); }} title={editing ? 'Edit Expense' : 'Add Expense'}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input label="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} required />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label="Amount" type="number" step="0.01" min="0" value={form.amount} onChange={(e) => setForm({ ...form, amount: parseFloat(e.target.value) || 0 })} required />
            <Select label="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} options={expenseCategories.map((c) => ({ value: c, label: c }))} placeholder="Select category" required />
          </div>
          <DatePicker label="Date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} required />
          <Textarea label="Notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={2} />
          <div className="flex justify-end gap-3 pt-4">
            <Button type="button" variant="outline" onClick={() => { setShowModal(false); resetForm(); }}>Cancel</Button>
            <Button type="submit" loading={createMutation.isPending || updateMutation.isPending}>{editing ? 'Update' : 'Add Expense'}</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog isOpen={!!deleting} onClose={() => setDeleting(null)} onConfirm={() => deleting && deleteMutation.mutate(deleting.id)} title="Delete Expense" message={`Delete expense "${deleting?.description}"? This action cannot be undone.`} loading={deleteMutation.isPending} confirmLabel="Delete" />
    </div>
  );
}
