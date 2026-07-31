import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Save } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { queryKeys } from '../lib/queryKeys';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Textarea } from '../components/ui/Textarea';
import { Select } from '../components/ui/Select';
import { Spinner } from '../components/ui/Spinner';
export default function SettingsPage() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<Record<string, string>>({});

  const { data: settings, isLoading } = useQuery({
    queryKey: queryKeys.settings.all,
    queryFn: async () => {
      const res = await api.get('/settings');
      const items = res.data.data as { id: string; key: string; value: string; updatedAt: string }[];
      const settingsObj: Record<string, string> = {};
      items.forEach((item) => { settingsObj[item.key] = item.value; });
      setForm(settingsObj);
      return settingsObj;
    },
  });

  const updateMutation = useMutation({
    mutationFn: async (data: Record<string, string>) => api.put('/settings', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.settings.all });
      toast.success('Settings saved successfully');
    },
    onError: (error: Error & { response?: { data?: { message?: string } } }) =>
      toast.error(error.response?.data?.message || 'Failed to save settings'),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateMutation.mutate(form);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Spinner size="lg" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Settings</h2>
        <p className="text-sm text-gray-500 dark:text-gray-400">Configure your POS system</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Business Information */}
        <Card title="Business Information">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Business Name"
              value={form.businessName || ''}
              onChange={(e) => setForm({ ...form, businessName: e.target.value })}
              required
            />
            <Input
              label="Business Email"
              type="email"
              value={form.businessEmail || ''}
              onChange={(e) => setForm({ ...form, businessEmail: e.target.value })}
            />
            <Input
              label="Business Phone"
              value={form.businessPhone || ''}
              onChange={(e) => setForm({ ...form, businessPhone: e.target.value })}
            />
            <Input
              label="Business Address"
              value={form.businessAddress || ''}
              onChange={(e) => setForm({ ...form, businessAddress: e.target.value })}
            />
          </div>
        </Card>

        {/* Tax & Currency */}
        <Card title="Tax & Currency">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Currency"
              value={form.currency || 'USD'}
              onChange={(e) => setForm({ ...form, currency: e.target.value })}
            />
            <Input
              label="Currency Symbol"
              value={form.currencySymbol || 'Rs.'}
              onChange={(e) => setForm({ ...form, currencySymbol: e.target.value })}
            />
          </div>
        </Card>

        {/* Inventory Settings */}
        <Card title="Inventory Settings">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Low Stock Alert Threshold"
              type="number"
              min="0"
              value={form.lowStockThreshold || '10'}
              onChange={(e) => setForm({ ...form, lowStockThreshold: e.target.value })}
            />
          </div>
        </Card>

        {/* Receipt Settings */}
        <Card title="Receipt Settings">
          <Textarea
            label="Receipt Footer Text"
            value={form.receiptFooter || ''}
            onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })}
            placeholder="Thank you for your purchase!"
            rows={3}
          />
        </Card>

        <div className="flex justify-end">
          <Button type="submit" loading={updateMutation.isPending} icon={<Save className="h-4 w-4" />}>
            Save Settings
          </Button>
        </div>
      </form>
    </div>
  );
}
