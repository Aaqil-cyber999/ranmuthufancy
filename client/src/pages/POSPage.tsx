import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ShoppingCart, Minus, Plus, Trash2, Search, CreditCard, Banknote,
  Smartphone, Receipt, X, Printer, CheckCircle, ScanBarcode, Clock, Pause,
  Package, Barcode, Warehouse,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { formatCurrency } from '../lib/format';
import { queryKeys } from '../lib/queryKeys';
import { useAuthStore } from '../stores/authStore';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { Spinner } from '../components/ui/Spinner';
import type { Product, Customer, SaleFormData, HeldBill } from '../types';

interface CartItem {
  productId: string;
  name: string;
  sku: string;
  price: number;
  quantity: number;
  maxStock: number;
}

interface ReceiptData {
  business: { name: string; address: string; phone: string };
  sale: {
    id: string;
    invoiceNumber: string;
    subtotal: number;
    discountAmount: number;
    totalAmount: number;
    paidAmount: number;
    changeAmount: number;
    paymentMethod: string;
    status: string;
    createdAt: string;
    customer: { name: string } | null;
    user: { firstName: string; lastName: string };
    items: {
      quantity: number;
      unitPrice: number;
      discount: number;
      totalAmount: number;
      product: { name: string; unit: string };
    }[];
  };
}

export default function POSPage() {
  const queryClient = useQueryClient();
  const receiptRef = useRef<HTMLDivElement>(null);
  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const isCashier = user?.role === 'CASHIER';
  const [cart, setCart] = useState<CartItem[]>([]);
  const [search, setSearch] = useState('');
  const [barcodeScan, setBarcodeScan] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [amountPaid, setAmountPaid] = useState(0);
  const [showPayment, setShowPayment] = useState(false);
  const [showReceipt, setShowReceipt] = useState(false);
  const [showHeldBills, setShowHeldBills] = useState(false);
  const [completedSaleId, setCompletedSaleId] = useState<string | null>(null);

  const { data: products, isLoading: productsLoading } = useQuery({
    queryKey: queryKeys.products.list({ search, isActive: true }),
    queryFn: async () => {
      const res = await api.get(`/products?search=${search}&isActive=true&limit=50`);
      return res.data.data as Product[];
    },
  });

  const { data: customers } = useQuery({
    queryKey: queryKeys.customers.list({}),
    queryFn: async () => {
      const res = await api.get('/customers?limit=100');
      return res.data.data as Customer[];
    },
  });

  const { data: receiptData } = useQuery({
    queryKey: ['receipt', completedSaleId],
    queryFn: async () => {
      const res = await api.get(`/sales/${completedSaleId}/receipt`);
      return res.data.data as ReceiptData;
    },
    enabled: !!completedSaleId && showReceipt,
  });

  const saleMutation = useMutation({
    mutationFn: async (data: SaleFormData) => {
      const res = await api.post('/sales', data);
      return res.data;
    },
    onSuccess: (response) => {
      queryClient.invalidateQueries({ queryKey: ['products', 'list'] });
      const saleId = response.data.id;
      setCompletedSaleId(saleId);
      setShowPayment(false);
      setShowReceipt(true);
      toast.success('Sale completed successfully!');
      setCart([]);
      setPaymentMethod('CASH');
      setSelectedCustomer('');
    },
    onError: (error: Error & { response?: { data?: { message?: string } } }) => {
      toast.error(error.response?.data?.message || 'Failed to complete sale');
    },
  });

  const { data: heldBills = [] } = useQuery({
    queryKey: queryKeys.heldBills.all,
    queryFn: async () => {
      const res = await api.get('/held-bills');
      return res.data.data as HeldBill[];
    },
    enabled: showHeldBills,
  });

  const holdBillMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post('/held-bills', {
        customerId: selectedCustomer || null,
        items: cart.map((item) => ({
          productId: item.productId,
          name: item.name,
          sku: item.sku,
          price: item.price,
          quantity: item.quantity,
        })),
      });
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.heldBills.all });
      toast.success('Bill held successfully');
      setCart([]);
      setSelectedCustomer('');
    },
    onError: (error: Error & { response?: { data?: { message?: string } } }) => {
      toast.error(error.response?.data?.message || 'Failed to hold bill');
    },
  });

  const deleteHeldBillMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.delete(`/held-bills/${id}`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.heldBills.all });
      toast.success('Held bill cancelled');
    },
    onError: (error: Error & { response?: { data?: { message?: string } } }) => {
      toast.error(error.response?.data?.message || 'Failed to cancel held bill');
    },
  });

  const addToCart = (product: Product) => {
    const existing = cart.find((item) => item.productId === product.id);
    if (existing) {
      if (existing.quantity >= product.stockQuantity) {
        toast.error('Insufficient stock');
        return;
      }
      setCart(
        cart.map((item) =>
          item.productId === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        )
      );
    } else {
      if (product.stockQuantity <= 0) {
        toast.error('Product out of stock');
        return;
      }
      setCart([
        ...cart,
        {
          productId: product.id,
          name: product.name,
          sku: product.sku,
          price: product.sellingPrice,
          quantity: 1,
          maxStock: product.stockQuantity,
        },
      ]);
    }
    toast.success(`${product.name} added to cart`);
  };

  const handleBarcodeScan = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const code = barcodeScan.trim();
    if (!code) return;
    try {
      const res = await api.get(`/products?barcode=${code}&isActive=true&limit=1`);
      const found = res.data.data as Product[];
      if (found.length === 0) {
        toast.error(`No product found for barcode: ${code}`);
      } else {
        addToCart(found[0]);
      }
    } catch {
      toast.error('Failed to scan barcode');
    }
    setBarcodeScan('');
    barcodeInputRef.current?.focus();
  };

  const updateQuantity = (productId: string, quantity: number) => {
    const item = cart.find((i) => i.productId === productId);
    if (!item) return;
    if (quantity <= 0) {
      setCart(cart.filter((i) => i.productId !== productId));
    } else if (quantity > item.maxStock) {
      toast.error('Insufficient stock');
    } else {
      setCart(cart.map((i) => (i.productId === productId ? { ...i, quantity } : i)));
    }
  };

  const removeFromCart = (productId: string) => {
    setCart(cart.filter((i) => i.productId !== productId));
  };

  const handleHoldBill = () => {
    if (cart.length === 0) {
      toast.error('Cart is empty');
      return;
    }
    holdBillMutation.mutate();
  };

  const handleResumeHeldBill = (bill: HeldBill) => {
    if (cart.length > 0) {
      toast.error('Complete or clear the current cart before resuming a held bill');
      return;
    }
    const restored: CartItem[] = bill.items.map((item) => ({
      productId: item.productId,
      name: item.name,
      sku: item.sku,
      price: item.unitPrice,
      quantity: item.quantity,
      maxStock: 999,
    }));
    setCart(restored);
    setSelectedCustomer(bill.customerId || '');
    setShowHeldBills(false);
    toast.success(`Resumed bill ${bill.referenceNumber}`);
    deleteHeldBillMutation.mutate(bill.id);
  };

  const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const total = subtotal;

  useEffect(() => {
    if (paymentMethod === 'CASH') {
      setAmountPaid(0);
    } else {
      setAmountPaid(total);
    }
  }, [total, paymentMethod]);

  const change = paymentMethod === 'CASH' && amountPaid > total ? amountPaid - total : 0;
  const remaining = amountPaid < total ? total - amountPaid : 0;

  const handleCheckout = () => {
    if (cart.length === 0) {
      toast.error('Cart is empty');
      return;
    }
    setShowPayment(true);
  };

  const handlePayment = () => {
    if (amountPaid <= 0) {
      toast.error('Please enter amount received');
      return;
    }
    if (amountPaid < total) {
      toast.error('Amount received is less than total');
      return;
    }
    const saleData: SaleFormData = {
      customerId: selectedCustomer || undefined,
      items: cart.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
        discount: 0,
      })),
      paymentMethod,
      paidAmount: amountPaid,
    };
    saleMutation.mutate(saleData);
  };

  const handlePrintReceipt = () => {
    const printWindow = window.open('', '_blank', 'width=400,height=600');
    if (!printWindow || !receiptRef.current) return;
    printWindow.document.write(
      '<html><head><title>Receipt</title>' +
      '<style>' +
      'body{font-family:"Courier New",monospace;font-size:12px;margin:10px;width:280px}' +
      '.center{text-align:center}.bold{font-weight:bold}' +
      '.line{border-top:1px dashed #000;margin:8px 0}' +
      'table{width:100%;border-collapse:collapse}' +
      'th,td{padding:2px 0;text-align:left}' +
      'th:last-child,td:last-child{text-align:right}' +
      '</style></head><body>' +
      receiptRef.current.innerHTML +
      '</body></html>'
    );
    printWindow.document.close();
    printWindow.print();
  };

  const closeReceipt = () => {
    setShowReceipt(false);
    setCompletedSaleId(null);
    setAmountPaid(0);
  };



  return (
    <div className={`flex ${isCashier ? 'h-screen' : 'h-[calc(100vh-4rem)]'} gap-4`}>
      {/* Product Grid */}
      <div className="flex flex-1 flex-col overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
        <div className="border-b border-gray-200 p-4 dark:border-gray-700">
          {isCashier && (
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-600 text-white font-bold text-sm">POS</div>
                <span className="text-lg font-bold text-gray-900 dark:text-white">Point of Sale</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => navigate('/products')}
                  className="flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
                >
                  <Package className="h-4 w-4" />
                  Products
                </button>
                <button
                  onClick={() => navigate('/barcodes')}
                  className="flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
                >
                  <Barcode className="h-4 w-4" />
                  Barcodes
                </button>
                <button
                  onClick={() => navigate('/inventory')}
                  className="flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
                >
                  <Warehouse className="h-4 w-4" />
                  Inventory
                </button>
                <button
                  onClick={logout}
                  className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
                >
                  Logout
                </button>
              </div>
            </div>
          )}
          <div className="mb-3 relative">
            <ScanBarcode className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary-500" />
            <input
              ref={barcodeInputRef}
              type="text"
              value={barcodeScan}
              onChange={(e) => setBarcodeScan(e.target.value)}
              onKeyDown={handleBarcodeScan}
              placeholder="Scan or enter barcode..."
              autoFocus
              className="w-full rounded-lg border-2 border-primary-300 bg-primary-50 py-2.5 pl-10 pr-4 text-sm font-medium placeholder:text-primary-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-primary-700 dark:bg-primary-900/20 dark:text-white dark:placeholder:text-primary-500"
            />
          </div>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products by name or SKU..."
              className="w-full rounded-lg border border-gray-300 bg-gray-50 py-2.5 pl-10 pr-4 text-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
            />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4">
          {productsLoading ? (
            <div className="flex items-center justify-center py-12">
              <Spinner />
            </div>
          ) : products && products.length > 0 ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {products.map((product) => (
                <button
                  key={product.id}
                  onClick={() => addToCart(product)}
                  disabled={product.stockQuantity <= 0}
                  className="flex flex-col items-center rounded-lg border border-gray-200 p-3 text-center transition-all hover:border-primary-300 hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed dark:border-gray-600 dark:hover:border-primary-600"
                >
                  <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-lg bg-primary-50 text-primary-600 dark:bg-primary-900/30 dark:text-primary-400">
                    <ShoppingCart className="h-6 w-6" />
                  </div>
                  <p className="w-full truncate text-xs font-medium text-gray-900 dark:text-white">
                    {product.name}
                  </p>
                  <p className="text-[10px] text-gray-500 dark:text-gray-400">{product.sku}</p>
                  <p className="mt-1 text-sm font-bold text-primary-600 dark:text-primary-400">
                    {formatCurrency(product.sellingPrice)}
                  </p>
                  <p className={`text-[10px] ${product.stockQuantity <= product.minStockLevel ? 'text-red-500' : 'text-green-500'}`}>
                    Stock: {product.stockQuantity}
                  </p>
                </button>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-12 text-gray-400">
              <ShoppingCart className="mb-2 h-8 w-8" />
              <p>No products found</p>
            </div>
          )}
        </div>
      </div>

      {/* Cart */}
      <div className="flex w-96 flex-col rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
        <div className="border-b border-gray-200 p-4 dark:border-gray-700">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
            Current Order ({cart.length} items)
          </h2>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {cart.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-gray-400">
              <ShoppingCart className="mb-2 h-8 w-8" />
              <p className="text-sm">Cart is empty</p>
            </div>
          ) : (
            <div className="space-y-3">
              {cart.map((item) => (
                <div
                  key={item.productId}
                  className="flex items-center gap-3 rounded-lg border border-gray-100 p-3 dark:border-gray-700"
                >
                  <div className="flex-1 min-w-0">
                    <p className="truncate text-sm font-medium text-gray-900 dark:text-white">
                      {item.name}
                    </p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {formatCurrency(item.price)} each
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => updateQuantity(item.productId, item.quantity - 1)}
                      className="rounded p-1 text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="w-8 text-center text-sm font-medium">{item.quantity}</span>
                    <button
                      onClick={() => updateQuantity(item.productId, item.quantity + 1)}
                      className="rounded p-1 text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                  <p className="w-20 text-right text-sm font-semibold text-gray-900 dark:text-white">
                    {formatCurrency(item.price * item.quantity)}
                  </p>
                  <button
                    onClick={() => removeFromCart(item.productId)}
                    className="rounded p-1 text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Totals */}
        <div className="border-t border-gray-200 p-4 dark:border-gray-700">
          <div className="mb-3">
            <Select
              label="Customer"
              value={selectedCustomer}
              onChange={(e) => setSelectedCustomer(e.target.value)}
              options={(customers || []).map((c) => ({ value: c.id, label: c.name }))}
              placeholder="Walk-in Customer"
            />
          </div>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between text-gray-600 dark:text-gray-400">
              <span>Subtotal</span>
              <span>{formatCurrency(subtotal)}</span>
            </div>
            <div className="border-t border-gray-200 pt-2 dark:border-gray-700">
              <div className="flex justify-between text-lg font-bold text-gray-900 dark:text-white">
                <span>Total</span>
                <span>{formatCurrency(total)}</span>
              </div>
            </div>
          </div>
          <div className="flex gap-2">
            <Button
              onClick={handleHoldBill}
              className="flex-1"
              variant="outline"
              disabled={cart.length === 0 || holdBillMutation.isPending}
              icon={<Pause className="h-4 w-4" />}
            >
              Hold Bill
            </Button>
            <Button
              onClick={() => setShowHeldBills(true)}
              className="flex-1"
              variant="outline"
              icon={<Clock className="h-4 w-4" />}
            >
              Held Bills
            </Button>
          </div>
          <Button
            onClick={handleCheckout}
            className="mt-2 w-full"
            size="lg"
            disabled={cart.length === 0}
            icon={<CreditCard className="h-5 w-5" />}
          >
            Proceed to Payment
          </Button>
        </div>
      </div>

      {/* Payment Modal */}
      {showPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="fixed inset-0 bg-black/50" onClick={() => setShowPayment(false)} />
          <div className="relative mx-4 w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-gray-800">
            <h2 className="mb-4 text-xl font-bold text-gray-900 dark:text-white">Payment</h2>
            <div className="mb-4 rounded-lg bg-gray-50 p-4 dark:bg-gray-700">
              <p className="text-sm text-gray-500 dark:text-gray-400">Total Amount</p>
              <p className="text-3xl font-bold text-gray-900 dark:text-white">{formatCurrency(total)}</p>
            </div>

            <div className="mb-4">
              <label className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300">
                Payment Method
              </label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { value: 'CASH', label: 'Cash', icon: <Banknote className="h-4 w-4" /> },
                  { value: 'CARD', label: 'Card', icon: <CreditCard className="h-4 w-4" /> },
                  { value: 'MOBILE_PAYMENT', label: 'Mobile', icon: <Smartphone className="h-4 w-4" /> },
                  { value: 'BANK_TRANSFER', label: 'Bank Transfer', icon: <Receipt className="h-4 w-4" /> },
                ].map((method) => (
                  <button
                    key={method.value}
                    onClick={() => setPaymentMethod(method.value)}
                    className={`flex items-center gap-2 rounded-lg border p-3 text-sm font-medium transition-colors ${
                      paymentMethod === method.value
                        ? 'border-primary-500 bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-400'
                        : 'border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700'
                    }`}
                  >
                    {method.icon}
                    {method.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mb-3">
              <Input
                label={paymentMethod === 'CASH' ? 'Amount Received' : 'Amount Paid'}
                type="number"
                step="0.01"
                min="0"
                value={amountPaid || ''}
                onChange={(e) => setAmountPaid(parseFloat(e.target.value) || 0)}
                placeholder="0.00"
              />
            </div>

            {paymentMethod === 'CASH' && change > 0 && (
              <div className="mb-3 rounded-lg bg-green-50 p-3 dark:bg-green-900/20">
                <div className="flex justify-between">
                  <span className="text-sm font-medium text-green-700 dark:text-green-400">Change</span>
                  <span className="text-lg font-bold text-green-700 dark:text-green-400">
                    {formatCurrency(change)}
                  </span>
                </div>
              </div>
            )}

            {remaining > 0 && (
              <div className="mb-3 rounded-lg bg-red-50 p-3 dark:bg-red-900/20">
                <div className="flex justify-between">
                  <span className="text-sm font-medium text-red-700 dark:text-red-400">Remaining</span>
                  <span className="text-lg font-bold text-red-700 dark:text-red-400">
                    {formatCurrency(remaining)}
                  </span>
                </div>
              </div>
            )}

            <div className="mt-4 flex gap-3">
              <Button
                variant="outline"
                onClick={() => setShowPayment(false)}
                className="flex-1"
              >
                Cancel
              </Button>
              <Button
                onClick={handlePayment}
                loading={saleMutation.isPending}
                className="flex-1"
                disabled={amountPaid <= 0 || amountPaid < total}
              >
                Complete Sale
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Receipt Modal */}
      {showReceipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="fixed inset-0 bg-black/50" onClick={closeReceipt} />
          <div className="relative mx-4 flex w-full max-w-lg flex-col rounded-2xl bg-white shadow-xl dark:bg-gray-800">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-gray-200 p-4 dark:border-gray-700">
              <div className="flex items-center gap-2">
                <CheckCircle className="h-5 w-5 text-green-500" />
                <h2 className="text-lg font-bold text-gray-900 dark:text-white">Sale Complete</h2>
              </div>
              <button
                onClick={closeReceipt}
                className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Receipt Content */}
            <div className="max-h-[60vh] overflow-y-auto p-4">
              {!receiptData ? (
                <div className="flex items-center justify-center py-8">
                  <Spinner />
                </div>
              ) : (
                <div ref={receiptRef} className="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-600 dark:bg-gray-900">
                  <div className="text-center">
                    <p className="text-lg font-bold">{receiptData.business.name}</p>
                    <p className="text-xs text-gray-500">{receiptData.business.address}</p>
                    <p className="text-xs text-gray-500">Tel: {receiptData.business.phone}</p>
                  </div>

                  <div className="my-3 border-t border-dashed border-gray-300" />

                  <div className="text-center">
                    <p className="text-sm font-bold">RECEIPT</p>
                    <p className="text-xs text-gray-500">{receiptData.sale.invoiceNumber}</p>
                    <p className="text-xs text-gray-500">
                      {new Date(receiptData.sale.createdAt).toLocaleString()}
                    </p>
                    <p className="text-xs text-gray-500">
                      Cashier: {receiptData.sale.user.firstName} {receiptData.sale.user.lastName}
                    </p>
                  </div>

                  <div className="my-3 border-t border-dashed border-gray-300" />

                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-gray-200">
                        <th className="pb-1 text-left">Item</th>
                        <th className="pb-1 text-center">Qty</th>
                        <th className="pb-1 text-right">Price</th>
                        <th className="pb-1 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {receiptData.sale.items.map((item, idx) => (
                        <tr key={idx} className="border-b border-gray-100">
                          <td className="py-1">{item.product.name}</td>
                          <td className="py-1 text-center">{item.quantity}</td>
                          <td className="py-1 text-right">{formatCurrency(item.unitPrice)}</td>
                          <td className="py-1 text-right">{formatCurrency(item.totalAmount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  <div className="my-3 border-t border-dashed border-gray-300" />

                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span>Subtotal</span>
                      <span>{formatCurrency(receiptData.sale.subtotal)}</span>
                    </div>
                    {receiptData.sale.discountAmount > 0 && (
                      <div className="flex justify-between text-red-500">
                        <span>Discount</span>
                        <span>-{formatCurrency(receiptData.sale.discountAmount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between border-t border-gray-200 pt-1 text-sm font-bold">
                      <span>TOTAL</span>
                      <span>{formatCurrency(receiptData.sale.totalAmount)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Paid ({receiptData.sale.paymentMethod})</span>
                      <span>{formatCurrency(receiptData.sale.paidAmount)}</span>
                    </div>
                    {receiptData.sale.changeAmount > 0 && (
                      <div className="flex justify-between font-bold">
                        <span>Change</span>
                        <span>{formatCurrency(receiptData.sale.changeAmount)}</span>
                      </div>
                    )}
                  </div>

                  <div className="my-3 border-t border-dashed border-gray-300" />

                  <p className="text-center text-xs text-gray-500">Thank you for your purchase!</p>
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="flex gap-3 border-t border-gray-200 p-4 dark:border-gray-700">
              <Button
                variant="outline"
                onClick={closeReceipt}
                className="flex-1"
              >
                Close
              </Button>
              <Button
                onClick={handlePrintReceipt}
                className="flex-1"
                icon={<Printer className="h-4 w-4" />}
                disabled={!receiptData}
              >
                Print Receipt
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Held Bills Modal */}
      {showHeldBills && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="fixed inset-0 bg-black/50" onClick={() => setShowHeldBills(false)} />
          <div className="relative mx-4 flex w-full max-w-2xl flex-col rounded-2xl bg-white shadow-xl dark:bg-gray-800">
            <div className="flex items-center justify-between border-b border-gray-200 p-4 dark:border-gray-700">
              <div className="flex items-center gap-2">
                <Clock className="h-5 w-5 text-amber-500" />
                <h2 className="text-lg font-bold text-gray-900 dark:text-white">Held Bills</h2>
              </div>
              <button
                onClick={() => setShowHeldBills(false)}
                className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="max-h-[60vh] overflow-y-auto p-4">
              {heldBills.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-gray-400">
                  <Clock className="mb-2 h-8 w-8" />
                  <p className="text-sm">No held bills</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {heldBills.map((bill) => (
                    <div
                      key={bill.id}
                      className="rounded-lg border border-gray-200 p-4 dark:border-gray-600"
                    >
                      <div className="mb-2 flex items-start justify-between">
                        <div>
                          <p className="text-sm font-semibold text-gray-900 dark:text-white">
                            {bill.referenceNumber}
                          </p>
                          <p className="text-xs text-gray-500 dark:text-gray-400">
                            {new Date(bill.createdAt).toLocaleString()}
                            {bill.customer && ` • ${bill.customer.name}`}
                          </p>
                        </div>
                        <p className="text-sm font-bold text-gray-900 dark:text-white">
                          Rs. ${bill.totalAmount.toFixed(2)}
                        </p>
                      </div>

                      <div className="mb-3 text-xs text-gray-500 dark:text-gray-400">
                        {bill.items.length} item{bill.items.length !== 1 ? 's' : ''}:
                        {' '}{bill.items.map((i) => `${i.name} x${i.quantity}`).join(', ')}
                      </div>

                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          onClick={() => handleResumeHeldBill(bill)}
                          icon={<ShoppingCart className="h-3 w-3" />}
                        >
                          Resume
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => deleteHeldBillMutation.mutate(bill.id)}
                          icon={<Trash2 className="h-3 w-3" />}
                          disabled={deleteHeldBillMutation.isPending}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
