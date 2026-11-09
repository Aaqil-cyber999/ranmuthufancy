import { useState, useEffect, useRef, type PointerEvent as ReactPointerEvent, type CSSProperties } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ShoppingCart, Minus, Plus, Trash2, Search, CreditCard, Banknote,
  Smartphone, Receipt, X, Printer, CheckCircle, ScanBarcode, Clock, Pause,
  Package, Barcode, Warehouse, Star, Pencil, Eye, Settings,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { formatCurrency } from '../lib/format';
import { queryKeys } from '../lib/queryKeys';
import { useAuthStore } from '../stores/authStore';
import { useDebounce } from '../lib/hooks';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Spinner } from '../components/ui/Spinner';
import { SaleReceipt } from '../components/receipt/SaleReceipt';
import { printSaleReceipt } from '../components/receipt/printSaleReceipt';
import { printReceipt } from '../components/receipt/printReceipt';
import { kickCashDrawer, restoreEscPosPort } from '../components/receipt/escpos';
import { parseReceiptSettings } from '../components/receipt/receiptSettings';
import type { SaleReceiptData } from '../components/receipt/receiptTypes';
import type { Product, SaleFormData, HeldBill } from '../types';

const FAVORITE_SLOTS = 24;

interface CartItem {
  cartKey: string;
  productId: string;
  name: string;
  sku: string;
  price: number;
  finalPrice: number;
  quantity: number;
  maxStock: number;
}

export default function POSPage() {
  const queryClient = useQueryClient();
  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const layoutRef = useRef<HTMLDivElement>(null);
  const [cartWidth, setCartWidth] = useState(544);
  const startResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = cartWidth;
    const layout = layoutRef.current;
    const maxW = layout ? layout.clientWidth * 0.72 : window.innerWidth * 0.72;
    const onMove = (ev: PointerEvent) => {
      setCartWidth(Math.min(maxW, Math.max(320, startW + (startX - ev.clientX))));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const isCashier = user?.role === 'CASHIER';
  // The cart must survive navigating away from the POS (e.g. to Inventory),
  // otherwise items added before checkout would silently disappear. It is
  // restored from sessionStorage on mount and saved on every change; stock is
  // still only decremented server-side when the sale is completed.
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = sessionStorage.getItem('pos-cart');
      const parsed = saved ? JSON.parse(saved) : null;
      return Array.isArray(parsed) ? (parsed as CartItem[]) : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem('pos-cart', JSON.stringify(cart));
    } catch {
      // ignore storage errors
    }
  }, [cart]);
  const [search, setSearch] = useState('');
  const [barcodeScan, setBarcodeScan] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [amountPaid, setAmountPaid] = useState(0);
  const [showPayment, setShowPayment] = useState(false);
  const [showReceipt, setShowReceipt] = useState(false);
  const [showHeldBills, setShowHeldBills] = useState(false);
  const [priceSelectProduct, setPriceSelectProduct] = useState<Product | null>(null);
  const [receiptData, setReceiptData] = useState<SaleReceiptData | null>(null);
  const [favoriteIds, setFavoriteIds] = useState<(string | null)[]>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem('pos-favorite-products') || '[]');
      if (Array.isArray(parsed)) {
        return Array.from({ length: FAVORITE_SLOTS }, (_, i) => parsed[i] ?? null);
      }
    } catch {
      // ignore corrupt storage
    }
    return Array(FAVORITE_SLOTS).fill(null);
  });
  const [editingTile, setEditingTile] = useState<number | null>(null);
  const [tileSearch, setTileSearch] = useState<string[]>(Array(FAVORITE_SLOTS).fill(''));
  const [pickedProducts, setPickedProducts] = useState<Record<string, Product>>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem('pos-favorite-product-cache') || '{}');
      if (parsed && typeof parsed === 'object') return parsed as Record<string, Product>;
    } catch {
      // ignore corrupt storage
    }
    return {};
  });

  const debouncedSearch = useDebounce(search, 300);
  const debouncedTileSearch = useDebounce(editingTile !== null ? tileSearch[editingTile] : '', 300);

  const { data: tileSearchResults } = useQuery({
    queryKey: ['pos', 'favorite-search', debouncedTileSearch],
    queryFn: async () => {
      if (!debouncedTileSearch.trim()) return [] as Product[];
      const res = await api.get(`/products?search=${encodeURIComponent(debouncedTileSearch)}&isActive=true&limit=1000`);
      return res.data.data as Product[];
    },
    enabled: editingTile !== null && debouncedTileSearch.trim().length > 0,
  });

  const { data: products, isLoading: productsLoading } = useQuery({
    queryKey: queryKeys.products.list({ search: debouncedSearch, isActive: true }),
    queryFn: async () => {
      const res = await api.get(`/products?search=${encodeURIComponent(debouncedSearch)}&isActive=true&limit=50`);
      return res.data.data as Product[];
    },
  });

  const { data: allProducts } = useQuery({
    queryKey: ['products', 'all-active'],
    queryFn: async () => {
      const res = await api.get('/products?isActive=true&limit=1000');
      return res.data.data as Product[];
    },
  });

  const { data: settings } = useQuery({
    queryKey: queryKeys.settings.all,
    queryFn: async () => {
      const res = await api.get('/settings');
      return res.data.data as Record<string, string>;
    },
  });
  const receiptSettings = parseReceiptSettings(settings);

  const saleLockRef = useRef(false);
  const printingRef = useRef(false);
  const amountInputRef = useRef<HTMLInputElement>(null);
  const lastAddedProductIdRef = useRef<string | null>(null);

  // Reconnect a previously-authorized USB thermal printer in the background so
  // the fast ESC/POS print path is ready on the first sale after page load.
  useEffect(() => {
    restoreEscPosPort();
  }, []);

  // Focus the amount field as soon as the payment modal opens.
  useEffect(() => {
    if (showPayment) {
      setTimeout(() => amountInputRef.current?.focus(), 50);
    }
  }, [showPayment]);

  const pendingAddRef = useRef<string | null>(null);
  useEffect(() => {
    const id = searchParams.get('add');
    if (id) {
      pendingAddRef.current = id;
      const url = new URL(window.location.href);
      url.searchParams.delete('add');
      window.history.replaceState({}, '', url.toString());
    }
  }, [searchParams]);

  useEffect(() => {
    if (!pendingAddRef.current || !allProducts) return;
    const id = pendingAddRef.current;
    pendingAddRef.current = null;
    const product = allProducts.find((p) => p.id === id);
    if (product) {
      addToCart(product);
    } else {
      toast.error('Product not found');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allProducts]);

  const persistFavorites = (ids: (string | null)[]) => {
    try {
      localStorage.setItem('pos-favorite-products', JSON.stringify(ids));
    } catch {
      // ignore storage errors
    }
  };

  const assignFavorite = (slot: number, product: Product) => {
    setFavoriteIds((prev) => {
      const next = [...prev];
      next[slot] = product.id;
      persistFavorites(next);
      return next;
    });
    setPickedProducts((prev) => {
      const next = { ...prev, [product.id]: product };
      try {
        localStorage.setItem('pos-favorite-product-cache', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
    setEditingTile(null);
    setTileSearch((prev) => {
      const next = [...prev];
      next[slot] = '';
      return next;
    });
  };

  const clearFavorite = (slot: number) => {
    setFavoriteIds((prev) => {
      const next = [...prev];
      next[slot] = null;
      persistFavorites(next);
      return next;
    });
  };

  const favorites = favoriteIds.map((id) =>
    id ? allProducts?.find((p) => p.id === id) ?? pickedProducts[id] ?? null : null
  );

  const pickerResults = () => {
    if (editingTile === null) return [] as Product[];
    const q = tileSearch[editingTile].trim().toLowerCase();
    const assigned = new Set(favoriteIds.filter((id): id is string => !!id));
    const base = q ? (tileSearchResults ?? []) : (allProducts ?? []);
    return base
      .filter(
        (p) =>
          !assigned.has(p.id) &&
          (!q || p.name.toLowerCase().includes(q) || (p.sku || '').toLowerCase().includes(q))
      )
      .slice(0, 200);
  };

  const saleMutation = useMutation({
    mutationFn: async (data: SaleFormData) => {
      const res = await api.post('/sales', data);
      return res.data;
    },
    onSuccess: (response) => {
      const sale = response.data;
      const receipt: SaleReceiptData = {
        // Prefer the business header from the sale response; fall back to the
        // settings already cached in this page so the receipt never depends on
        // extra round trips.
        business: sale.business || {
          name: settings?.business_name || 'POS System',
          address: settings?.business_address || '',
          phone: settings?.business_phone || '',
          receiptFooter: settings?.receiptFooter || '',
          paperSize: settings?.paperSize || String(receiptSettings.paperSize),
        },
        sale: {
          id: sale.id,
          invoiceNumber: sale.invoiceNumber,
          subtotal: sale.subtotal,
          discountAmount: sale.discountAmount,
          totalAmount: sale.totalAmount,
          paidAmount: sale.paidAmount,
          changeAmount: sale.changeAmount,
          paymentMethod: sale.paymentMethod,
          status: sale.status,
          createdAt: sale.createdAt,
          customer: sale.customer ?? null,
          user: sale.user,
          items: (sale.items || []).map((item: any) => ({
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            originalUnitPrice: item.originalUnitPrice,
            finalUnitPrice: item.finalUnitPrice,
            discountPerUnit: item.discountPerUnit,
            totalDiscount: item.totalDiscount,
            discount: item.discount,
            totalAmount: item.totalAmount,
            product: item.product,
          })),
        },
      };
      setReceiptData(receipt);
      setShowPayment(false);
      setShowReceipt(true);
      toast.success('Sale completed successfully!');
      setCart([]);
      setPaymentMethod('CASH');
      setSelectedCustomer('');

      // Refresh the product grid and inventory AFTER the receipt modal has had
      // a chance to paint. These refetches re-render the whole tile grid, so
      // running them in the same tick as the state updates would compete with
      // (and visibly delay) the receipt preview's first paint.
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ['products'] });
        queryClient.invalidateQueries({ queryKey: ['inventory'] });
      }, 0);

      // Auto-print only after the receipt preview has painted. Calling
      // window.print() in the same synchronous block as the state updates (or
      // even one animation frame earlier, which fires before the paint) makes
      // Chrome block the main thread behind the print dialog, which visibly
      // delays the receipt preview from appearing.
      if (receiptSettings.autoPrint) {
        setTimeout(() => {
          printSaleReceipt(receipt, receiptSettings);
        }, 250);
      }
    },
    onError: (error: Error & { response?: { data?: { message?: string } } }) => {
      toast.error(error.response?.data?.message || 'Failed to complete sale');
    },
    onSettled: () => {
      saleLockRef.current = false;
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

  const addToCart = (product: Product, overridePrice?: number, usePrice2?: boolean) => {
    const price = overridePrice ?? product.sellingPrice;
    const cartKey = `${product.id}-${price}`;
    const existing = cart.find((item) => item.cartKey === cartKey);
    if (existing) {
      if (existing.quantity >= product.stockQuantity) {
        toast.error('Insufficient stock');
        return;
      }
      setCart((current) =>
        current.map((item) =>
          item.cartKey === cartKey
            ? { ...item, quantity: Math.min(item.quantity + 1, product.stockQuantity) }
            : item
        )
      );
    } else {
      if (product.stockQuantity <= 0) {
        toast.error('Product out of stock');
        return;
      }
      const usingPrice2 =
        usePrice2 ??
        (product.sellingPrice2 != null && price === product.sellingPrice2 && price !== product.sellingPrice);
      const rate = Math.min(Math.max((usingPrice2 ? product.discountRate2 : product.discountRate) || 0, 0), 100);
      const finalPrice = rate > 0 ? Math.round(price * (1 - rate / 100) * 100) / 100 : price;
      setCart((current) =>
        current.some((i) => i.cartKey === cartKey)
          ? current.map((item) =>
              item.cartKey === cartKey
                ? { ...item, quantity: Math.min(item.quantity + 1, product.stockQuantity) }
                : item
            )
          : [
              ...current,
              {
                cartKey,
                productId: product.id,
                name: product.name,
                sku: product.sku,
                price,
                finalPrice,
                quantity: 1,
                maxStock: product.stockQuantity,
              },
            ]
      );
    }
    scrollToCartItem(cartKey);
    lastAddedProductIdRef.current = cartKey;
    focusPriceInput(cartKey);
    toast.success(`${product.name} added to cart`);
  };

  const handleBarcodeScan = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const code = barcodeScan.trim();
    if (!code) {
      if (cart.length > 0) handleCheckout();
      return;
    }
    try {
      const res = await api.get(`/products?barcode=${code}&isActive=true&limit=1`);
      const found = res.data.data as Product[];
      if (found.length === 0) {
        toast.error(`No product found for barcode: ${code}`);
      } else {
        const product = found[0];
        if (product.sellingPrice2 != null && product.sellingPrice2 > 0) {
          setPriceSelectProduct(product);
        } else {
          addToCart(product);
        }
      }
    } catch {
      toast.error('Failed to scan barcode');
    }
    setBarcodeScan('');
    setTimeout(() => barcodeInputRef.current?.focus(), 60);
  };

  const updateQuantity = (cartKey: string, quantity: number) => {
    const item = cart.find((i) => i.cartKey === cartKey);
    if (!item) return;
    if (quantity <= 0) {
      setCart(cart.filter((i) => i.cartKey !== cartKey));
    } else if (quantity > item.maxStock) {
      toast.error('Insufficient stock');
    } else {
      setCart(cart.map((i) => (i.cartKey === cartKey ? { ...i, quantity } : i)));
    }
  };

  const updateFinalPrice = (cartKey: string, value: string) => {
    const item = cart.find((i) => i.cartKey === cartKey);
    if (!item) return;
    const parsed = parseFloat(value);
    const finalPrice = isNaN(parsed) ? 0 : Math.min(Math.max(parsed, 0), item.price);
    setCart(cart.map((i) => (i.cartKey === cartKey ? { ...i, finalPrice } : i)));
  };

  const removeFromCart = (cartKey: string) => {
    setCart(cart.filter((i) => i.cartKey !== cartKey));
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
      cartKey: `${item.productId}-${item.unitPrice}`,
      productId: item.productId,
      name: item.name,
      sku: item.sku,
      price: item.unitPrice,
      finalPrice: item.unitPrice,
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
  const totalDiscount = cart.reduce((sum, item) => sum + (item.price - item.finalPrice) * item.quantity, 0);
  const total = subtotal - totalDiscount;

  const scrollToCartItem = (cartKey: string) => {
    setTimeout(() => {
      document
        .querySelector(`[data-cart-item="${cartKey}"]`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 0);
  };

  const focusPriceInput = (cartKey: string) => {
    setTimeout(() => {
      const input = document.querySelector<HTMLInputElement>(`[data-price-input="${cartKey}"]`);
      input?.focus();
      input?.select();
    }, 0);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (key === 'q') {
        const scanner = barcodeInputRef.current;
        if (document.activeElement === scanner && scanner && !scanner.value) {
          e.preventDefault();
          const lastId = lastAddedProductIdRef.current;
          const targetId =
            lastId && cart.some((i) => i.cartKey === lastId)
              ? lastId
              : cart[cart.length - 1]?.cartKey;
          if (targetId) {
            const input = document.querySelector<HTMLInputElement>(`[data-price-input="${targetId}"]`);
            input?.focus();
            input?.select();
          }
        }
      } else if (key === 'w') {
        const active = document.activeElement as HTMLElement | null;
        if (active && active.hasAttribute('data-price-input')) {
          e.preventDefault();
          barcodeInputRef.current?.focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [cart]);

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
    if (saleLockRef.current || saleMutation.isPending) return;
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
        finalPrice: item.finalPrice,
        originalUnitPrice: item.price,
      })),
      paymentMethod,
      paidAmount: amountPaid,
    };
    saleLockRef.current = true;
    saleMutation.mutate(saleData);
  };

  const handlePrintReceipt = async () => {
    if (!receiptData || printingRef.current) return;
    printingRef.current = true;
    try {
      const drawerOk = await kickCashDrawer().catch(() => false);
      if (!drawerOk) {
        toast('Connect receipt printer in Settings to open cash drawer', { icon: '💡' });
      }
      printReceipt(<SaleReceipt data={receiptData} />, {
        title: `Receipt ${receiptData.sale.invoiceNumber}`,
        paperWidth: receiptSettings.paperSize,
      });
    } finally {
      printingRef.current = false;
    }
  };

  const closeReceipt = () => {
    setShowReceipt(false);
    setReceiptData(null);
    setAmountPaid(0);
  };

  return (
    <div
      ref={layoutRef}
      style={{ '--cart-w': `${cartWidth}px` } as CSSProperties}
      className={`flex flex-col gap-4 lg:flex-row ${isCashier ? 'h-screen' : 'h-[calc(100vh-7rem)]'}`}
    >
      {/* Product Grid */}
      <div className="flex flex-1 flex-col overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
        <div className="space-y-3 border-b border-gray-200 p-4 dark:border-gray-700">
          {isCashier && (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-600 text-white text-base font-bold shadow-sm">
                  QB
                </div>
                <div>
                  <p className="text-base font-bold leading-tight text-gray-900 dark:text-white">Point of Sale</p>
                  <p className="text-[11px] leading-tight text-gray-400">QuickBill Cashier</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {[
                  { label: 'Products', path: '/products', icon: <Package className="h-4 w-4" /> },
                  { label: 'Barcodes', path: '/barcodes', icon: <Barcode className="h-4 w-4" /> },
                  { label: 'Inventory', path: '/inventory', icon: <Warehouse className="h-4 w-4" /> },
                  { label: 'Settings', path: '/settings', icon: <Settings className="h-4 w-4" /> },
                ].map((item) => (
                  <button
                    key={item.path}
                    onClick={() => navigate(item.path)}
                    className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-600 transition-colors hover:border-primary-300 hover:bg-primary-50 hover:text-primary-700 dark:border-gray-600 dark:text-gray-300 dark:hover:border-primary-600 dark:hover:bg-primary-900/20 dark:hover:text-primary-400"
                  >
                    {item.icon}
                    <span className="hidden sm:inline">{item.label}</span>
                  </button>
                ))}
                <button
                  onClick={logout}
                  className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-600 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-600 dark:border-gray-600 dark:text-gray-300 dark:hover:border-red-600 dark:hover:bg-red-900/20 dark:hover:text-red-400"
                >
                  <X className="h-4 w-4" />
                  <span className="hidden sm:inline">Logout</span>
                </button>
              </div>
            </div>
          )}

          <div className="relative">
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
              className="w-full rounded-lg border border-gray-200 bg-gray-50 py-2.5 pl-10 pr-4 text-sm focus:border-primary-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-gray-600 dark:bg-gray-700 dark:text-white dark:focus:bg-gray-700"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {/* Favorites grid */}
          <div className="mb-5">
            <div className="mb-2 flex items-center gap-1.5">
              <Star className="h-4 w-4 text-amber-500" />
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Favorites</h3>
              <span className="text-[11px] text-gray-400">Tap tile to add · search to assign</span>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
              {favorites.map((product, slot) => (
                <div
                  key={slot}
                  className="relative rounded-lg border border-gray-200 p-2 transition-colors dark:border-gray-600"
                >
                  {product ? (
                    <>
                      <button
                        onClick={() => {
                          if (product.sellingPrice2 != null && product.sellingPrice2 > 0) {
                            setPriceSelectProduct(product);
                          } else {
                            addToCart(product);
                          }
                        }}
                        disabled={product.stockQuantity <= 0}
                        className="flex w-full flex-col items-center text-center disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <p className="w-full truncate text-xs font-semibold text-gray-900 dark:text-white">
                          {product.name}
                        </p>
                        <p className="mt-1 flex items-center justify-center gap-1 text-xs font-bold text-primary-600 dark:text-primary-400">
                          {formatCurrency(product.discountRate > 0 ? Math.round(product.sellingPrice * (1 - product.discountRate / 100) * 100) / 100 : product.sellingPrice)}
                          {product.discountRate > 0 && (
                            <span className="rounded bg-red-100 px-1 py-0.5 text-[9px] font-bold text-red-600 dark:bg-red-900/30 dark:text-red-400">
                              -{product.discountRate}%
                            </span>
                          )}
                        </p>
                        <p
                          className={`mt-0.5 text-[10px] font-medium ${
                            product.stockQuantity <= product.minStockLevel ? 'text-red-500' : 'text-green-600'
                          }`}
                        >
                          Stock: {product.stockQuantity}
                        </p>
                      </button>
                      <div className="mt-1 flex justify-center gap-1">
                        <button
                          onClick={() => {
                            setEditingTile(slot);
                            setTileSearch((prev) => {
                              const next = [...prev];
                              next[slot] = '';
                              return next;
                            });
                          }}
                          title="Change product"
                          className="rounded p-0.5 text-gray-400 hover:text-primary-500"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          onClick={() => clearFavorite(slot)}
                          title="Remove"
                          className="rounded p-0.5 text-gray-400 hover:text-red-500"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </>
                  ) : (
                    <button
                      onClick={() => {
                        setEditingTile(slot);
                        setTileSearch((prev) => {
                          const next = [...prev];
                          next[slot] = '';
                          return next;
                        });
                      }}
                      className="flex h-full min-h-[3.5rem] w-full flex-col items-center justify-center rounded text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700"
                    >
                      <Plus className="h-4 w-4" />
                      <span className="text-[10px]">Assign</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {productsLoading ? (
            <div className="flex items-center justify-center py-16">
              <Spinner />
            </div>
          ) : products && products.length > 0 ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4">
              {products.map((product) => (
                <div
                  key={product.id}
                  className={`group relative rounded-xl border border-gray-200 bg-white p-3 text-center transition-all hover:border-primary-300 hover:shadow-md dark:border-gray-600 dark:bg-gray-800 dark:hover:border-primary-600 ${
                    product.stockQuantity <= 0 ? 'opacity-60' : ''
                  }`}
                >
                  <button
                    onClick={() => {
                      if (product.sellingPrice2 != null && product.sellingPrice2 > 0) {
                        setPriceSelectProduct(product);
                      } else {
                        addToCart(product);
                      }
                    }}
                    disabled={product.stockQuantity <= 0}
                    className="flex w-full flex-col items-center disabled:cursor-not-allowed"
                    title={`Add ${product.name} to cart`}
                  >
                    <span className="mb-2.5 flex h-16 w-16 items-center justify-center overflow-hidden rounded-xl bg-primary-50 dark:bg-primary-900/30">
                      {product.image ? (
                        <img src={product.image} alt={product.name} className="h-full w-full object-cover" />
                      ) : (
                        <ShoppingCart className="h-6 w-6 text-primary-500 dark:text-primary-400" />
                      )}
                    </span>
                    <span className="line-clamp-2 w-full min-h-[2rem] text-xs font-semibold leading-tight text-gray-900 dark:text-white">
                      {product.name}
                    </span>
                    <span className="mt-1.5 flex flex-col items-center gap-0.5 text-sm font-bold text-primary-600 dark:text-primary-400">
                      <span className="flex items-center justify-center gap-1">
                        {formatCurrency(product.discountRate > 0 ? Math.round(product.sellingPrice * (1 - product.discountRate / 100) * 100) / 100 : product.sellingPrice)}
                        {product.discountRate > 0 && (
                          <>
                            <span className="text-[10px] font-normal text-gray-400 line-through">
                              {formatCurrency(product.sellingPrice)}
                            </span>
                            <span className="rounded bg-red-100 px-1 py-0.5 text-[10px] font-bold text-red-600 dark:bg-red-900/30 dark:text-red-400">
                              -{product.discountRate}%
                            </span>
                          </>
                        )}
                      </span>
                      {product.sellingPrice2 != null && product.sellingPrice2 > 0 && (
                        <span className="flex items-center justify-center gap-1 text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                          {formatCurrency(product.discountRate2 && product.discountRate2 > 0 ? Math.round(product.sellingPrice2 * (1 - (product.discountRate2 || 0) / 100) * 100) / 100 : product.sellingPrice2)}
                          {product.discountRate2 != null && product.discountRate2 > 0 && (
                            <span className="rounded bg-red-100 px-1 py-0.5 text-[10px] font-bold text-red-600 dark:bg-red-900/30 dark:text-red-400">
                              -{product.discountRate2}%
                            </span>
                          )}
                        </span>
                      )}
                    </span>
                    <span
                      className={`mt-1.5 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        product.stockQuantity <= product.minStockLevel
                          ? 'bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400'
                          : 'bg-green-50 text-green-600 dark:bg-green-900/20 dark:text-green-400'
                      }`}
                    >
                      Stock: {product.stockQuantity}
                    </span>
                  </button>
                  <button
                    onClick={() => navigate(`/products/${product.id}`)}
                    title="View details"
                    className="absolute right-1.5 top-1.5 rounded-lg bg-white/80 p-1.5 text-gray-400 shadow-sm backdrop-blur transition-colors hover:bg-primary-50 hover:text-primary-600 dark:bg-gray-800/80 dark:hover:bg-gray-700 dark:hover:text-primary-400"
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-16 text-gray-400">
              <Package className="mb-3 h-10 w-10" />
              <p className="text-sm font-medium">No products found</p>
              {search && (
                <p className="mt-1 text-xs text-gray-400">No match for &quot;{search}&quot; — try a different name or SKU</p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Resizer */}
      <div
        onPointerDown={startResize}
        role="separator"
        aria-orientation="vertical"
        title="Drag to resize Current Order"
        className="hidden w-2 shrink-0 cursor-col-resize touch-none select-none items-center justify-center rounded-lg lg:flex"
      >
        <div className="h-14 w-1 rounded-full bg-gray-300 transition-colors hover:bg-primary-400 dark:bg-gray-600 dark:hover:bg-primary-500" />
      </div>

      {/* Cart */}
      <aside className="flex w-full flex-col overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800 lg:w-[var(--cart-w)] lg:shrink-0">
        <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3.5 dark:border-gray-700">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white">Current Order</h2>
          {cart.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-primary-100 px-2.5 py-0.5 text-sm font-semibold text-primary-700 dark:bg-primary-900/30 dark:text-primary-400">
              {cart.length} item{cart.length !== 1 ? 's' : ''}
            </span>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {cart.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 text-gray-400">
              <ShoppingCart className="mb-3 h-12 w-12" />
              <p className="text-base">Cart is empty</p>
              <p className="mt-1 text-sm text-gray-400">Scan a barcode or tap a product to begin</p>
            </div>
          ) : (
            <div className="space-y-3">
              {cart.map((item) => {
                const discountPerUnit = item.price - item.finalPrice;
                return (
                  <div
                    key={item.cartKey}
                    data-cart-item={item.cartKey}
                    className="rounded-xl border border-gray-200 p-4 transition-colors hover:border-primary-200 dark:border-gray-700 dark:hover:border-primary-700"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-base font-semibold text-gray-900 dark:text-white">
                          {item.name}
                        </p>
                        {discountPerUnit > 0 ? (
                          <p className="mt-0.5 text-sm text-red-500">
                            {formatCurrency(item.price)} · -{formatCurrency(discountPerUnit)}/unit
                          </p>
                        ) : (
                          <p className="mt-0.5 text-sm text-gray-400">{formatCurrency(item.price)} each</p>
                        )}
                      </div>
                      <button
                        onClick={() => removeFromCart(item.cartKey)}
                        title="Remove"
                        className="rounded-lg p-1.5 text-red-400 transition-colors hover:bg-red-50 dark:hover:bg-red-900/20"
                      >
                        <Trash2 className="h-5 w-5" />
                      </button>
                    </div>

                    <div className="mt-2 flex items-center gap-2">
                      <div className="flex items-center gap-1 rounded-lg border border-gray-200 px-1 py-0.5 dark:border-gray-600">
                        <button
                          onClick={() => updateQuantity(item.cartKey, item.quantity - 1)}
                          className="rounded p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-gray-700"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <QuantityInput
                          value={item.quantity}
                          max={item.maxStock}
                          onChange={(quantity) => updateQuantity(item.cartKey, quantity)}
                        />
                        <button
                          onClick={() => updateQuantity(item.cartKey, item.quantity + 1)}
                          className="rounded p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-gray-700"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={item.price}
                        value={item.finalPrice}
                        onChange={(e) => updateFinalPrice(item.cartKey, e.target.value)}
                        title="Final price per unit"
                        data-price-input={item.cartKey}
                        className="w-28 rounded-lg border border-gray-200 bg-gray-50 px-2 py-1.5 text-right text-base focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                      />
                      <span className="ml-auto text-right">
                        <span className="text-base font-bold text-gray-900 dark:text-white">
                          {formatCurrency(item.finalPrice * item.quantity)}
                        </span>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Totals */}
        <div className="border-t border-gray-200 p-4 dark:border-gray-700">
          <div className="space-y-2 text-base">
            <div className="flex justify-between text-gray-600 dark:text-gray-400">
              <span>Subtotal</span>
              <span className="font-medium">{formatCurrency(subtotal)}</span>
            </div>
            {totalDiscount > 0 && (
              <div className="flex justify-between text-red-500">
                <span>Discount</span>
                <span className="font-medium">-{formatCurrency(totalDiscount)}</span>
              </div>
            )}
            <div className="flex items-center justify-between border-t border-gray-200 pt-2 dark:border-gray-700">
              <span className="text-lg font-bold text-gray-900 dark:text-white">Total</span>
              <span className="text-2xl font-bold text-primary-600 dark:text-primary-400">{formatCurrency(total)}</span>
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <Button
              onClick={handleHoldBill}
              variant="outline"
              className="flex-1"
              disabled={cart.length === 0 || holdBillMutation.isPending}
              icon={<Pause className="h-4 w-4" />}
            >
              Hold
            </Button>
            <Button
              onClick={() => setShowHeldBills(true)}
              variant="outline"
              className="flex-1"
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
            Proceed to Payment · {formatCurrency(total)}
          </Button>
        </div>
      </aside>

      {/* Payment Modal */}
      {showPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="fixed inset-0 bg-black/50" onClick={() => setShowPayment(false)} />
          <div className="relative mx-4 w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-gray-800">
            <div className="mb-5 flex items-start justify-between">
              <div>
                <h2 className="text-xl font-bold text-gray-900 dark:text-white">Payment</h2>
                <p className="text-sm text-gray-500 dark:text-gray-400">Confirm the amount to complete the sale</p>
              </div>
              <button
                onClick={() => setShowPayment(false)}
                className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-4 rounded-xl bg-primary-50 p-4 dark:bg-primary-900/20">
              <p className="text-sm text-primary-700 dark:text-primary-400">Total Amount</p>
              <p className="mt-0.5 text-3xl font-bold text-primary-700 dark:text-primary-400">{formatCurrency(total)}</p>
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
                ref={amountInputRef}
                label={paymentMethod === 'CASH' ? 'Amount Received' : 'Amount Paid'}
                type="number"
                step="0.01"
                min="0"
                value={amountPaid || ''}
                onChange={(e) => setAmountPaid(parseFloat(e.target.value) || 0)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handlePayment();
                }}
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

            <div className="max-h-[60vh] overflow-y-auto p-4">
              {!receiptData ? (
                <div className="flex items-center justify-center py-8">
                  <Spinner />
                </div>
              ) : (
                <div className="flex justify-center rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-600">
                  <SaleReceipt data={receiptData} />
                </div>
              )}
            </div>

            <div className="flex gap-3 border-t border-gray-200 p-4 dark:border-gray-700">
              <Button
                onClick={handlePrintReceipt}
                className="flex-1"
                icon={<Printer className="h-4 w-4" />}
                disabled={!receiptData}
              >
                Print Receipt
              </Button>
              <Button
                onClick={closeReceipt}
                variant="outline"
                className="flex-1"
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Price Selection Modal */}
      {priceSelectProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="fixed inset-0 bg-black/50" onClick={() => setPriceSelectProduct(null)} />
          <div className="relative mx-4 w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl dark:bg-gray-800">
            <div className="mb-4 text-center">
              <h2 className="text-lg font-bold text-gray-900 dark:text-white">Choose Selling Price</h2>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{priceSelectProduct.name}</p>
            </div>
            <div className="space-y-3">
              <button
                onClick={() => {
                  addToCart(priceSelectProduct, priceSelectProduct.sellingPrice, false);
                  setPriceSelectProduct(null);
                }}
                className="w-full rounded-xl border-2 border-primary-300 bg-primary-50 p-4 text-lg font-bold text-primary-700 transition-colors hover:border-primary-500 hover:bg-primary-100 dark:border-primary-700 dark:bg-primary-900/20 dark:text-primary-400 dark:hover:border-primary-500 dark:hover:bg-primary-900/40"
              >
                <span className="flex items-center justify-center gap-2">
                  Rs. {(priceSelectProduct.discountRate > 0 ? Math.round(priceSelectProduct.sellingPrice * (1 - priceSelectProduct.discountRate / 100) * 100) / 100 : priceSelectProduct.sellingPrice).toFixed(2)}
                  {priceSelectProduct.discountRate > 0 && (
                    <>
                      <span className="text-xs font-normal text-gray-400 line-through">
                        Rs. {priceSelectProduct.sellingPrice.toFixed(2)}
                      </span>
                      <span className="rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-bold text-red-600 dark:bg-red-900/30 dark:text-red-400">
                        -{priceSelectProduct.discountRate}%
                      </span>
                    </>
                  )}
                </span>
              </button>
              <button
                onClick={() => {
                  addToCart(priceSelectProduct, priceSelectProduct.sellingPrice2!, true);
                  setPriceSelectProduct(null);
                }}
                className="w-full rounded-xl border-2 border-primary-300 bg-primary-50 p-4 text-lg font-bold text-primary-700 transition-colors hover:border-primary-500 hover:bg-primary-100 dark:border-primary-700 dark:bg-primary-900/20 dark:text-primary-400 dark:hover:border-primary-500 dark:hover:bg-primary-900/40"
              >
                <span className="flex items-center justify-center gap-2">
                  Rs. {((priceSelectProduct.discountRate2 ?? 0) > 0 ? Math.round(priceSelectProduct.sellingPrice2! * (1 - (priceSelectProduct.discountRate2 ?? 0) / 100) * 100) / 100 : priceSelectProduct.sellingPrice2!).toFixed(2)}
                  {(priceSelectProduct.discountRate2 ?? 0) > 0 && (
                    <>
                      <span className="text-xs font-normal text-gray-400 line-through">
                        Rs. {priceSelectProduct.sellingPrice2!.toFixed(2)}
                      </span>
                      <span className="rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-bold text-red-600 dark:bg-red-900/30 dark:text-red-400">
                        -{priceSelectProduct.discountRate2}%
                      </span>
                    </>
                  )}
                </span>
              </button>
            </div>
            <button
              onClick={() => setPriceSelectProduct(null)}
              className="mt-4 w-full rounded-xl border border-gray-200 p-2 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
            >
              Cancel
            </button>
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
                          Rs. {bill.totalAmount.toFixed(2)}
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

      {/* Favorite Product Picker Modal */}
      {editingTile !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setEditingTile(null)} />
          <div className="relative flex max-h-[80vh] w-full max-w-lg flex-col rounded-xl bg-white shadow-xl dark:bg-gray-800">
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-3 dark:border-gray-700">
              <h2 className="text-base font-semibold text-gray-900 dark:text-white">Select Product</h2>
              <button
                onClick={() => setEditingTile(null)}
                className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="border-b border-gray-200 px-5 py-3 dark:border-gray-700">
              <input
                autoFocus
                type="text"
                value={tileSearch[editingTile]}
                onChange={(e) => {
                  const val = e.target.value;
                  setTileSearch((prev) => {
                    const next = [...prev];
                    next[editingTile] = val;
                    return next;
                  });
                }}
                placeholder="Search by name or SKU..."
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-gray-600 dark:bg-gray-900 dark:text-white dark:placeholder:text-gray-500"
              />
            </div>
            <div className="flex-1 overflow-y-auto p-2">
              {pickerResults().map((p) => (
                <button
                  key={p.id}
                  onClick={() => assignFavorite(editingTile, p)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left hover:bg-primary-50 dark:hover:bg-primary-900/20"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-gray-900 dark:text-white">
                      {p.name}
                    </span>
                    <span className="block text-xs text-gray-400">
                      {p.sku || p.barcode || ''} · Stock: {p.stockQuantity}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm font-semibold text-primary-600 dark:text-primary-400">
                    {formatCurrency(p.sellingPrice)}
                  </span>
                </button>
              ))}
              {pickerResults().length === 0 && (
                <p className="py-8 text-center text-sm text-gray-400">No products found</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Directly editable cart quantity. The number is committed as it is typed
 *  (clamped to available stock), and Enter/blur finishes editing. */
function QuantityInput({
  value,
  max,
  onChange,
}: {
  value: number;
  max?: number;
  onChange: (quantity: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!editing) setDraft(String(value));
  }, [value, editing]);

  return (
    <input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      value={editing ? draft : String(value)}
      onFocus={(e) => {
        setEditing(true);
        setDraft(String(value));
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const raw = e.target.value.replace(/\D/g, '');
        setDraft(raw);
        const parsed = parseInt(raw, 10);
        if (!isNaN(parsed) && parsed > 0) {
          onChange(max && max > 0 ? Math.min(parsed, max) : parsed);
        }
      }}
      onBlur={() => {
        setEditing(false);
        setDraft(String(value));
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setEditing(false);
          setDraft(String(value));
          e.currentTarget.blur();
        }
      }}
      title="Click to edit quantity"
      aria-label="Quantity"
      className="w-10 rounded bg-transparent py-1 text-center text-base font-semibold text-gray-900 outline-none transition-colors hover:bg-gray-100 focus:bg-white focus:ring-2 focus:ring-primary-500 dark:text-white dark:hover:bg-gray-700 dark:focus:bg-gray-800"
    />
  );
}
