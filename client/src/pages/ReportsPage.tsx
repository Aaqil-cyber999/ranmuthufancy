import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  LineChart, Line, PieChart, Pie, Cell, Legend,
} from 'recharts';
import { Calendar, Download } from 'lucide-react';
import api from '../lib/api';
import { formatCurrency } from '../lib/format';
import { queryKeys } from '../lib/queryKeys';
import { Card } from '../components/ui/Card';
import { Select } from '../components/ui/Select';
import { DatePicker } from '../components/ui/DatePicker';
import { Spinner } from '../components/ui/Spinner';

const COLORS = ['#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];

export default function ReportsPage() {
  const [period, setPeriod] = useState('30days');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const dateParams = startDate && endDate ? `&startDate=${startDate}&endDate=${endDate}` : '';

  const { data: salesData, isLoading: salesLoading } = useQuery({
    queryKey: queryKeys.reports.sales({ period, startDate, endDate }),
    queryFn: async () => {
      const res = await api.get(`/reports/sales?period=${period}${dateParams}`);
      return (res.data.data as any[]).map((row) => ({
        ...row,
        date: new Date(row.period).toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
        }),
      }));
    },
  });

  const { data: profitData, isLoading: profitLoading } = useQuery({
    queryKey: queryKeys.reports.profit({ period, startDate, endDate }),
    queryFn: async () => {
      const res = await api.get(`/reports/profit?period=${period}${dateParams}`);
      return (res.data.data as any[]).map((row) => ({
        ...row,
        date: new Date(row.period).toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
        }),
      }));
    },
  });

  const { data: categoryData } = useQuery({
    queryKey: ['reports', 'categories', period],
    queryFn: async () => {
      const res = await api.get(`/reports/sales-by-category?period=${period}${dateParams}`);
      return res.data.data;
    },
  });

  const { data: summaryStats } = useQuery({
    queryKey: ['reports', 'summary', period],
    queryFn: async () => {
      const res = await api.get(`/reports/summary?period=${period}${dateParams}`);
      return res.data.data;
    },
  });



  const isLoading = salesLoading || profitLoading;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Reports</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">Business analytics and reports</p>
        </div>
        <button className="flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700">
          <Download className="h-4 w-4" />
          Export Report
        </button>
      </div>

      {/* Filters */}
      <Card>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Select
            label="Period"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            options={[
              { value: '7days', label: 'Last 7 Days' },
              { value: '30days', label: 'Last 30 Days' },
              { value: '90days', label: 'Last 90 Days' },
              { value: '12months', label: 'Last 12 Months' },
              { value: 'custom', label: 'Custom Range' },
            ]}
          />
          {period === 'custom' && (
            <>
              <DatePicker label="Start Date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              <DatePicker label="End Date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </>
          )}
        </div>
      </Card>

      {/* Summary Stats */}
      {summaryStats && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Card>
            <p className="text-sm text-gray-500 dark:text-gray-400">Gross Sales (before discounts)</p>
            <p className="mt-1 text-2xl font-bold text-gray-900 dark:text-white">{formatCurrency(summaryStats.grossSales)}</p>
          </Card>
          <Card>
            <p className="text-sm text-gray-500 dark:text-gray-400">Returns</p>
            <p className="mt-1 text-2xl font-bold text-red-500">{formatCurrency(summaryStats.returns || 0)}</p>
          </Card>
          <Card>
            <p className="text-sm text-gray-500 dark:text-gray-400">Total Discounts</p>
            <p className="mt-1 text-2xl font-bold text-red-500">{formatCurrency(summaryStats.totalDiscount)}</p>
          </Card>
          <Card>
            <p className="text-sm text-gray-500 dark:text-gray-400">Net Sales (after returns & discounts)</p>
            <p className="mt-1 text-2xl font-bold text-gray-900 dark:text-white">{formatCurrency(summaryStats.netSales ?? summaryStats.totalSales)}</p>
          </Card>
          <Card>
            <p className="text-sm text-gray-500 dark:text-gray-400">Total Cost</p>
            <p className="mt-1 text-2xl font-bold text-gray-900 dark:text-white">{formatCurrency(summaryStats.totalCost)}</p>
          </Card>
          <Card>
            <p className="text-sm text-gray-500 dark:text-gray-400">Gross Profit</p>
            <p className="mt-1 text-2xl font-bold text-green-600 dark:text-green-400">{formatCurrency(summaryStats.totalProfit)}</p>
          </Card>
          <Card>
            <p className="text-sm text-gray-500 dark:text-gray-400">Profit Margin</p>
            <p className="mt-1 text-2xl font-bold text-primary-600 dark:text-primary-400">{summaryStats.profitMargin?.toFixed(1) || 0}%</p>
          </Card>
        </div>
      )}

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Sales Trend">
          {isLoading ? (
            <div className="flex h-80 items-center justify-center"><Spinner /></div>
          ) : (
            <ResponsiveContainer width="100%" height={350}>
              <BarChart data={salesData || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="date" fontSize={12} tickLine={false} />
                <YAxis fontSize={12} tickLine={false} />
                <Tooltip formatter={(value: number) => formatCurrency(value)} />
                <Legend />
                <Bar dataKey="revenue" fill="#3b82f6" radius={[4, 4, 0, 0]} name="Sales" />
                <Bar dataKey="returns" fill="#ef4444" radius={[4, 4, 0, 0]} name="Returns" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>

        <Card title="Profit Trend">
          {isLoading ? (
            <div className="flex h-80 items-center justify-center"><Spinner /></div>
          ) : (
            <ResponsiveContainer width="100%" height={350}>
              <LineChart data={profitData || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="date" fontSize={12} tickLine={false} />
                <YAxis fontSize={12} tickLine={false} />
                <Tooltip formatter={(value: number) => formatCurrency(value)} />
                <Line type="monotone" dataKey="revenue" stroke="#3b82f6" strokeWidth={2} name="Revenue" />
                <Line type="monotone" dataKey="profit" stroke="#22c55e" strokeWidth={2} name="Profit" />
                <Line type="monotone" dataKey="cost" stroke="#ef4444" strokeWidth={2} name="Cost" />
                <Legend />
              </LineChart>
            </ResponsiveContainer>
          )}
        </Card>

        <Card title="Sales by Category">
          {categoryData && categoryData.length > 0 ? (
            <ResponsiveContainer width="100%" height={350}>
              <PieChart>
                <Pie
                  data={categoryData}
                  cx="50%"
                  cy="50%"
                  outerRadius={120}
                  dataKey="total"
                  nameKey="name"
                  label={({ name, percent }) => `${name} (${(percent * 100).toFixed(0)}%)`}
                >
                  {categoryData.map((_: unknown, index: number) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(value: number) => formatCurrency(value)} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-80 items-center justify-center text-gray-400 dark:text-gray-500">
              No category data available
            </div>
          )}
        </Card>

        <Card title="Revenue Breakdown">
          {summaryStats ? (
            <div className="space-y-4 py-4">
              {[
                { label: 'Product Sales', value: summaryStats.productSales || 0, color: '#3b82f6' },
                { label: 'Returns', value: summaryStats.returns || 0, color: '#ef4444' },
                { label: 'Expenses', value: summaryStats.expenses || 0, color: '#f59e0b' },
                { label: 'Net Profit', value: summaryStats.totalProfit || 0, color: '#22c55e' },
              ].map((item) => (
                <div key={item.label} className="flex items-center gap-3">
                  <div className="h-3 w-3 rounded-full" style={{ backgroundColor: item.color }} />
                  <span className="flex-1 text-sm text-gray-600 dark:text-gray-400">{item.label}</span>
                  <span className="text-sm font-semibold text-gray-900 dark:text-white">{formatCurrency(item.value)}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex h-80 items-center justify-center text-gray-400 dark:text-gray-500">
              No data available
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
