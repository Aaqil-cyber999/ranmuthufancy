import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Eye, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { formatCurrency } from '../lib/format';
import { queryKeys } from '../lib/queryKeys';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { DataTable } from '../components/ui/DataTable';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import type { PurchaseOrder, PaginatedResponse, PurchaseFilters } from '../types';

const defaultFilters: PurchaseFilters = { page: 1, limit: 10 };

export default function PurchasesPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [filters, setFilters] = useState<PurchaseFilters>(defaultFilters);
  const [deleting, setDeleting] = useState<PurchaseOrder | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.purchases.list(filters),
    queryFn: async () => {
      const params = new URLSearchParams();
      if (filters.search) params.set('search', filters.search);
      if (filters.status) params.set('status', filters.status);
      if (filters.page) params.set('page', String(filters.page));
      if (filters.limit) params.set('limit', String(filters.limit));
      const res = await api.get(`/purchases?${params}`);
      return res.data as PaginatedResponse<PurchaseOrder>;
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => api.delete(`/purchases/${id}`),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: queryKeys.purchases.all }); toast.success('Purchase order deleted'); setDeleting(null); },
    onError: () => toast.error('Failed to delete purchase order'),
  });

  const columns = [
    { key: 'orderNumber', header: 'Order #', render: (item: PurchaseOrder) => <span className="font-mono font-medium text-gray-900 dark:text-white">{item.orderNumber}</span> },
    { key: 'supplier', header: 'Supplier', render: (item: PurchaseOrder) => <span className="text-gray-700 dark:text-gray-300">{item.supplier?.name || 'N/A'}</span> },
    { key: 'totalAmount', header: 'Total', sortable: true, render: (item: PurchaseOrder) => <span className="font-medium text-gray-900 dark:text-white">{formatCurrency(item.totalAmount)}</span> },
    { key: 'status', header: 'Status', render: (item: PurchaseOrder) => <StatusBadge status={item.status} /> },
    { key: 'date', header: 'Date', render: (item: PurchaseOrder) => <span className="text-gray-500 dark:text-gray-400">{new Date(item.createdAt).toLocaleDateString()}</span> },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Purchase Orders</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">Manage purchase orders</p>
        </div>
        <Button onClick={() => navigate('/purchases/new')} icon={<Plus className="h-4 w-4" />}>New Purchase</Button>
      </div>

      <Card padding={false}>
        <DataTable
          columns={columns}
          data={(data?.data || []) as PurchaseOrder[]}
          loading={isLoading}
          searchable
          searchPlaceholder="Search purchase orders..."
          searchKeys={['orderNumber']}
          keyExtractor={(item) => String(item.id)}
          emptyMessage="No purchase orders found"
          actions={[
            { label: 'View', icon: <Eye className="h-4 w-4" />, onClick: (item) => navigate(`/purchases/${String(item.id)}`) },
            { label: 'Delete', icon: <Trash2 className="h-4 w-4" />, variant: 'danger', onClick: (item) => setDeleting(item as unknown as PurchaseOrder) },
          ]}
          pagination={data?.pagination ? { currentPage: data.pagination.page, totalPages: data.pagination.totalPages, totalItems: data.pagination.total, itemsPerPage: data.pagination.limit, onPageChange: (p) => setFilters({ ...filters, page: p }) } : undefined}
        />
      </Card>

      <ConfirmDialog isOpen={!!deleting} onClose={() => setDeleting(null)} onConfirm={() => deleting && deleteMutation.mutate(deleting.id)} title="Delete Purchase Order" message={`Delete order "${deleting?.orderNumber}"? This action cannot be undone.`} loading={deleteMutation.isPending} confirmLabel="Delete" />
    </div>
  );
}
