import { useState, useRef, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Edit, Trash2, Eye, Barcode, Printer, Copy, ScanBarcode, Search } from 'lucide-react';
import JsBarcode from 'jsbarcode';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { formatCurrency } from '../lib/format';
import { queryKeys } from '../lib/queryKeys';
import { useAuthStore } from '../stores/authStore';
import { LABEL_SIZES, parseBarcodeLabelSettings } from '../lib/barcodeLabels';
import { isEscPosConnected } from '../components/receipt/escpos';
import { printBarcodeLabels } from '../components/receipt/printBarcodeLabels';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { Textarea } from '../components/ui/Textarea';
import { DataTable } from '../components/ui/DataTable';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import type { Product, PaginatedResponse, ProductFormData } from '../types';

function generateBarcodeValue(): string {
  // Short numeric product ID (6 digits): CODE128 subset C encodes it in ~68
  // modules, which prints at 2-3 dots/module on a 30mm label instead of the
  // 1 dot forced by the old 15-digit value — much more scannable.
  return String(Math.floor(100000 + Math.random() * 900000));
}

// Maps the legacy product-modal size names to the shared LABEL_SIZES keys so
// the Barcode Generator and the Add Product form print identically.
const PRODUCT_LABEL_SIZE_KEYS: Record<string, string> = {
  'extra-small': 'thermal-30x20',
  'thermal-35x23': 'thermal-35x23',
  small: 'thermal-40x25',
  medium: 'thermal-50x30',
  large: 'brother-62x38',
};

function BarcodeSVG({ value, productName, price, sku }: { value: string; productName?: string; price?: number; sku?: string }) {
  const svgRef = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (svgRef.current && value) {
      try {
        JsBarcode(svgRef.current, value, {
          format: 'CODE128',
          width: 1.5,
          height: 45,
          fontSize: 12,
          displayValue: true,
          margin: 4,
        });
      } catch { /* ignore */ }
    }
  }, [value]);
  return (
    <div className="flex flex-col items-center rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-600 dark:bg-gray-800">
      {productName && <div className="mb-1 text-sm font-bold text-gray-900 dark:text-white">RANMUTHU FANCY</div>}
      <svg ref={svgRef} className="h-auto max-w-full" />
      {price !== undefined && price > 0 && <div className="mt-1 text-lg font-bold text-primary-600">Rs. {price.toFixed(2)}</div>}
      {productName && <div className="text-xs text-gray-400">{productName}</div>}
    </div>
  );
}

export default function ProductsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const isCashier = user?.role === 'CASHIER';
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const readonlyFields = isCashier && !!editingProduct;
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);
  const [showBarcodeModal, setShowBarcodeModal] = useState(false);
  const [barcodeProduct, setBarcodeProduct] = useState<Product | null>(null);
  const [barcodeQty, setBarcodeQty] = useState(1);
  const [labelSize, setLabelSize] = useState('thermal-35x23');
  const barcodeScanRef = useRef<HTMLInputElement>(null);
  const [barcodeScan, setBarcodeScan] = useState('');

  const defaultForm: ProductFormData = {
    name: '', sku: '', barcode: '', description: '', categoryId: '',
    brandId: '', costPrice: 0, profitMargin: 0, sellingPrice: 0,
    sellingPrice2: undefined, stockQuantity: 0, minStockLevel: 0, unit: 'piece', discountRate: 0, discountRate2: 0,
  };
  const calcMargin = (cost: number, sell: number) => (cost > 0 ? Math.round(((sell - cost) / cost) * 10000) / 100 : 0);
  const applyMargin = (cost: number, margin: number) => parseFloat((cost * (1 + margin / 100)).toFixed(2));
  const [formData, setFormData] = useState<ProductFormData>(defaultForm);
  const [discountRs, setDiscountRs] = useState('0');
  const [discountRs2, setDiscountRs2] = useState('0');

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.products.list({ page, search }),
    queryFn: async () => {
      const res = await api.get(`/products?page=${page}&limit=10&search=${search}`);
      return res.data as PaginatedResponse<Product>;
    },
  });

  const { data: categories } = useQuery({
    queryKey: queryKeys.categories.list,
    queryFn: async () => {
      const res = await api.get('/categories');
      return res.data.data;
    },
  });

  const { data: brands } = useQuery({
    queryKey: queryKeys.brands.list,
    queryFn: async () => {
      const res = await api.get('/brands');
      return res.data.data;
    },
  });

  // Open the edit modal automatically when the URL contains ?edit=PRODUCT_ID
  // (e.g. from the Brand detail modal or ProductDetailPage's Edit button).
  useEffect(() => {
    const editId = searchParams.get('edit');
    if (!editId) return;
    const next = new URLSearchParams(searchParams);
    next.delete('edit');
    setSearchParams(next, { replace: true });
    api.get(`/products/${editId}`).then((res) => {
      const p = res.data.data as Product;
      setEditingProduct(p);
      setFormData({
        name: p.name || '', sku: p.sku || '', barcode: p.barcode || '',
        description: p.description || '', categoryId: p.categoryId || '',
        brandId: p.brandId || '', costPrice: p.costPrice || 0,
        profitMargin: calcMargin(p.costPrice || 0, p.sellingPrice || 0),
        sellingPrice: p.sellingPrice || 0, sellingPrice2: p.sellingPrice2 ?? undefined,
        stockQuantity: p.stockQuantity || 0,
        minStockLevel: p.minStockLevel || 0, unit: p.unit || 'piece',
        discountRate: p.discountRate || 0, discountRate2: p.discountRate2 || 0,
      });
      setDiscountRs(p.sellingPrice > 0 ? String(Math.round(p.sellingPrice * ((p.discountRate || 0) / 100) * 100) / 100) : '0');
      setDiscountRs2(p.sellingPrice2 && p.sellingPrice2 > 0 ? String(Math.round(p.sellingPrice2 * ((p.discountRate2 || 0) / 100) * 100) / 100) : '0');
      setShowModal(true);
    }).catch(() => { toast.error('Product not found'); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { data: settings } = useQuery({
    queryKey: queryKeys.settings.all,
    queryFn: async () => {
      const res = await api.get('/settings');
      return res.data.data as Record<string, string>;
    },
  });
  const barcodeSettings = parseBarcodeLabelSettings(settings);

  const createMutation = useMutation({
    mutationFn: async (data: ProductFormData) => {
      const res = await api.post('/products', data);
      return res.data.data as Product;
    },
    onSuccess: (newProduct) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.products.all });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      toast.success('Product created successfully');
      setShowModal(false);
      resetForm();
      setBarcodeProduct(newProduct);
      setShowBarcodeModal(true);
    },
    onError: (err) => {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 409) {
        setFormData((f) => ({ ...f, barcode: generateBarcodeValue() }));
        toast.error('Barcode already exists — a new one was generated, please try again');
        return;
      }
      toast.error('Failed to create product');
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: ProductFormData }) => {
      const res = await api.put(`/products/${id}`, data);
      return res.data.data as Product;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.products.all });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      toast.success('Product updated successfully');
      setShowModal(false);
      resetForm();
    },
    onError: () => toast.error('Failed to update product'),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => { await api.delete(`/products/${id}`); },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.products.all });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      toast.success('Product deleted');
      setDeletingProduct(null);
    },
    onError: () => toast.error('Failed to delete product'),
  });

  const resetForm = () => {
    setFormData({ ...defaultForm, barcode: generateBarcodeValue() });
    setDiscountRs('0');
    setDiscountRs2('0');
    setEditingProduct(null);
  };

  const openAddModal = () => {
    resetForm();
    setFormData((f) => ({ ...f, barcode: generateBarcodeValue() }));
    setShowModal(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingProduct) {
      updateMutation.mutate({ id: editingProduct.id, data: formData });
    } else {
      createMutation.mutate(formData);
    }
  };

  const handleBarcodeScan = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const code = barcodeScan.trim();
    if (!code) return;
    try {
      const res = await api.get(`/products?barcode=${code}&isActive=true&limit=1`);
      const products = res.data.data || [];
      if (products.length > 0) {
        const p = products[0] as Product;
        setEditingProduct(p);
        setFormData({
          name: p.name || '', sku: p.sku || '', barcode: p.barcode || '', description: p.description || '',
          categoryId: p.categoryId || '', brandId: p.brandId || '', costPrice: p.costPrice || 0,
          profitMargin: calcMargin(p.costPrice || 0, p.sellingPrice || 0),
          sellingPrice: p.sellingPrice || 0, sellingPrice2: p.sellingPrice2 ?? undefined,
          stockQuantity: p.stockQuantity || 0, minStockLevel: p.minStockLevel || 0,
          unit: p.unit || 'piece', discountRate: p.discountRate || 0, discountRate2: p.discountRate2 || 0,
        });
        setDiscountRs(p.sellingPrice > 0 ? String(Math.round(p.sellingPrice * ((p.discountRate || 0) / 100) * 100) / 100) : '0');
        setDiscountRs2(p.sellingPrice2 && p.sellingPrice2 > 0 ? String(Math.round(p.sellingPrice2 * ((p.discountRate2 || 0) / 100) * 100) / 100) : '0');
        setShowModal(true);
        toast.success(`Found: ${p.name}`);
      } else {
        toast.error(`No product found for barcode: ${code}`);
      }
    } catch {
      toast.error('Failed to scan barcode');
    }
    setBarcodeScan('');
  };

  const handlePrintLabel = async (product: Product, qty?: number, size?: string) => {
    const printQty = qty || barcodeQty;
    const sizeKey = PRODUCT_LABEL_SIZE_KEYS[size || labelSize] || 'thermal-50x30';
    const labelSizeDef = LABEL_SIZES[sizeKey];

    const printItems = [
      {
        productName: product.name || '',
        sku: product.sku || '',
        barcode: product.barcode || '000000000',
        price: product.sellingPrice > 0 ? `Rs. ${product.sellingPrice.toFixed(2)}` : undefined,
        quantity: printQty,
      },
    ];

    console.log(`[BARCODE] ProductsPage print label: mode=${barcodeSettings.printerMode} connected=${isEscPosConnected('barcode')} barcode=${printItems[0].barcode}`);

    const method = await printBarcodeLabels(barcodeSettings.printerMode, printItems, labelSizeDef);
    if (method === 'none') {
      toast.error('Could not open print dialog');
    } else {
      toast.success(`${printQty} label${printQty !== 1 ? 's' : ''} sent to ${method === 'browser' ? 'print queue' : 'printer'}`);
    }
  };

  const handleBulkPrint = async () => {
    const selected = data?.data || [];
    if (selected.length === 0) { toast.error('No products'); return; }

    const sizeKey = PRODUCT_LABEL_SIZE_KEYS[labelSize] || 'thermal-50x30';
    const labelSizeDef = LABEL_SIZES[sizeKey];

    const printItems = selected.map((product: Product) => ({
      productName: product.name || '',
      sku: product.sku || '',
      barcode: product.barcode || '000000000',
      price: product.sellingPrice > 0 ? `Rs. ${product.sellingPrice.toFixed(2)}` : undefined,
      quantity: 1,
    }));

    console.log(`[BARCODE] ProductsPage bulk print: mode=${barcodeSettings.printerMode} connected=${isEscPosConnected('barcode')} labels=${printItems.length}`);

    const method = await printBarcodeLabels(barcodeSettings.printerMode, printItems, labelSizeDef);
    if (method === 'none') {
      toast.error('Could not open print dialog');
    } else {
      toast.success(`${selected.length} label${selected.length !== 1 ? 's' : ''} sent to ${method === 'browser' ? 'print queue' : 'printer'}`);
    }
  };



  const columns = [
    {
      key: 'name', header: 'Product', sortable: true,
      render: (item: Product) => (
        <div>
          <p className="font-medium text-gray-900 dark:text-white">{item.name}</p>
          <p className="text-xs text-gray-500 dark:text-gray-400">{item.sku}</p>
        </div>
      ),
    },
    { key: 'category', header: 'Category', render: (item: Product) => item.category?.name || '-' },
    { key: 'brand', header: 'Brand', render: (item: Product) => item.brand?.name || 'No Brand' },
    ...(isCashier
      ? []
      : [{ key: 'costPrice', header: 'Cost', sortable: true, render: (item: Product) => formatCurrency(item.costPrice) }]
    ),
    { key: 'sellingPrice', header: 'Price', sortable: true, render: (item: Product) => (
      <div className="flex flex-col">
        <span className="flex items-center gap-1">
          {formatCurrency(item.discountRate > 0 ? Math.round(item.sellingPrice * (1 - item.discountRate / 100) * 100) / 100 : item.sellingPrice)}
          {item.discountRate > 0 && (
            <>
              <span className="text-[10px] font-normal text-gray-400 line-through">{formatCurrency(item.sellingPrice)}</span>
              <span className="rounded bg-red-100 px-1 py-0.5 text-[10px] font-bold text-red-600 dark:bg-red-900/30 dark:text-red-400">-{item.discountRate}%</span>
            </>
          )}
        </span>
        {item.sellingPrice2 != null && item.sellingPrice2 > 0 && (
          <span className="flex items-center gap-1 text-xs font-medium text-gray-500 dark:text-gray-400">
            {formatCurrency((item.discountRate2 ?? 0) > 0 ? Math.round(item.sellingPrice2 * (1 - (item.discountRate2 ?? 0) / 100) * 100) / 100 : item.sellingPrice2)}
            {(item.discountRate2 ?? 0) > 0 && (
              <span className="rounded bg-red-100 px-1 py-0.5 text-[10px] font-bold text-red-600 dark:bg-red-900/30 dark:text-red-400">-{item.discountRate2}%</span>
            )}
          </span>
        )}
      </div>
    )},
    {
      key: 'stock', header: 'Stock',
      render: (item: Product) => (
        <span className={item.stockQuantity <= item.minStockLevel ? 'text-red-600 font-medium' : ''}>
          {item.stockQuantity} {item.unit}
        </span>
      ),
    },
    {
      key: 'barcode', header: 'Barcode',
      render: (item: Product) => (
        <span className="font-mono text-xs text-gray-500 dark:text-gray-400">{item.barcode}</span>
      ),
    },
    {
      key: 'status', header: 'Status',
      render: (item: Product) => <StatusBadge status={item.isActive ? 'active' : 'inactive'} />,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between px-4">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Products</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">Manage your product catalog & barcodes</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={handleBulkPrint} icon={<Printer className="h-4 w-4" />}>
            Print All Barcodes
          </Button>
          <Button onClick={openAddModal} icon={<Plus className="h-4 w-4" />}>
            Add Product
          </Button>
        </div>
      </div>

      <Card padding={false}>
        <div className="border-b border-gray-200 p-4 dark:border-gray-700">
          <div className="flex gap-3">
            <div className="relative flex-1">
              <ScanBarcode className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary-500" />
              <input
                ref={barcodeScanRef}
                type="text"
                value={barcodeScan}
                onChange={(e) => setBarcodeScan(e.target.value)}
                onKeyDown={handleBarcodeScan}
                placeholder="Scan barcode to edit..."
                className="w-full rounded-lg border-2 border-primary-300 bg-primary-50 py-2.5 pl-10 pr-4 text-sm font-medium placeholder:text-primary-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-primary-700 dark:bg-primary-900/20 dark:text-white dark:placeholder:text-primary-500"
              />
            </div>
            <div className="relative w-64">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                placeholder="Search by name or SKU..."
                className="w-full rounded-lg border border-gray-300 bg-gray-50 py-2.5 pl-10 pr-4 text-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
              />
            </div>
          </div>
        </div>
        <DataTable
          columns={columns}
          data={(data?.data || []) as Product[]}
          loading={isLoading}
          onRowClick={(item) => navigate(`/products/${item.id}`)}
          keyExtractor={(item) => String(item.id)}
          emptyMessage="No products found"
          actions={[
            { label: 'View', icon: <Eye className="h-4 w-4" />, onClick: (item) => navigate(`/products/${String(item.id)}`) },
            { label: 'Barcode', icon: <Barcode className="h-4 w-4" />, onClick: (item) => { setBarcodeProduct(item as unknown as Product); setBarcodeQty(1); setShowBarcodeModal(true); } },
            { label: 'Edit', icon: <Edit className="h-4 w-4" />, onClick: (item) => {
              const p = item as unknown as Product;
              setEditingProduct(p);
              setFormData({
                name: p.name || '', sku: p.sku || '', barcode: p.barcode || '', description: p.description || '',
                categoryId: p.categoryId || '', brandId: p.brandId || '', costPrice: p.costPrice || 0,
                profitMargin: calcMargin(p.costPrice || 0, p.sellingPrice || 0),
                sellingPrice: p.sellingPrice || 0, sellingPrice2: p.sellingPrice2 ?? undefined,
                stockQuantity: p.stockQuantity || 0, minStockLevel: p.minStockLevel || 0,
                unit: p.unit || 'piece', discountRate: p.discountRate || 0, discountRate2: p.discountRate2 || 0,
              });
              setDiscountRs(p.sellingPrice > 0 ? String(Math.round(p.sellingPrice * ((p.discountRate || 0) / 100) * 100) / 100) : '0');
              setDiscountRs2(p.sellingPrice2 && p.sellingPrice2 > 0 ? String(Math.round(p.sellingPrice2 * ((p.discountRate2 || 0) / 100) * 100) / 100) : '0');
              setShowModal(true);
            }},
            { label: 'Delete', icon: <Trash2 className="h-4 w-4" />, variant: 'danger', onClick: (item) => setDeletingProduct(item as unknown as Product) },
          ]}
          pagination={data?.pagination ? { currentPage: data.pagination.page, totalPages: data.pagination.totalPages, totalItems: data.pagination.total, itemsPerPage: data.pagination.limit, onPageChange: setPage } : undefined}
        />
      </Card>

      {/* Create/Edit Modal */}
      <Modal isOpen={showModal} onClose={() => { setShowModal(false); resetForm(); }} title={editingProduct ? 'Edit Product' : 'Add Product'} size="lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label="Product Name *" value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} required disabled={readonlyFields} />
            <Input label="SKU" value={formData.sku} onChange={(e) => setFormData({ ...formData, sku: e.target.value })} placeholder="Auto-generated" disabled={readonlyFields} />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">
                Barcode
              </label>
              {formData.barcode ? (
                <div className="flex items-center gap-2">
                  <div className="flex-1 rounded-lg border border-gray-300 bg-gray-50 px-3 py-2.5 text-sm font-mono dark:border-gray-600 dark:bg-gray-700 dark:text-white">
                    {formData.barcode}
                  </div>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setFormData({ ...formData, barcode: '' })} disabled={readonlyFields}>
                    Clear
                  </Button>
                </div>
              ) : (
                <div className="relative">
                  <ScanBarcode className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary-500" />
                  <input
                    ref={barcodeScanRef}
                    type="text"
                    disabled={readonlyFields}
                    onKeyDown={async (e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const val = (e.target as HTMLInputElement).value.trim();
                        if (!val) return;
                        try {
                          const res = await api.get(`/products?barcode=${val}&limit=1`);
                          const found = res.data.data as Product[];
                          if (found.length > 0) {
                            const p = found[0];
                            setFormData({
                              name: p.name || '', sku: p.sku || '', barcode: p.barcode || val,
                              description: p.description || '', categoryId: p.categoryId || '',
                              brandId: p.brandId || '', costPrice: p.costPrice || 0,
                              profitMargin: calcMargin(p.costPrice || 0, p.sellingPrice || 0),
                              sellingPrice: p.sellingPrice || 0, sellingPrice2: p.sellingPrice2 ?? undefined,
                              stockQuantity: 0,
                              minStockLevel: p.minStockLevel || 0, unit: p.unit || 'piece',
                              discountRate: p.discountRate || 0, discountRate2: p.discountRate2 || 0,
                            });
                            setDiscountRs(p.sellingPrice > 0 ? String(Math.round(p.sellingPrice * ((p.discountRate || 0) / 100) * 100) / 100) : '0');
                            setDiscountRs2(p.sellingPrice2 && p.sellingPrice2 > 0 ? String(Math.round(p.sellingPrice2 * ((p.discountRate2 || 0) / 100) * 100) / 100) : '0');
                            toast.success(`Product found: ${p.name} - form pre-filled`);
                          } else {
                            setFormData({ ...formData, barcode: val });
                            toast('New barcode - fill in product details');
                          }
                        } catch {
                          setFormData({ ...formData, barcode: val });
                        }
                        (e.target as HTMLInputElement).value = '';
                      }
                    }}
                    placeholder="Scan company barcode to pre-fill, press Enter..."
                    className="w-full rounded-lg border-2 border-primary-300 bg-primary-50 py-2.5 pl-10 pr-4 text-sm font-medium placeholder:text-primary-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-primary-700 dark:bg-primary-900/20 dark:text-white"
                  />
                </div>
              )}
              <div className="mt-1.5 flex gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => setFormData({ ...formData, barcode: generateBarcodeValue() })} disabled={readonlyFields}>
                  <Copy className="mr-1 h-3 w-3" /> Auto-Generate
                </Button>
                {editingProduct && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => setFormData({ ...formData, barcode: editingProduct.barcode || '' })} disabled={readonlyFields}>
                    Restore Original
                  </Button>
                )}
              </div>
            </div>
            <Select label="Category *" value={formData.categoryId} onChange={(e) => setFormData({ ...formData, categoryId: e.target.value })}
              options={(categories || []).map((c: { id: string; name: string }) => ({ value: c.id, label: c.name }))} placeholder="Select category" required disabled={readonlyFields} />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select label="Brand" value={formData.brandId || ''} onChange={(e) => setFormData({ ...formData, brandId: e.target.value })}
              options={[{ value: '', label: 'No Brand' }, ...(brands || []).map((b: { id: string; name: string }) => ({ value: b.id, label: b.name }))]} disabled={readonlyFields} />
          </div>
          <Textarea label="Description" value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} rows={2} disabled={readonlyFields} />
          {isCashier && editingProduct ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input label="Stock Quantity *" type="number" min="0" value={formData.stockQuantity} onChange={(e) => {
                const qty = parseInt(e.target.value) || 0;
                setFormData({ ...formData, stockQuantity: qty });
                setBarcodeQty(qty || 1);
              }} required />
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Input label="Cost Price *" type="number" step="0.01" min="0" value={formData.costPrice} onChange={(e) => setFormData({ ...formData, costPrice: parseFloat(e.target.value) || 0 })} required />
              <Input label="Profit Margin (%)" type="number" step="0.01" min="0" value={formData.profitMargin ?? 0} onChange={(e) => {
                const margin = parseFloat(e.target.value) || 0;
                const price = applyMargin(formData.costPrice, margin);
                setFormData({ ...formData, profitMargin: margin, sellingPrice: price });
                setDiscountRs(price > 0 ? String(Math.round(price * ((formData.discountRate ?? 0) / 100) * 100) / 100) : '0');
              }} />
              <Input label="Selling Price *" type="number" step="0.01" min="0" value={formData.sellingPrice} onChange={(e) => {
                const price = parseFloat(e.target.value) || 0;
                setFormData({ ...formData, sellingPrice: price, profitMargin: calcMargin(formData.costPrice, price) });
                setDiscountRs(price > 0 ? String(Math.round(price * ((formData.discountRate ?? 0) / 100) * 100) / 100) : '0');
              }} required />
              <Input label="Selling Price 2" type="number" step="0.01" min="0" value={formData.sellingPrice2 ?? ''} onChange={(e) => {
                const val = e.target.value;
                const price2 = val === '' ? undefined : parseFloat(val) || undefined;
                setFormData({ ...formData, sellingPrice2: price2 });
                setDiscountRs2(price2 && price2 > 0 ? String(Math.round(price2 * ((formData.discountRate2 ?? 0) / 100) * 100) / 100) : '0');
              }} placeholder="Optional" />
              <Input label="Discount (%)" type="number" step="0.0001" min="0" max="100" value={formData.discountRate} onChange={(e) => {
                const rate = parseFloat(e.target.value) || 0;
                setFormData({ ...formData, discountRate: rate });
                setDiscountRs(formData.sellingPrice > 0 ? String(Math.round(formData.sellingPrice * (rate / 100) * 100) / 100) : '0');
              }} />
              <Input label="Discount (Rs)" type="number" step="0.01" min="0" value={discountRs} onChange={(e) => {
                const raw = e.target.value;
                setDiscountRs(raw);
                const rs = parseFloat(raw);
                if (!isNaN(rs)) {
                  const rate = formData.sellingPrice > 0 ? Math.min((rs / formData.sellingPrice) * 100, 100) : 0;
                  setFormData({ ...formData, discountRate: Math.round(rate * 10000) / 10000 });
                }
              }} />
              <Input label="Discount 2 (%)" type="number" step="0.0001" min="0" max="100" value={formData.discountRate2} onChange={(e) => {
                const rate = parseFloat(e.target.value) || 0;
                setFormData({ ...formData, discountRate2: rate });
                const price2 = formData.sellingPrice2 ?? 0;
                setDiscountRs2(price2 > 0 ? String(Math.round(price2 * (rate / 100) * 100) / 100) : '0');
              }} />
              <Input label="Discount 2 (Rs)" type="number" step="0.01" min="0" value={discountRs2} onChange={(e) => {
                const raw = e.target.value;
                setDiscountRs2(raw);
                const rs = parseFloat(raw);
                if (!isNaN(rs)) {
                  const price2 = formData.sellingPrice2 ?? 0;
                  const rate = price2 > 0 ? Math.min((rs / price2) * 100, 100) : 0;
                  setFormData({ ...formData, discountRate2: Math.round(rate * 10000) / 10000 });
                }
              }} />
              <Input label="Stock Quantity *" type="number" min="0" value={formData.stockQuantity} onChange={(e) => {
                const qty = parseInt(e.target.value) || 0;
                setFormData({ ...formData, stockQuantity: qty });
                setBarcodeQty(qty || 1);
              }} required />
              <Input label="Min Stock Level *" type="number" min="0" value={formData.minStockLevel} onChange={(e) => setFormData({ ...formData, minStockLevel: parseInt(e.target.value) || 0 })} required />
              <Input label="Unit" value={formData.unit} onChange={(e) => setFormData({ ...formData, unit: e.target.value })} placeholder="piece" />
            </div>
          )}

          {/* Live Barcode Preview + Print */}
          {formData.barcode && formData.name && (
            <div className="border-t border-gray-200 pt-4 dark:border-gray-700">
              <p className="mb-2 text-sm font-medium text-gray-700 dark:text-gray-300">Barcode Preview</p>
              <BarcodeSVG value={formData.barcode} productName={formData.name} price={formData.sellingPrice} sku={formData.sku} />
              <div className="mt-3 flex items-end gap-3">
                <Input
                  label="Labels to Print"
                  type="number"
                  min="1"
                  max="200"
                  value={barcodeQty}
                  onChange={(e) => setBarcodeQty(parseInt(e.target.value) || 1)}
                />
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">Label Size</label>
                  <select
                    value={labelSize}
                    onChange={(e) => setLabelSize(e.target.value)}
                    className="rounded-lg border border-gray-300 bg-gray-50 px-3 py-2.5 text-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                  >
                  <option value="thermal-35x23">Thermal (35x23mm)</option>
                  </select>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="whitespace-nowrap"
                  icon={<Printer className="h-4 w-4" />}
                  onClick={() => {
                    const product: Product = {
                      id: 'temp', name: formData.name, sku: formData.sku,
                      barcode: formData.barcode || '', description: formData.description || '',
                      categoryId: formData.categoryId, brandId: formData.brandId || '',
                      costPrice: formData.costPrice, sellingPrice: formData.sellingPrice,
                      sellingPrice2: formData.sellingPrice2 ?? null,
                      stockQuantity: formData.stockQuantity, minStockLevel: formData.minStockLevel,
                      unit: formData.unit, isActive: true, isArchived: false,
                      discountRate: formData.discountRate || 0,
                      discountRate2: formData.discountRate2 || 0,
                      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
                    };
                    setBarcodeProduct(product);
                    handlePrintLabel(product, barcodeQty, labelSize);
                  }}
                >
                  Print {barcodeQty} Label{barcodeQty !== 1 ? 's' : ''}
                </Button>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-4">
            <Button type="button" variant="outline" onClick={() => { setShowModal(false); resetForm(); }}>Cancel</Button>
            <Button type="submit" loading={createMutation.isPending || updateMutation.isPending}>
              {editingProduct ? (readonlyFields ? 'Update Stock' : 'Update Product') : 'Create Product'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Barcode Print Modal */}
      <Modal isOpen={showBarcodeModal} onClose={() => { setShowBarcodeModal(false); setBarcodeProduct(null); }} title="Print Barcode Label" size="md">
        {barcodeProduct && (
          <div className="space-y-4">
            <BarcodeSVG value={barcodeProduct.barcode || '000000000'} productName={barcodeProduct.name} price={barcodeProduct.sellingPrice} sku={barcodeProduct.sku} />

            <div className="grid grid-cols-2 gap-3">
              <Input label="Number of Labels" type="number" min="1" max="200" value={barcodeQty} onChange={(e) => setBarcodeQty(parseInt(e.target.value) || 1)} />
              <div>
                <label className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">Label Size</label>
                <select
                  value={labelSize}
                  onChange={(e) => setLabelSize(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 bg-gray-50 px-3 py-2.5 text-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                >
                  <option value="thermal-35x23">Thermal (35x23mm)</option>
                </select>
              </div>
            </div>

            <div className="flex gap-2">
              <Button onClick={() => handlePrintLabel(barcodeProduct, barcodeQty, labelSize)} className="flex-1 whitespace-nowrap" icon={<Printer className="h-4 w-4" />}>
                Print {barcodeQty} Label{barcodeQty > 1 ? 's' : ''}
              </Button>
              <Button variant="outline" onClick={() => { navigator.clipboard.writeText(barcodeProduct.barcode || ''); toast.success('Barcode copied!'); }} icon={<Copy className="h-4 w-4" />}>
                Copy
              </Button>
            </div>

            <div className="rounded-lg bg-gray-50 p-3 dark:bg-gray-700/50">
              <p className="text-xs text-gray-500 dark:text-gray-400">
                <strong>Barcode:</strong> {barcodeProduct.barcode} &nbsp;|&nbsp;
                <strong>SKU:</strong> {barcodeProduct.sku}
              </p>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog isOpen={!!deletingProduct} onClose={() => setDeletingProduct(null)} onConfirm={() => deletingProduct && deleteMutation.mutate(deletingProduct.id)}
        title="Delete Product" message={`Delete "${deletingProduct?.name}"? This cannot be undone.`} loading={deleteMutation.isPending} confirmLabel="Delete" />
    </div>
  );
}
