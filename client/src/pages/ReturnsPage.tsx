import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, Printer, X, ShieldAlert, PackageSearch } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { formatCurrency } from '../lib/format';
import { queryKeys } from '../lib/queryKeys';
import { useAuthStore } from '../stores/authStore';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { Textarea } from '../components/ui/Textarea';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Spinner } from '../components/ui/Spinner';
import { ReturnReceipt } from '../components/receipt/ReturnReceipt';
import { printReceipt } from '../components/receipt/printReceipt';
import type { SearchableSale, SearchableSaleItem, Return, ReturnFormData, Product, Settings } from '../types';

const DAMAGE_REASONS = ['DAMAGED', 'EXPIRED', 'DEFECTIVE'];

const RETURN_REASONS = [
  { value: 'DAMAGED', label: 'Damaged' },
  { value: 'WRONG_ITEM', label: 'Wrong Item' },
  { value: 'CHANGED_MIND', label: 'Customer Changed Mind' },
  { value: 'EXPIRED', label: 'Expired' },
  { value: 'DEFECTIVE', label: 'Defective' },
  { value: 'OTHER', label: 'Other' },
];

const REFUND_METHODS = [
  { value: 'CASH', label: 'Cash' },
  { value: 'CARD', label: 'Card' },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
  { value: 'MOBILE_PAYMENT', label: 'Mobile Payment' },
  { value: 'CREDIT', label: 'Store Credit' },
];

interface Selection {
  checked: boolean;
  qty: number;
  reason: string;
  restock: boolean;
}

interface ManualItem {
  key: string;
  product: Product;
  qty: number;
  reason: string;
  restock: boolean;
}

export default function ReturnsPage() {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isAdmin = user?.role === 'ADMIN';

  const [mode, setMode] = useState<'invoice' | 'manual'>('invoice');

  // Invoice search state
  const [invoice, setInvoice] = useState('');
  const [barcode, setBarcode] = useState('');
  const [customer, setCustomer] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchableSale[]>([]);
  const [selectedSale, setSelectedSale] = useState<SearchableSale | null>(null);
  const [selections, setSelections] = useState<Record<string, Selection>>({});

  // Manual return state
  const [manualCustomer, setManualCustomer] = useState('');
  const [manualItems, setManualItems] = useState<ManualItem[]>([]);
  const [manualSearch, setManualSearch] = useState('');

  // Common state
  const [refundMethod, setRefundMethod] = useState('CASH');
  const [notes, setNotes] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [receipt, setReceipt] = useState<Return | null>(null);
  const [showReceipt, setShowReceipt] = useState(false);

  const { data: settings } = useQuery<Settings>({
    queryKey: queryKeys.settings.all,
    queryFn: async () => (await api.get('/settings')).data.data,
  });

  const { data: products } = useQuery({
    queryKey: queryKeys.products.list({ search: manualSearch, isActive: true }),
    queryFn: async () => {
      const res = await api.get(`/products?search=${encodeURIComponent(manualSearch)}&isActive=true&limit=20`);
      return res.data.data as Product[];
    },
    enabled: mode === 'manual',
  });

  const createMutation = useMutation({
    mutationFn: async (payload: ReturnFormData) => {
      const res = await api.post('/returns', payload);
      return res.data.data as Return;
    },
    onSuccess: async (data) => {
      queryClient.invalidateQueries({ queryKey: ['sales'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      toast.success('Return processed successfully');
      setConfirmOpen(false);
      setNotes('');
      setRefundMethod('CASH');
      try {
        const detail = await api.get(`/returns/${data.id}`);
        setReceipt(detail.data.data as Return);
      } catch {
        setReceipt(data);
      }
      setShowReceipt(true);
      setSelectedSale(null);
      setSelections({});
      setSearchResults([]);
      setSearched(false);
      setManualItems([]);
      setManualCustomer('');
    },
    onError: (e: Error & { response?: { data?: { message?: string } } }) =>
      toast.error(e.response?.data?.message || 'Failed to process return'),
  });

  const receiptBusiness = {
    name: settings?.business_name || 'Ranmuthu Fancy',
    address: settings?.business_address || '',
    phone: settings?.business_phone || '',
  };

  const selectedItems = useMemo(() => {
    if (!selectedSale) return [];
    return selectedSale.items.filter((i) => selections[i.productId]?.checked);
  }, [selectedSale, selections]);

  const totalRefund = useMemo(() => {
    return Math.round(
      selectedItems.reduce((sum, i) => {
        const sel = selections[i.productId];
        const price = i.finalUnitPrice > 0 ? i.finalUnitPrice : i.unitPrice;
        return sum + price * sel.qty;
      }, 0) * 100
    ) / 100;
  }, [selectedItems, selections]);

  const manualTotal = useMemo(() => {
    return Math.round(manualItems.reduce((sum, m) => sum + m.product.sellingPrice * m.qty, 0) * 100) / 100;
  }, [manualItems]);

  const handleSearch = async () => {
    if (!invoice.trim() && !barcode.trim() && !customer.trim() && !dateFrom && !dateTo) {
      toast.error('Enter a receipt/invoice number, barcode, customer name, or date to search');
      return;
    }
    setSearchLoading(true);
    try {
      const params = new URLSearchParams();
      if (invoice.trim()) params.set('invoice', invoice.trim());
      if (barcode.trim()) params.set('barcode', barcode.trim());
      if (customer.trim()) params.set('customer', customer.trim());
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      const res = await api.get(`/returns/search?${params.toString()}`);
      setSearchResults(res.data.data);
      setSearched(true);
      setSelectedSale(null);
      setSelections({});
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Search failed');
    } finally {
      setSearchLoading(false);
    }
  };

  const handleSelectSale = (sale: SearchableSale) => {
    setSelectedSale(sale);
    const init: Record<string, Selection> = {};
    sale.items.forEach((i) => {
      init[i.productId] = {
        checked: false,
        qty: 1,
        reason: '',
        restock: true,
      };
    });
    setSelections(init);
  };

  const setSel = (productId: string, patch: Partial<Selection>) => {
    setSelections((prev) => ({ ...prev, [productId]: { ...prev[productId], ...patch } }));
  };

  const handleReasonChange = (productId: string, reason: string) => {
    setSelections((prev) => {
      const current = prev[productId];
      const isDamage = DAMAGE_REASONS.includes(reason);
      return {
        ...prev,
        [productId]: { ...current, reason, restock: isDamage ? false : true },
      };
    });
  };

  const addManualItem = (product: Product) => {
    if (manualItems.some((m) => m.product.id === product.id)) {
      toast.error('Product already added');
      return;
    }
    setManualItems((prev) => [
      ...prev,
      { key: `${product.id}-${Date.now()}`, product, qty: 1, reason: '', restock: true },
    ]);
  };

  const updateManualItem = (key: string, patch: Partial<ManualItem>) => {
    setManualItems((prev) => prev.map((m) => (m.key === key ? { ...m, ...patch } : m)));
  };

  const removeManualItem = (key: string) => {
    setManualItems((prev) => prev.filter((m) => m.key !== key));
  };

  const manualReasonChange = (key: string, reason: string) => {
    setManualItems((prev) =>
      prev.map((m) =>
        m.key === key
          ? { ...m, reason, restock: DAMAGE_REASONS.includes(reason) ? false : true }
          : m
      )
    );
  };

  const openConfirm = () => {
    if (mode === 'invoice') {
      if (!selectedSale) {
        toast.error('Select an invoice first');
        return;
      }
      if (selectedItems.length === 0) {
        toast.error('Select at least one item to return');
        return;
      }
      for (const i of selectedItems) {
        const sel = selections[i.productId];
        if (!sel.reason) {
          toast.error(`Select a return reason for ${i.product?.name || 'item'}`);
          return;
        }
        if (sel.qty < 1 || sel.qty > i.availableToReturn) {
          toast.error(
            `Invalid return quantity for ${i.product?.name || 'item'} (available: ${i.availableToReturn})`
          );
          return;
        }
      }
    } else {
      if (manualItems.length === 0) {
        toast.error('Add at least one item to return');
        return;
      }
      for (const m of manualItems) {
        if (!m.reason) {
          toast.error(`Select a return reason for ${m.product.name}`);
          return;
        }
        if (m.qty < 1) {
          toast.error(`Invalid return quantity for ${m.product.name}`);
          return;
        }
      }
    }
    setConfirmOpen(true);
  };

  const confirmReturn = () => {
    if (mode === 'invoice' && selectedSale) {
      const payload: ReturnFormData = {
        saleId: selectedSale.id,
        items: selectedItems.map((i) => ({
          productId: i.productId,
          quantity: selections[i.productId].qty,
          reason: selections[i.productId].reason,
          restock: selections[i.productId].restock,
        })),
        refundMethod,
        notes: notes || undefined,
      };
      createMutation.mutate(payload);
    } else {
      const payload: ReturnFormData = {
        items: manualItems.map((m) => ({
          productId: m.product.id,
          quantity: m.qty,
          reason: m.reason,
          restock: m.restock,
        })),
        refundMethod,
        notes: [manualCustomer ? `Customer: ${manualCustomer}` : null, notes || null].filter(Boolean).join(' | ') || undefined,
      };
      createMutation.mutate(payload);
    }
  };

  const closeReceipt = () => {
    setShowReceipt(false);
    setReceipt(null);
  };

  const handlePrintReceipt = () => {
    if (!receipt) return;
    printReceipt(<ReturnReceipt receipt={receipt} business={receiptBusiness} />, { title: `Return Receipt ${receipt.returnNumber}` });
  };

  const resetFlow = () => {
    setSelectedSale(null);
    setSelections({});
    setSearchResults([]);
    setSearched(false);
    setManualItems([]);
    setManualCustomer('');
    setManualSearch('');
    setInvoice('');
    setBarcode('');
    setCustomer('');
    setDateFrom('');
    setDateTo('');
    setNotes('');
  };

  const renderStockOption = (nameId: string, restock: boolean, onRestock: (v: boolean) => void, reason: string) => {
    const isDamage = DAMAGE_REASONS.includes(reason);
    if (!isDamage) return null;
    return (
      <div className="mt-1 flex items-center gap-3">
        <label className="flex items-center gap-1.5 text-xs">
          <input
            type="radio"
            name={`restock-${nameId}`}
            checked={restock}
            onChange={() => onRestock(true)}
          />
          Return to Stock
        </label>
        <label className="flex items-center gap-1.5 text-xs">
          <input
            type="radio"
            name={`restock-${nameId}`}
            checked={!restock}
            onChange={() => onRestock(false)}
          />
          Send to Damaged Inventory
        </label>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Returns</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Search the original invoice and process a secure return
          </p>
        </div>
        {isAdmin && (
          <div className="flex rounded-lg border border-gray-300 p-1 dark:border-gray-600">
            <button
              onClick={() => setMode('invoice')}
              className={`rounded-md px-4 py-1.5 text-sm font-medium ${
                mode === 'invoice'
                  ? 'bg-primary-600 text-white'
                  : 'text-gray-600 dark:text-gray-300'
              }`}
            >
              Invoice Return
            </button>
            <button
              onClick={() => setMode('manual')}
              className={`rounded-md px-4 py-1.5 text-sm font-medium ${
                mode === 'manual'
                  ? 'bg-primary-600 text-white'
                  : 'text-gray-600 dark:text-gray-300'
              }`}
            >
              Manual Return (Admin)
            </button>
          </div>
        )}
      </div>

      {mode === 'invoice' ? (
        <>
          {/* Search original sale */}
          <Card title="1. Search Original Sale" subtitle="Find the sale using the receipt/invoice number, barcode, customer, or date">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <Input
                label="Receipt / Invoice Number"
                value={invoice}
                onChange={(e) => setInvoice(e.target.value)}
                placeholder="e.g. 1001"
              />
              <Input
                label="Barcode"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="Scan or type barcode"
              />
              <Input
                label="Customer Name"
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
                placeholder="Optional"
              />
              <Input
                label="Date From"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
              />
              <Input
                label="Date To"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
              />
            </div>
            <div className="mt-4 flex items-center gap-3">
              <Button onClick={handleSearch} loading={searchLoading} icon={<Search className="h-4 w-4" />}>
                Search Sale
              </Button>
              {(searched || searchResults.length > 0) && (
                <Button variant="ghost" onClick={resetFlow}>
                  Clear
                </Button>
              )}
            </div>
          </Card>

          {/* Search results */}
          {searched && searchResults.length === 0 && (
            <Card>
              <div className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">
                No matching invoices found. Check the receipt number and try again.
              </div>
            </Card>
          )}

          {searchResults.length > 0 && !selectedSale && (
            <Card title={`Matching Invoices (${searchResults.length})`}>
              <div className="divide-y divide-gray-100 dark:divide-gray-700">
                {searchResults.map((sale) => (
                  <button
                    key={sale.id}
                    onClick={() => handleSelectSale(sale)}
                    className="flex w-full items-center justify-between px-2 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-700/50"
                  >
                    <div>
                      <p className="font-medium text-gray-900 dark:text-white">{sale.invoiceNumber}</p>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        {new Date(sale.createdAt).toLocaleString()} • {sale.customer?.name || 'Walk-in'}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold text-gray-900 dark:text-white">{formatCurrency(sale.totalAmount)}</p>
                      <p className="text-xs text-gray-500 dark:text-gray-400">{sale.items.length} items</p>
                    </div>
                  </button>
                ))}
              </div>
            </Card>
          )}

          {/* Selected invoice details */}
          {selectedSale && (
            <>
              <Card title="2. Invoice Details" actions={
                <Button variant="ghost" size="sm" onClick={() => { setSelectedSale(null); setSelections({}); }}>
                  Change Invoice
                </Button>
              }>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <div>
                    <p className="text-xs text-gray-500 dark:text-gray-400">Invoice</p>
                    <p className="font-mono font-semibold text-gray-900 dark:text-white">{selectedSale.invoiceNumber}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 dark:text-gray-400">Date</p>
                    <p className="text-sm text-gray-900 dark:text-white">{new Date(selectedSale.createdAt).toLocaleString()}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 dark:text-gray-400">Customer</p>
                    <p className="text-sm text-gray-900 dark:text-white">{selectedSale.customer?.name || 'Walk-in'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 dark:text-gray-400">Payment</p>
                    <p className="text-sm text-gray-900 dark:text-white">{selectedSale.paymentMethod}</p>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-4 rounded-lg bg-gray-50 p-4 text-sm dark:bg-gray-700/50">
                  <div>
                    <p className="text-xs text-gray-500 dark:text-gray-400">Subtotal</p>
                    <p className="font-medium">{formatCurrency(selectedSale.subtotal)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 dark:text-gray-400">Discount</p>
                    <p className="font-medium text-red-500">-{formatCurrency(selectedSale.discountAmount)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 dark:text-gray-400">Total Paid</p>
                    <p className="font-semibold">{formatCurrency(selectedSale.totalAmount)}</p>
                  </div>
                </div>
              </Card>

              <Card title="3. Select Items to Return" subtitle="Tick the items and enter the quantity and reason">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[900px] text-sm">
                    <thead>
                      <tr className="border-b border-gray-200 text-left text-xs text-gray-500 dark:border-gray-700 dark:text-gray-400">
                        <th className="py-2 pr-2">Product</th>
                        <th className="py-2 pr-2 text-center">Purchased</th>
                        <th className="py-2 pr-2 text-right">Original Price</th>
                        <th className="py-2 pr-2 text-right">Discount</th>
                        <th className="py-2 pr-2 text-right">Final Price</th>
                        <th className="py-2 pr-2 text-center">Already Returned</th>
                        <th className="py-2 pr-2 text-center">Available</th>
                        <th className="py-2 pr-2 text-center">Qty</th>
                        <th className="py-2 pr-2">Reason</th>
                        <th className="py-2 text-center">Return</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedSale.items.map((item: SearchableSaleItem) => {
                        const sel = selections[item.productId] || { checked: false, qty: 1, reason: '', restock: true };
                        const canReturn = item.availableToReturn > 0;
                        return (
                          <tr key={item.productId} className="border-b border-gray-100 dark:border-gray-700/50">
                            <td className="py-2 pr-2 font-medium text-gray-900 dark:text-white">
                              {item.product?.name || 'Product'}
                            </td>
                            <td className="py-2 pr-2 text-center">{item.quantity}</td>
                            <td className="py-2 pr-2 text-right">{formatCurrency(item.originalUnitPrice || item.unitPrice)}</td>
                            <td className="py-2 pr-2 text-right text-red-500">
                              {item.totalDiscount > 0 ? `-${formatCurrency(item.totalDiscount)}` : '—'}
                            </td>
                            <td className="py-2 pr-2 text-right font-medium">
                              {formatCurrency(item.finalUnitPrice > 0 ? item.finalUnitPrice : item.unitPrice)}
                            </td>
                            <td className="py-2 pr-2 text-center text-red-500">{item.alreadyReturned}</td>
                            <td className="py-2 pr-2 text-center">
                              <span className={`font-semibold ${canReturn ? 'text-green-600 dark:text-green-400' : 'text-gray-400'}`}>
                                {item.availableToReturn}
                              </span>
                            </td>
                            <td className="py-2 pr-2 text-center">
                              <input
                                type="number"
                                min={1}
                                max={item.availableToReturn}
                                disabled={!sel.checked || !canReturn}
                                value={sel.qty}
                                onChange={(e) => setSel(item.productId, { qty: parseInt(e.target.value) || 1 })}
                                className="w-16 rounded-lg border border-gray-300 px-2 py-1 text-center text-sm disabled:opacity-50 dark:border-gray-600 dark:bg-gray-800"
                              />
                            </td>
                            <td className="py-2 pr-2">
                              <select
                                disabled={!sel.checked || !canReturn}
                                value={sel.reason}
                                onChange={(e) => handleReasonChange(item.productId, e.target.value)}
                                className="w-full rounded-lg border border-gray-300 px-2 py-1 text-sm disabled:opacity-50 dark:border-gray-600 dark:bg-gray-800"
                              >
                                <option value="" disabled>Select reason</option>
                                {RETURN_REASONS.map((r) => (
                                  <option key={r.value} value={r.value}>{r.label}</option>
                                ))}
                              </select>
                              {renderStockOption(
                                item.productId,
                                sel.restock,
                                (v) => setSel(item.productId, { restock: v }),
                                sel.reason
                              )}
                            </td>
                            <td className="py-2 text-center">
                              <input
                                type="checkbox"
                                disabled={!canReturn}
                                checked={sel.checked}
                                onChange={(e) => setSel(item.productId, { checked: e.target.checked })}
                                className="h-5 w-5 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          )}
        </>
      ) : (
        /* Manual Return (Admin only) */
        <>
          <div className="rounded-lg border border-yellow-200 bg-yellow-50 p-3 text-sm text-yellow-800 dark:border-yellow-800/50 dark:bg-yellow-900/20 dark:text-yellow-200">
            <div className="flex items-start gap-2">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                Manual returns are for customers without a receipt. Use only when you can verify the
                purchase. The return is recorded as a separate transaction and refunded at the current
                selling price.
              </p>
            </div>
          </div>

          <Card title="1. Return Details" subtitle="Enter the customer (optional) and add the returned products">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Input
                label="Customer Name"
                value={manualCustomer}
                onChange={(e) => setManualCustomer(e.target.value)}
                placeholder="Optional"
              />
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">Find Product</label>
                <Input
                  value={manualSearch}
                  onChange={(e) => setManualSearch(e.target.value)}
                  placeholder="Search by name, SKU, or barcode"
                  icon={<PackageSearch className="h-4 w-4" />}
                />
              </div>
            </div>

            {manualSearch.trim() && (
              <div className="mt-3 max-h-48 overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-600">
                {(products || []).map((p) => (
                  <button
                    key={p.id}
                    onClick={() => addManualItem(p)}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-gray-50 dark:hover:bg-gray-700/50"
                  >
                    <span className="font-medium text-gray-900 dark:text-white">{p.name}</span>
                    <span className="text-gray-500 dark:text-gray-400">
                      {formatCurrency(p.sellingPrice)} • Stock: {p.stockQuantity}
                    </span>
                  </button>
                ))}
                {(products || []).length === 0 && (
                  <div className="px-3 py-4 text-center text-sm text-gray-400">No products found</div>
                )}
              </div>
            )}

            <div className="mt-4 space-y-3">
              {manualItems.length === 0 && (
                <div className="py-6 text-center text-sm text-gray-400 dark:text-gray-500">
                  No products added yet. Search and click a product above to add it.
                </div>
              )}
              {manualItems.map((m) => (
                <div key={m.key} className="flex flex-wrap items-center gap-3 rounded-lg border border-gray-200 p-3 dark:border-gray-600">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-gray-900 dark:text-white">{m.product.name}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {formatCurrency(m.product.sellingPrice)} each
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      label="Qty"
                      type="number"
                      min={1}
                      value={m.qty}
                      onChange={(e) => updateManualItem(m.key, { qty: parseInt(e.target.value) || 1 })}
                      className="w-20"
                    />
                    <div className="w-44">
                      <Select
                        label="Reason"
                        value={m.reason}
                        onChange={(e) => manualReasonChange(m.key, e.target.value)}
                        options={RETURN_REASONS}
                        placeholder="Select reason"
                      />
                    </div>
                    <div className="flex h-14 flex-col justify-end pb-1 text-xs">
                      {DAMAGE_REASONS.includes(m.reason) && (
                        <div className="flex gap-3">
                          <label className="flex items-center gap-1.5">
                            <input
                              type="radio"
                              name={`manual-restock-${m.key}`}
                              checked={m.restock}
                              onChange={() => updateManualItem(m.key, { restock: true })}
                            />
                            Stock
                          </label>
                          <label className="flex items-center gap-1.5">
                            <input
                              type="radio"
                              name={`manual-restock-${m.key}`}
                              checked={!m.restock}
                              onChange={() => updateManualItem(m.key, { restock: false })}
                            />
                            Damaged
                          </label>
                        </div>
                      )}
                    </div>
                    <button
                      onClick={() => removeManualItem(m.key)}
                      className="self-end rounded-lg p-1 text-gray-400 hover:text-red-500"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </>
      )}

      {/* Refund summary */}
      {(mode === 'invoice' && selectedSale && selectedItems.length > 0) || (mode === 'manual' && manualItems.length > 0) ? (
        <Card title="4. Refund Summary" className={mode === 'manual' ? '' : ''}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg bg-gray-50 p-3 dark:bg-gray-700/50">
              <p className="text-xs text-gray-500 dark:text-gray-400">Items Returned</p>
              <p className="text-lg font-bold text-gray-900 dark:text-white">
                {mode === 'invoice' ? selectedItems.length : manualItems.length}
              </p>
            </div>
            <div className="rounded-lg bg-gray-50 p-3 dark:bg-gray-700/50">
              <p className="text-xs text-gray-500 dark:text-gray-400">Refund Amount</p>
              <p className="text-lg font-bold text-red-600 dark:text-red-400">
                {formatCurrency(mode === 'invoice' ? totalRefund : manualTotal)}
              </p>
            </div>
            <div>
              <Select
                label="Refund Method"
                value={refundMethod}
                onChange={(e) => setRefundMethod(e.target.value)}
                options={REFUND_METHODS}
              />
            </div>
            <div className="flex items-end">
              <Button
                className="w-full"
                size="lg"
                loading={createMutation.isPending}
                onClick={openConfirm}
              >
                Review & Confirm Return
              </Button>
            </div>
          </div>
          {notes && (
            <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">Note: {notes}</p>
          )}
        </Card>
      ) : (
        <Card>
          <div className="flex items-center justify-center gap-2 py-6 text-sm text-gray-400 dark:text-gray-500">
            <Search className="h-4 w-4" />
            {mode === 'invoice'
              ? 'Search and select an invoice, then tick the items to return'
              : 'Add returned products to see the refund summary'}
          </div>
        </Card>
      )}

      <ConfirmDialog
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={confirmReturn}
        loading={createMutation.isPending}
        title="Confirm Return"
        message={
          mode === 'invoice'
            ? `Return ${selectedItems.length} item(s) from ${selectedSale?.invoiceNumber} for ${formatCurrency(totalRefund)}. This will update inventory and reports.`
            : `Process manual return of ${manualItems.length} item(s) for ${formatCurrency(manualTotal)}. This will update inventory and reports.`
        }
        confirmLabel="Confirm Return"
        variant="warning"
      />

      {/* Return receipt */}
      {showReceipt && receipt && (
        <Modal isOpen={showReceipt} onClose={closeReceipt} title="Return Receipt" size="lg">
          <div className="max-h-[60vh] overflow-y-auto">
            <div className="flex justify-center rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-600">
              <ReturnReceipt receipt={receipt} business={receiptBusiness} />
            </div>
          </div>

          <div className="mt-4 flex gap-3">
            <Button variant="outline" onClick={closeReceipt} className="flex-1">
              Close
            </Button>
            <Button onClick={handlePrintReceipt} className="flex-1" icon={<Printer className="h-4 w-4" />}>
              Print Return Receipt
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
