import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Eye, Download, Calendar, CalendarDays, X } from 'lucide-react';
import clsx from 'clsx';
import api from '../lib/api';
import { queryKeys } from '../lib/queryKeys';
import { formatCurrency } from '../lib/format';
import { Card } from '../components/ui/Card';
import { DataTable } from '../components/ui/DataTable';
import { StatusBadge } from '../components/ui/StatusBadge';
import { DatePicker } from '../components/ui/DatePicker';
import { Button } from '../components/ui/Button';
import type { Sale, PaginatedResponse, SaleFilters } from '../types';

const defaultFilters: SaleFilters = { page: 1, limit: 10 };

function monthRange(m: string) {
  const [year, month] = m.split('-').map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  return { dateFrom: `${m}-01`, dateTo: `${m}-${String(lastDay).padStart(2, '0')}` };
}

export default function SalesPage() {
  const navigate = useNavigate();
  const [filters, setFilters] = useState<SaleFilters>(defaultFilters);
  const [showDate, setShowDate] = useState(false);
  const [showMonth, setShowMonth] = useState(false);
  const [dateFilter, setDateFilter] = useState('');
  const [monthFilter, setMonthFilter] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.sales.list({ ...filters, dateFrom: dateFilter, dateTo: monthFilter }),
    queryFn: async () => {
      const params = new URLSearchParams();
      if (filters.search) params.set('search', filters.search);
      if (filters.status) params.set('status', filters.status);
      if (filters.page) params.set('page', String(filters.page));
      if (filters.limit) params.set('limit', String(filters.limit));
      if (dateFilter) {
        params.set('dateFrom', dateFilter);
        params.set('dateTo', dateFilter);
      } else if (monthFilter) {
        const range = monthRange(monthFilter);
        params.set('dateFrom', range.dateFrom);
        params.set('dateTo', range.dateTo);
      }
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

  const toggleDate = () => {
    setShowDate(!showDate);
    if (showMonth) setShowMonth(false);
  };

  const toggleMonth = () => {
    setShowMonth(!showMonth);
    if (showDate) setShowDate(false);
  };

  const clearFilters = () => {
    setDateFilter('');
    setMonthFilter('');
    setFilters((f) => ({ ...f, page: 1 }));
  };

  const filterButtonClass = (active: boolean) =>
    clsx(
      'flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors',
      active
        ? 'border-primary-500 bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300'
        : 'border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700'
    );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Sales</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">View and manage sales transactions</p>
        </div>
        <div className="flex gap-2">
          <button onClick={toggleDate} className={filterButtonClass(showDate || !!dateFilter)}>
            <Calendar className="h-4 w-4" />
            By Date
          </button>
          <button onClick={toggleMonth} className={filterButtonClass(showMonth || !!monthFilter)}>
            <CalendarDays className="h-4 w-4" />
            By Month
          </button>
          <button className="flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700">
            <Download className="h-4 w-4" />
            Export
          </button>
        </div>
      </div>

      {showDate && (
        <Card>
          <div className="flex flex-wrap items-end gap-3">
            <DatePicker
              label="Select Date"
              value={dateFilter}
              onChange={(e) => {
                setDateFilter(e.target.value);
                setMonthFilter('');
                setFilters((f) => ({ ...f, page: 1 }));
              }}
              className="w-full max-w-xs"
            />
            <Button variant="outline" size="sm" icon={<X className="h-4 w-4" />} onClick={clearFilters}>
              Clear
            </Button>
          </div>
        </Card>
      )}

      {showMonth && (
        <Card>
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-full max-w-xs">
              <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">
                Select Month
              </label>
              <input
                type="month"
                value={monthFilter}
                onChange={(e) => {
                  setMonthFilter(e.target.value);
                  setDateFilter('');
                  setFilters((f) => ({ ...f, page: 1 }));
                }}
                className="block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm shadow-sm transition-colors focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:focus:border-primary-400 dark:focus:ring-primary-400"
              />
            </div>
            <Button variant="outline" size="sm" icon={<X className="h-4 w-4" />} onClick={clearFilters}>
              Clear
            </Button>
          </div>
        </Card>
      )}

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
