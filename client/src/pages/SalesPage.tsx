import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Eye, Download } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { queryKeys } from '../lib/queryKeys';
import { formatCurrency } from '../lib/format';
import { Card } from '../components/ui/Card';
import { DataTable } from '../components/ui/DataTable';
import { StatusBadge } from '../components/ui/StatusBadge';
import type { Sale, PaginatedResponse, SaleFilters } from '../types';

const defaultFilters: SaleFilters = { page: 1, limit: 10 };

export default function SalesPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [filters, setFilters] = useState<SaleFilters>(defaultFilters);

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.sales.list(filters),
    queryFn: async () => {
      const params = new URLSearchParams();
      if (filters.search) params.set('search', filters.search);
      if (filters.status) params.set('status', filters.status);
      if (filters.startDate) params.set('startDate', filters.startDate);
      if (filters.endDate) params.set('endDate', filters.endDate);
      if (filters.page) params.set('page', String(filters.page));
      if (filters.limit) params.set('limit', String(filters.limit));
      const res = await api.get(`/sales?${params}`);
      return res.data as PaginatedResponse<Sale>;
    },
  });

  const columns = [
    { key: 'invoiceNumber', header: 'Invoice #', render: (item: Sale) => <span className="font-mono font-medium text-gray-900 dark:text-white">{item.invoiceNumber}</span> },
    { key: 'customer', header: 'Customer', render: (item: Sale) => <span className="text-gray-700 dark:text-gray-300">{item.customer?.name || 'Walk-in'}</span> },
    { key: 'totalAmount', header: 'Total', sortable: true, render: (item: Sale) => <span className="font-medium text-gray-900 dark:text-white">{formatCurrency(item.totalAmount)}</span> },
    { key: 'paidAmount', header: 'Paid', render: (item: Sale) => <span className="text-green-600 dark:text-green-400">{formatCurrency(item.paidAmount)}</span> },
    { key: 'dueAmount', header: 'Due', render: (item: Sale) => { const due = item.totalAmount - item.paidAmount; return <span className={due > 0 ? 'text-red-600 dark:text-red-400 font-medium' : 'text-gray-600 dark:text-gray-400'}>{formatCurrency(due)}</span>; } },
    { key: 'status', header: 'Status', render: (item: Sale) => <StatusBadge status={item.status} /> },
    { key: 'date', header: 'Date', render: (item: Sale) => <span className="text-gray-500 dark:text-gray-400">{new Date(item.createdAt).toLocaleDateString()}</span> },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Sales</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">View and manage sales transactions</p>
        </div>
        <div className="flex gap-2">
          <button className="flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700">
            <Download className="h-4 w-4" />
            Export
          </button>
        </div>
      </div>

      <Card padding={false}>
        <DataTable
          columns={columns}
          data={(data?.data || []) as Sale[]}
          loading={isLoading}
          searchable
          searchPlaceholder="Search by invoice number..."
          searchKeys={['invoiceNumber']}
          keyExtractor={(item) => String(item.id)}
          emptyMessage="No sales found"
          actions={[
            { label: 'View', icon: <Eye className="h-4 w-4" />, onClick: (item) => navigate(`/sales/${String(item.id)}`) },
          ]}
          pagination={data?.pagination ? { currentPage: data.pagination.page, totalPages: data.pagination.totalPages, totalItems: data.pagination.total, itemsPerPage: data.pagination.limit, onPageChange: (p) => setFilters({ ...filters, page: p }) } : undefined}
        />
      </Card>
    </div>
  );
}
