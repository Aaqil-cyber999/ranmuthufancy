import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Plus, Trash2, Save } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { queryKeys } from '../lib/queryKeys';
import { formatCurrency } from '../lib/format';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { Textarea } from '../components/ui/Textarea';
import type { Supplier, Product } from '../types';

interface PurchaseItemForm {
  productId: string;
  quantity: number;
  unitCost: number;
  discount: number;
}

export default function PurchaseFormPage() {
  const navigate = useNavigate();
  const [supplierId, setSupplierId] = useState('');
  const [expectedDate, setExpectedDate] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<PurchaseItemForm[]>([{ productId: '', quantity: 1, unitCost: 0, discount: 0 }]);

  const { data: suppliers } = useQuery({
    queryKey: queryKeys.suppliers.all,
    queryFn: async () => {
      const res = await api.get('/suppliers?limit=200');
      return res.data.data as Supplier[];
    },
  });

  const { data: products } = useQuery({
    queryKey: queryKeys.products.all,
    queryFn: async () => {
      const res = await api.get('/products?limit=500');
      return res.data.data as Product[];
    },
  });

  const createMutation = useMutation({
    mutationFn: async (data: { supplierId: string; items: PurchaseItemForm[]; expectedDate?: string; notes?: string }) => {
      const res = await api.post('/purchases', data);
      return res.data;
    },
    onSuccess: () => { toast.success('Purchase order created'); navigate('/purchases'); },
    onError: (error: Error & { response?: { data?: { message?: string } } }) => toast.error(error.response?.data?.message || 'Failed to create purchase order'),
  });

  const addItem = () => setItems([...items, { productId: '', quantity: 1, unitCost: 0, discount: 0 }]);

  const removeItem = (index: number) => {
    if (items.length > 1) setItems(items.filter((_, i) => i !== index));
  };

  const updateItem = (index: number, field: keyof PurchaseItemForm, value: string | number) => {
    setItems(items.map((item, i) => i === index ? { ...item, [field]: value } : item));
  };

  const subtotal = items.reduce((sum, item) => sum + (item.unitCost * item.quantity - item.discount), 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierId) { toast.error('Please select a supplier'); return; }
    if (items.some((i) => !i.productId || i.quantity <= 0)) { toast.error('Please fill all item details'); return; }
    createMutation.mutate({ supplierId, items, expectedDate: expectedDate || undefined, notes: notes || undefined });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">New Purchase Order</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">Create a new purchase order</p>
        </div>
        <Button variant="outline" onClick={() => navigate('/purchases')}>Cancel</Button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card title="Order Details">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Select
              label="Supplier"
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              options={(suppliers || []).map((s) => ({ value: s.id, label: s.name }))}
              placeholder="Select supplier"
              required
            />
            <Input label="Expected Date" type="date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} />
            <Input label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional notes" />
          </div>
        </Card>

        <Card title="Order Items" actions={<Button type="button" onClick={addItem} icon={<Plus className="h-4 w-4" />} size="sm" variant="outline">Add Item</Button>}>
          <div className="space-y-3">
            {items.map((item, index) => (
              <div key={index} className="flex items-end gap-3 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                <div className="flex-1">
                  <Select
                    label={index === 0 ? 'Product' : undefined}
                    value={item.productId}
                    onChange={(e) => updateItem(index, 'productId', e.target.value)}
                    options={(products || []).map((p) => ({ value: p.id, label: `${p.name} (${p.sku})` }))}
                    placeholder="Select product"
                  />
                </div>
                <div className="w-24">
                  <Input label={index === 0 ? 'Qty' : undefined} type="number" min="1" value={item.quantity} onChange={(e) => updateItem(index, 'quantity', parseInt(e.target.value) || 1)} />
                </div>
                <div className="w-28">
                  <Input label={index === 0 ? 'Unit Cost' : undefined} type="number" step="0.01" min="0" value={item.unitCost} onChange={(e) => updateItem(index, 'unitCost', parseFloat(e.target.value) || 0)} />
                </div>
                <div className="w-24">
                  <Input label={index === 0 ? 'Discount' : undefined} type="number" step="0.01" min="0" value={item.discount} onChange={(e) => updateItem(index, 'discount', parseFloat(e.target.value) || 0)} />
                </div>
                <div className="w-24 pb-0.5">
                  <p className="text-xs text-gray-500 dark:text-gray-400">{index === 0 ? 'Subtotal' : ''}</p>
                  <p className="text-sm font-medium text-gray-900 dark:text-white">{formatCurrency(item.unitCost * item.quantity - item.discount)}</p>
                </div>
                <button type="button" onClick={() => removeItem(index)} className="rounded p-2 text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20" disabled={items.length <= 1}>
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
          <div className="mt-4 flex justify-end">
            <div className="w-64 space-y-2 text-sm">
              <div className="flex justify-between text-gray-600 dark:text-gray-400"><span>Subtotal</span><span>{formatCurrency(subtotal)}</span></div>
              <div className="flex justify-between border-t border-gray-200 pt-2 text-lg font-bold text-gray-900 dark:text-white dark:border-gray-700"><span>Total</span><span>{formatCurrency(subtotal)}</span></div>
            </div>
          </div>
        </Card>

        <div className="flex justify-end gap-3">
          <Button type="button" variant="outline" onClick={() => navigate('/purchases')}>Cancel</Button>
          <Button type="submit" loading={createMutation.isPending} icon={<Save className="h-4 w-4" />}>Create Purchase Order</Button>
        </div>
      </form>
    </div>
  );
}
