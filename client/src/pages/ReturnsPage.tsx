import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Eye } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { formatCurrency } from '../lib/format';
import { queryKeys } from '../lib/queryKeys';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { Select } from '../components/ui/Select';
import { Input } from '../components/ui/Input';
import { Textarea } from '../components/ui/Textarea';
import { DataTable } from '../components/ui/DataTable';
import { StatusBadge } from '../components/ui/StatusBadge';
import type { Return, Sale, PaginatedResponse } from '../types';

export default function ReturnsPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ saleId: '', productId: '', quantity: 1, reason: '', refundMethod: 'cash' });
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.sales.list({ page, status: 'RETURNED' }),
    queryFn: async () => {
      const res = await api.get(`/sales?page=${page}&limit=10&status=RETURNED`);
      return res.data as PaginatedResponse<Sale>;
    },
  });

  const { data: salesData } = useQuery({
    queryKey: ['sales-for-returns'],
    queryFn: async () => {
      const res = await api.get('/sales?limit=100&status=COMPLETED');
      return res.data.data as Sale[];
    },
  });

  const sales = salesData || [];

  const createMutation = useMutation({
    mutationFn: async (d: typeof form) => api.post(`/sales/${d.saleId}/return`, { productId: d.productId, quantity: d.quantity, reason: d.reason, refundMethod: d.refundMethod }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: queryKeys.sales.all }); toast.success('Return processed'); setShowModal(false); setForm({ saleId: '', productId: '', quantity: 1, reason: '', refundMethod: 'cash' }); setSelectedSale(null); },
    onError: (error: Error & { response?: { data?: { message?: string } } }) => toast.error(error.response?.data?.message || 'Failed to process return'),
  });

  const handleSaleSelect = (saleId: string) => {
    const sale = (sales || []).find((s) => s.id === saleId);
    setSelectedSale(sale || null);
    setForm({ ...form, saleId, productId: '', quantity: 1 });
  };

  const columns = [
    { key: 'invoiceNumber', header: 'Invoice #', render: (item: Sale) => <span className="font-mono font-medium text-gray-900 dark:text-white">{item.invoiceNumber}</span> },
    { key: 'customer', header: 'Customer', render: (item: Sale) => <span className="text-gray-700 dark:text-gray-300">{item.customer?.name || 'Walk-in'}</span> },
    { key: 'totalAmount', header: 'Total', render: (item: Sale) => <span className="font-medium text-red-600 dark:text-red-400">{formatCurrency(item.totalAmount)}</span> },
    { key: 'status', header: 'Status', render: (item: Sale) => <StatusBadge status={item.status} /> },
    { key: 'date', header: 'Date', render: (item: Sale) => <span className="text-gray-500 dark:text-gray-400">{new Date(item.createdAt).toLocaleDateString()}</span> },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Returns</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">Manage sales returns</p>
        </div>
        <Button onClick={() => setShowModal(true)} icon={<Plus className="h-4 w-4" />}>New Return</Button>
      </div>

      <Card padding={false}>
        <DataTable
          columns={columns}
          data={(data?.data || []) as Sale[]}
          loading={isLoading}
          searchable
          searchPlaceholder="Search returns..."
          searchKeys={['invoiceNumber']}
          keyExtractor={(item) => String(item.id)}
          emptyMessage="No returns found"
          actions={[
            { label: 'View', icon: <Eye className="h-4 w-4" />, onClick: (item) => toast('Return detail view coming soon') },
          ]}
          pagination={data?.pagination ? { currentPage: data.pagination.page, totalPages: data.pagination.totalPages, totalItems: data.pagination.total, itemsPerPage: data.pagination.limit, onPageChange: setPage } : undefined}
        />
      </Card>

      <Modal isOpen={showModal} onClose={() => { setShowModal(false); setSelectedSale(null); }} title="Process Return" size="lg">
        <form onSubmit={(e) => { e.preventDefault(); createMutation.mutate(form); }} className="space-y-4">
          <Select
            label="Sale Invoice"
            value={form.saleId}
            onChange={(e) => handleSaleSelect(e.target.value)}
            options={(sales || []).map((s) => ({ value: s.id, label: `${s.invoiceNumber} - ${formatCurrency(s.totalAmount)}` }))}
            placeholder="Select sale to return"
            required
          />
          {selectedSale && (
            <>
              <Select
                label="Product"
                value={form.productId}
                onChange={(e) => setForm({ ...form, productId: e.target.value })}
                options={selectedSale.items.map((i) => ({ value: i.productId, label: `${i.product?.name || 'Product'} (Qty: ${i.quantity})` }))}
                placeholder="Select product"
                required
              />
              <div className="grid grid-cols-2 gap-4">
                <Input label="Quantity" type="number" min="1" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: parseInt(e.target.value) || 1 })} required />
                <Select
                  label="Refund Method"
                  value={form.refundMethod}
                  onChange={(e) => setForm({ ...form, refundMethod: e.target.value })}
                  options={[
                    { value: 'cash', label: 'Cash' },
                    { value: 'card', label: 'Card' },
                    { value: 'bank_transfer', label: 'Bank Transfer' },
                    { value: 'credit', label: 'Store Credit' },
                  ]}
                />
              </div>
              <Textarea label="Reason for Return" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} required rows={2} />
            </>
          )}
          <div className="flex justify-end gap-3 pt-4">
            <Button type="button" variant="outline" onClick={() => { setShowModal(false); setSelectedSale(null); }}>Cancel</Button>
            <Button type="submit" loading={createMutation.isPending} disabled={!form.saleId || !form.productId}>Process Return</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
