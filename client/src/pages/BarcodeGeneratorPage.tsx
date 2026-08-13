import { useState, useRef, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import JsBarcode from 'jsbarcode';
import {
  Barcode,
  Plus,
  Trash2,
  Printer,
  Download,
  Copy,
  Package,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { queryKeys } from '../lib/queryKeys';
import { LABEL_SIZES, parseBarcodeLabelSettings, printBarcodeLabelsBrowser } from '../lib/barcodeLabels';
import { isEscPosConnected, printBarcodeLabelsEscPos } from '../components/receipt/escpos';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { Modal } from '../components/ui/Modal';

interface BarcodeItem {
  id: string;
  productName: string;
  sku: string;
  barcode: string;
  price: string;
  quantity: number;
}

function generateBarcodeValue(): string {
  const prefix = '480';
  const timestamp = Date.now().toString().slice(-9);
  const random = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
  return prefix + timestamp + random;
}

export default function BarcodeGeneratorPage() {
  const [items, setItems] = useState<BarcodeItem[]>([]);
  const [labelSize, setLabelSize] = useState('thermal-50x30');
  const [showPreview, setShowPreview] = useState(false);

  const { data: settings } = useQuery({
    queryKey: queryKeys.settings.all,
    queryFn: async () => {
      const res = await api.get('/settings');
      return res.data.data as Record<string, string>;
    },
  });
  const barcodeSettings = parseBarcodeLabelSettings(settings);

  useEffect(() => {
    setLabelSize(barcodeSettings.labelSize);
  }, [barcodeSettings.labelSize]);

  const [form, setForm] = useState({
    productName: '',
    sku: '',
    barcode: '',
    price: '',
    quantity: '1',
  });

  const [editingId, setEditingId] = useState<string | null>(null);

  useEffect(() => {
    if (!form.barcode) {
      setForm((f) => ({ ...f, barcode: generateBarcodeValue() }));
    }
  }, []);

  const handleAddItem = () => {
    if (!form.productName.trim()) return;

    if (editingId) {
      setItems((prev) =>
        prev.map((item) =>
          item.id === editingId
            ? { ...item, ...form, quantity: parseInt(form.quantity) || 1 }
            : item
        )
      );
      setEditingId(null);
    } else {
      const newItem: BarcodeItem = {
        id: Date.now().toString(),
        productName: form.productName.trim(),
        sku: form.sku.trim() || `SKU-${Date.now().toString(36).toUpperCase()}`,
        barcode: form.barcode || generateBarcodeValue(),
        price: form.price,
        quantity: parseInt(form.quantity) || 1,
      };
      setItems((prev) => [...prev, newItem]);
    }

    setForm({
      productName: '',
      sku: '',
      barcode: generateBarcodeValue(),
      price: '',
      quantity: '1',
    });
  };

  const handleEdit = (item: BarcodeItem) => {
    setForm({
      productName: item.productName,
      sku: item.sku,
      barcode: item.barcode,
      price: item.price,
      quantity: item.quantity.toString(),
    });
    setEditingId(item.id);
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
    if (editingId === id) {
      setEditingId(null);
      setForm({ productName: '', sku: '', barcode: generateBarcodeValue(), price: '', quantity: '1' });
    }
  };

  const handleDuplicateBarcode = (item: BarcodeItem) => {
    setForm({
      productName: item.productName,
      sku: item.sku,
      barcode: generateBarcodeValue(),
      price: item.price,
      quantity: item.quantity.toString(),
    });
    setEditingId(null);
  };

  const totalLabels = items.reduce((sum, item) => sum + item.quantity, 0);

  const handlePrint = async () => {
    if (items.length === 0) return;
    const size = LABEL_SIZES[labelSize];
    const printItems = items.map((item) => ({
      productName: item.productName,
      sku: item.sku,
      barcode: item.barcode,
      price: item.price ? `Rs. ${parseFloat(item.price).toFixed(2)}` : undefined,
      quantity: item.quantity,
    }));

    // Native ESC/POS path: the printer renders CODE128 bars itself (no image
    // generation). Falls back to the browser (PNG image labels) if the USB
    // printer is not connected.
    if (barcodeSettings.printerMode === 'escpos' && isEscPosConnected('barcode')) {
      const ok = await printBarcodeLabelsEscPos(
        printItems.map((item) => ({ ...item, widthMm: size.width, heightMm: size.height }))
      );
      if (ok) {
        toast.success(`${totalLabels} label${totalLabels !== 1 ? 's' : ''} sent to printer`);
        return;
      }
      toast.error('Printer unavailable, using browser print');
    }

    // Browser path: print the vector SVG labels through a hidden iframe (the
    // same reliable path used for receipts), which opens Chrome's print dialog.
    printBarcodeLabelsBrowser(printItems, size);
  };

  const handlePrintAll = () => {
    handlePrint();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Barcode Generator</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Generate and print barcode labels for products
          </p>
        </div>
        <div className="flex gap-2">
          {items.length > 0 && (
            <>
              <Button onClick={handlePrintAll} icon={<Printer className="h-4 w-4" />}>
                Print All ({totalLabels} labels)
              </Button>
              <Button
                variant="danger"
                onClick={() => { setItems([]); setEditingId(null); }}
                icon={<Trash2 className="h-4 w-4" />}
              >
                Clear All
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Form */}
        <div className="lg:col-span-1">
          <Card title={editingId ? 'Edit Barcode' : 'Add New Barcode'}>
            <div className="space-y-4">
              <Input
                label="Product Name *"
                value={form.productName}
                onChange={(e) => setForm({ ...form, productName: e.target.value })}
                placeholder="e.g. Wool Band 50mm"
                icon={<Package className="h-4 w-4" />}
              />
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="SKU"
                  value={form.sku}
                  onChange={(e) => setForm({ ...form, sku: e.target.value })}
                  placeholder="Auto-generated"
                />
                <Input
                  label="Barcode"
                  value={form.barcode}
                  onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                  placeholder="Auto-generated"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Price (Rs.)"
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                  placeholder="0.00"
                />
                <Input
                  label="Quantity"
                  type="number"
                  min="1"
                  max="999"
                  value={form.quantity}
                  onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                />
              </div>

              <Button
                onClick={handleAddItem}
                className="w-full"
                icon={editingId ? <Barcode className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                disabled={!form.productName.trim()}
              >
                {editingId ? 'Update Barcode' : 'Add to Print Queue'}
              </Button>
              {editingId && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setEditingId(null);
                    setForm({ productName: '', sku: '', barcode: generateBarcodeValue(), price: '', quantity: '1' });
                  }}
                  className="w-full"
                >
                  Cancel Edit
                </Button>
              )}
            </div>
          </Card>

          {/* Label Size */}
          <Card title="Label Settings" className="mt-4">
            <Select
              label="Label Size"
              value={labelSize}
              onChange={(e) => setLabelSize(e.target.value)}
              options={[
                { value: 'a4-sticker', label: 'A4 Sticker Sheet (50x30mm)' },
                { value: 'thermal-50x30', label: 'Thermal Printer (50x30mm)' },
                { value: 'thermal-40x25', label: 'Thermal Printer (40x25mm)' },
                { value: 'zebra-50x25', label: 'Zebra Printer (50x25mm)' },
                { value: 'brother-62x38', label: 'Brother Label (62x38mm)' },
              ]}
            />
          </Card>
        </div>

        {/* Preview & Queue */}
        <div className="lg:col-span-2">
          <Card title={`Print Queue (${items.length} products, ${totalLabels} labels)`}>
            {items.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-gray-400">
                <Barcode className="mb-3 h-12 w-12" />
                <p className="text-lg font-medium">No barcodes in queue</p>
                <p className="text-sm">Add products using the form on the left</p>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Preview Grid */}
                <div className="mb-4 flex flex-wrap gap-2 rounded-lg border border-gray-200 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-900">
                  {items.map((item) =>
                    Array.from({ length: Math.min(item.quantity, 3) }).map((_, i) => (
                      <BarcodePreview key={`${item.id}-${i}`} item={item} />
                    ))
                  )}
                  {items.reduce((s, i) => s + Math.min(i.quantity, 3), 0) < totalLabels && (
                    <div className="flex items-center justify-center text-sm text-gray-400" style={{ width: 50, height: 70 }}>
                      +{totalLabels - items.reduce((s, i) => s + Math.min(i.quantity, 3), 0)} more
                    </div>
                  )}
                </div>

                {/* Item List */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-gray-200 dark:border-gray-700">
                        <th className="pb-2 font-medium text-gray-500 dark:text-gray-400">Product</th>
                        <th className="pb-2 font-medium text-gray-500 dark:text-gray-400">SKU</th>
                        <th className="pb-2 font-medium text-gray-500 dark:text-gray-400">Barcode</th>
                        <th className="pb-2 font-medium text-gray-500 dark:text-gray-400">Price</th>
                        <th className="pb-2 font-medium text-gray-500 dark:text-gray-400">Qty</th>
                        <th className="pb-2 font-right font-medium text-gray-500 dark:text-gray-400">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                      {items.map((item) => (
                        <tr key={item.id} className="group">
                          <td className="py-2.5 font-medium text-gray-900 dark:text-white">{item.productName}</td>
                          <td className="py-2.5 text-gray-500 dark:text-gray-400">{item.sku}</td>
                          <td className="py-2.5 font-mono text-xs text-gray-500 dark:text-gray-400">{item.barcode}</td>
                          <td className="py-2.5 text-gray-900 dark:text-white">{item.price ? `Rs. ${parseFloat(item.price).toFixed(2)}` : '-'}</td>
                          <td className="py-2.5 font-medium text-gray-900 dark:text-white">{item.quantity}</td>
                          <td className="py-2.5">
                            <div className="flex justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                              <button
                                onClick={() => handleEdit(item)}
                                className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-primary-600 dark:hover:bg-gray-700"
                                title="Edit"
                              >
                                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                              </button>
                              <button
                                onClick={() => handleDuplicateBarcode(item)}
                                className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-green-600 dark:hover:bg-gray-700"
                                title="New barcode for same product"
                              >
                                <Copy className="h-4 w-4" />
                              </button>
                              <button
                                onClick={() => handleRemoveItem(item.id)}
                                className="rounded p-1 text-gray-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/20"
                                title="Remove"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Total */}
                <div className="flex items-center justify-between border-t border-gray-200 pt-3 dark:border-gray-700">
                  <span className="text-sm text-gray-500 dark:text-gray-400">
                    Total: {items.length} products, {totalLabels} labels
                  </span>
                  <Button onClick={handlePrintAll} icon={<Printer className="h-4 w-4" />}>
                    Print All Labels
                  </Button>
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

function BarcodePreview({ item }: { item: BarcodeItem }) {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (svgRef.current) {
      try {
        JsBarcode(svgRef.current, item.barcode, {
          format: 'CODE128',
          width: 1.5,
          height: 44,
          fontSize: 12,
          displayValue: true,
          margin: 4,
        });
      } catch {
        // barcode generation failed
      }
    }
  }, [item.barcode]);

  return (
    <div className="flex flex-col items-center rounded border border-gray-200 bg-white p-2 dark:border-gray-600 dark:bg-gray-800">
      <div className="max-w-full truncate px-1 text-center text-[10px] font-bold text-gray-900 dark:text-white">
        RANMUTHU FANCY
      </div>
      <svg ref={svgRef} className="h-auto max-w-full" />
      {item.price && (
        <div className="text-[11px] font-bold text-gray-900 dark:text-white">
          Rs. {parseFloat(item.price).toFixed(2)}
        </div>
      )}
      <div className="max-w-full truncate px-1 text-center text-[10px] text-gray-500 dark:text-gray-400">
        {item.productName}
      </div>
    </div>
  );
}
