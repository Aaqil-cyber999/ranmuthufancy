import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Edit, Trash2, Eye, Barcode, Printer, Copy, ScanBarcode, Search } from 'lucide-react';
import JsBarcode from 'jsbarcode';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { formatCurrency } from '../lib/format';
import { queryKeys } from '../lib/queryKeys';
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
  const prefix = '480';
  const ts = Date.now().toString().slice(-9);
  const rand = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
  return prefix + ts + rand;
}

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
      {productName && <div className="mb-1 text-sm font-bold text-gray-900 dark:text-white">{productName}</div>}
      <svg ref={svgRef} />
      {price !== undefined && price > 0 && <div className="mt-1 text-lg font-bold text-primary-600">Rs. ${price.toFixed(2)}</div>}
      {sku && <div className="text-xs text-gray-400">{sku}</div>}
    </div>
  );
}

export default function ProductsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);
  const [showBarcodeModal, setShowBarcodeModal] = useState(false);
  const [barcodeProduct, setBarcodeProduct] = useState<Product | null>(null);
  const [barcodeQty, setBarcodeQty] = useState(1);
  const [labelSize, setLabelSize] = useState('medium');
  const barcodeScanRef = useRef<HTMLInputElement>(null);
  const [barcodeScan, setBarcodeScan] = useState('');

  const defaultForm: ProductFormData = {
    name: '', sku: '', barcode: '', description: '', categoryId: '',
    brandId: '', costPrice: 0, sellingPrice: 0,
    stockQuantity: 0, minStockLevel: 0, unit: 'piece', discountRate: 0,
  };
  const [formData, setFormData] = useState<ProductFormData>(defaultForm);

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

  const createMutation = useMutation({
    mutationFn: async (data: ProductFormData) => {
      const res = await api.post('/products', data);
      return res.data.data as Product;
    },
    onSuccess: (newProduct) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.products.all });
      toast.success('Product created successfully');
      setShowModal(false);
      resetForm();
      setBarcodeProduct(newProduct);
      setShowBarcodeModal(true);
    },
    onError: () => toast.error('Failed to create product'),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: ProductFormData }) => {
      const res = await api.put(`/products/${id}`, data);
      return res.data.data as Product;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.products.all });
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
      toast.success('Product deleted');
      setDeletingProduct(null);
    },
    onError: () => toast.error('Failed to delete product'),
  });

  const resetForm = () => {
    setFormData({ ...defaultForm, barcode: generateBarcodeValue() });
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
          sellingPrice: p.sellingPrice || 0, stockQuantity: p.stockQuantity || 0, minStockLevel: p.minStockLevel || 0,
          unit: p.unit || 'piece', discountRate: p.discountRate || 0,
        });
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

  const handlePrintLabel = (product: Product, qty?: number, size?: string) => {
    const printQty = qty || barcodeQty;
    const printSize = size || labelSize;
    const printWindow = window.open('', '_blank', 'width=800,height=600');
    if (!printWindow) return;

    const sizes: Record<string, { w: string; h: string; padding: string; nameFont: string; priceFont: string; barcodeH: number; barcodeWidth: number }> = {
      small:  { w: '38mm', h: '25mm', padding: '2mm', nameFont: '8px',  priceFont: '10px', barcodeH: 30, barcodeWidth: 1.2 },
      medium: { w: '55mm', h: '35mm', padding: '3mm', nameFont: '10px', priceFont: '13px', barcodeH: 40, barcodeWidth: 1.5 },
      large:  { w: '100mm', h: '50mm', padding: '4mm', nameFont: '13px', priceFont: '18px', barcodeH: 55, barcodeWidth: 2 },
    };
    const s = sizes[printSize] || sizes.medium;

    let labelsHtml = '';
      for (let i = 0; i < printQty; i++) {
      const canvas = document.createElement('canvas');
      try {
        JsBarcode(canvas, product.barcode || '000000000', { format: 'CODE128', width: s.barcodeWidth, height: s.barcodeH, fontSize: 11, displayValue: true, margin: 3 });
      } catch { continue; }
      const img = canvas.toDataURL('image/png');
      labelsHtml += `
        <div class="label">
          <div class="pname">${product.name}</div>
          <img src="${img}" />
          <div class="pprice">Rs. ${product.sellingPrice.toFixed(2)}</div>
          <div class="psku">${product.sku}</div>
        </div>`;
    }

    printWindow.document.write(`<!DOCTYPE html><html><head><title>Barcode Labels - ${product.name}</title>
      <style>
        *{margin:0;padding:0;box-sizing:border-box}
        body{font-family:Arial,sans-serif;padding:10mm}
        .label{display:inline-flex;flex-direction:column;align-items:center;justify-content:center;border:1px dashed #ccc;padding:${s.padding};margin:2mm;width:${s.w};height:${s.h};page-break-inside:avoid}
        .pname{font-size:${s.nameFont};font-weight:bold;text-align:center;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-bottom:1mm}
        .pprice{font-size:${s.priceFont};font-weight:bold;margin-top:1mm}
        .psku{font-size:8px;color:#888;margin-top:0.5mm}
        .toolbar{padding:10px;border-bottom:1px solid #eee;margin-bottom:10px}
        .toolbar button{padding:8px 16px;margin-right:8px;cursor:pointer;border:none;border-radius:4px;font-size:14px;color:white}
        .btn-print{background:#3b82f6}.btn-close{background:#6b7280}
        @media print{.toolbar{display:none!important}.label{border:none!important}@page{size:A4;margin:10mm}}
      </style></head><body>
      <div class="toolbar"><strong>${product.name}</strong> - ${printQty} label(s) (${printSize})
        <button class="btn-print" onclick="window.print()">Print</button>
        <button class="btn-close" onclick="window.close()">Close</button></div>
      <div>${labelsHtml}</div></body></html>`);
    printWindow.document.close();
  };

  const handleBulkPrint = () => {
    const selected = data?.data || [];
    if (selected.length === 0) { toast.error('No products'); return; }

    const printWindow = window.open('', '_blank', 'width=800,height=600');
    if (!printWindow) return;

    const sizes: Record<string, { w: string; h: string; padding: string; nameFont: string; priceFont: string; barcodeH: number; barcodeWidth: number }> = {
      small:  { w: '38mm', h: '25mm', padding: '2mm', nameFont: '8px',  priceFont: '10px', barcodeH: 30, barcodeWidth: 1.2 },
      medium: { w: '55mm', h: '35mm', padding: '3mm', nameFont: '10px', priceFont: '13px', barcodeH: 40, barcodeWidth: 1.5 },
      large:  { w: '100mm', h: '50mm', padding: '4mm', nameFont: '13px', priceFont: '18px', barcodeH: 55, barcodeWidth: 2 },
    };
    const s = sizes[labelSize] || sizes.medium;

    let labelsHtml = '';
      for (const product of selected) {
      const canvas = document.createElement('canvas');
      try {
        JsBarcode(canvas, product.barcode || '000000000', { format: 'CODE128', width: s.barcodeWidth, height: s.barcodeH, fontSize: 11, displayValue: true, margin: 3 });
      } catch { continue; }
      const img = canvas.toDataURL('image/png');
      labelsHtml += `
        <div class="label">
          <div class="pname">${product.name}</div>
          <img src="${img}" />
          <div class="pprice">Rs. ${product.sellingPrice.toFixed(2)}</div>
          <div class="psku">${product.sku}</div>
        </div>`;
    }

    printWindow.document.write(`<!DOCTYPE html><html><head><title>All Barcode Labels</title>
      <style>
        *{margin:0;padding:0;box-sizing:border-box}
        body{font-family:Arial,sans-serif;padding:10mm}
        .label{display:inline-flex;flex-direction:column;align-items:center;justify-content:center;border:1px dashed #ccc;padding:${s.padding};margin:2mm;width:${s.w};height:${s.h};page-break-inside:avoid}
        .pname{font-size:${s.nameFont};font-weight:bold;text-align:center;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-bottom:1mm}
        .pprice{font-size:${s.priceFont};font-weight:bold;margin-top:1mm}
        .psku{font-size:8px;color:#888;margin-top:0.5mm}
        .toolbar{padding:10px;border-bottom:1px solid #eee;margin-bottom:10px}
        .toolbar button{padding:8px 16px;margin-right:8px;cursor:pointer;border:none;border-radius:4px;font-size:14px;color:white}
        .btn-print{background:#3b82f6}.btn-close{background:#6b7280}
        @media print{.toolbar{display:none!important}.label{border:none!important}@page{size:A4;margin:10mm}}
      </style></head><body>
      <div class="toolbar"><strong>All Product Barcodes</strong> - ${selected.length} label(s) (${labelSize})
        <button class="btn-print" onclick="window.print()">Print</button>
        <button class="btn-close" onclick="window.close()">Close</button></div>
      <div>${labelsHtml}</div></body></html>`);
    printWindow.document.close();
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
    { key: 'costPrice', header: 'Cost', sortable: true, render: (item: Product) => formatCurrency(item.costPrice) },
    { key: 'sellingPrice', header: 'Price', sortable: true, render: (item: Product) => formatCurrency(item.sellingPrice) },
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
      <div className="flex items-center justify-between">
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
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                placeholder="Search by name, SKU, or barcode..."
                className="w-full rounded-lg border border-gray-300 bg-gray-50 py-2.5 pl-10 pr-4 text-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
              />
            </div>
            <div className="relative w-64">
              <ScanBarcode className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary-500" />
              <input
                ref={barcodeScanRef}
                type="text"
                value={barcodeScan}
                onChange={(e) => setBarcodeScan(e.target.value)}
                onKeyDown={handleBarcodeScan}
                placeholder="Scan barcode to edit..."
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
                sellingPrice: p.sellingPrice || 0, stockQuantity: p.stockQuantity || 0, minStockLevel: p.minStockLevel || 0,
                unit: p.unit || 'piece', discountRate: p.discountRate || 0,
              });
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
            <Input label="Product Name *" value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} required />
            <Input label="SKU" value={formData.sku} onChange={(e) => setFormData({ ...formData, sku: e.target.value })} placeholder="Auto-generated" />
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
                  <Button type="button" variant="ghost" size="sm" onClick={() => setFormData({ ...formData, barcode: '' })}>
                    Clear
                  </Button>
                </div>
              ) : (
                <div className="relative">
                  <ScanBarcode className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary-500" />
                  <input
                    ref={barcodeScanRef}
                    type="text"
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
                              sellingPrice: p.sellingPrice || 0, stockQuantity: 0,
                              minStockLevel: p.minStockLevel || 0, unit: p.unit || 'piece',
                              discountRate: p.discountRate || 0,
                            });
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
                <Button type="button" variant="ghost" size="sm" onClick={() => setFormData({ ...formData, barcode: generateBarcodeValue() })}>
                  <Copy className="mr-1 h-3 w-3" /> Auto-Generate
                </Button>
                {editingProduct && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => setFormData({ ...formData, barcode: editingProduct.barcode || '' })}>
                    Restore Original
                  </Button>
                )}
              </div>
            </div>
            <Select label="Category *" value={formData.categoryId} onChange={(e) => setFormData({ ...formData, categoryId: e.target.value })}
              options={(categories || []).map((c: { id: string; name: string }) => ({ value: c.id, label: c.name }))} placeholder="Select category" required />
          </div>
          <Textarea label="Description" value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} rows={2} />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input label="Cost Price *" type="number" step="0.01" min="0" value={formData.costPrice} onChange={(e) => setFormData({ ...formData, costPrice: parseFloat(e.target.value) || 0 })} required />
            <Input label="Selling Price *" type="number" step="0.01" min="0" value={formData.sellingPrice} onChange={(e) => setFormData({ ...formData, sellingPrice: parseFloat(e.target.value) || 0 })} required />
            <Input label="Discount (%)" type="number" step="0.01" min="0" max="100" value={formData.discountRate} onChange={(e) => setFormData({ ...formData, discountRate: parseFloat(e.target.value) || 0 })} />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input label="Stock Quantity *" type="number" min="0" value={formData.stockQuantity} onChange={(e) => setFormData({ ...formData, stockQuantity: parseInt(e.target.value) || 0 })} required />
            <Input label="Min Stock Level *" type="number" min="0" value={formData.minStockLevel} onChange={(e) => setFormData({ ...formData, minStockLevel: parseInt(e.target.value) || 0 })} required />
            <Input label="Unit" value={formData.unit} onChange={(e) => setFormData({ ...formData, unit: e.target.value })} placeholder="piece" />
          </div>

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
                    <option value="small">Small (38x25mm)</option>
                    <option value="medium">Medium (55x35mm)</option>
                    <option value="large">Large (100x50mm)</option>
                  </select>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  icon={<Printer className="h-4 w-4" />}
                  onClick={() => {
                    const product: Product = {
                      id: 'temp', name: formData.name, sku: formData.sku,
                      barcode: formData.barcode || '', description: formData.description || '',
                      categoryId: formData.categoryId, brandId: formData.brandId || '',
                      costPrice: formData.costPrice, sellingPrice: formData.sellingPrice,
                      stockQuantity: formData.stockQuantity, minStockLevel: formData.minStockLevel,
                      unit: formData.unit, isActive: true, isArchived: false,
                      discountRate: formData.discountRate || 0,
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
              {editingProduct ? 'Update Product' : 'Create Product'}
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
                  <option value="small">Small (38x25mm)</option>
                  <option value="medium">Medium (55x35mm)</option>
                  <option value="large">Large (100x50mm)</option>
                </select>
              </div>
            </div>

            <div className="flex gap-2">
              <Button onClick={() => handlePrintLabel(barcodeProduct, barcodeQty, labelSize)} className="flex-1" icon={<Printer className="h-4 w-4" />}>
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
