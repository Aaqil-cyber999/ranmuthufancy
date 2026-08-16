import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Save, Printer, PlugZap, Unplug, CheckCircle2, XCircle, ShieldAlert } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { queryKeys } from '../lib/queryKeys';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { Spinner } from '../components/ui/Spinner';
import { Toggle } from '../components/ui/Toggle';
import { Badge } from '../components/ui/Badge';
import {
  isSerialSupported,
  isEscPosConnected,
  requestEscPosPort,
  disconnectEscPosPort,
  restoreEscPosPort,
  printTestEscPos,
  kickCashDrawer,
} from '../components/receipt/escpos';
import { printReceipt } from '../components/receipt/printReceipt';
import { TestReceipt } from '../components/receipt/TestReceipt';
import { parseReceiptSettings } from '../components/receipt/receiptSettings';
import { printBarcodeLabels } from '../components/receipt/printBarcodeLabels';
import { LABEL_SIZES, parseBarcodeLabelSettings } from '../lib/barcodeLabels';
import { useAuthStore } from '../stores/authStore';
import type { Settings } from '../types';

// Keys a cashier may read/write: only the receipt-printer settings, not business
// info, tax/currency, inventory, or the barcode/label printer. Mirrors the
// allowlist enforced server-side in server/src/routes/settings.routes.ts.
const CASHIER_SETTING_KEYS = ['paperSize', 'printerMode', 'printerName', 'autoPrint'];

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isCashier = user?.role === 'CASHIER';
  const [form, setForm] = useState<Record<string, string>>({});
  const [loaded, setLoaded] = useState(false);
  const [printerConnected, setPrinterConnected] = useState(isEscPosConnected());
  const [connecting, setConnecting] = useState(false);
  const [barcodePrinterConnected, setBarcodePrinterConnected] = useState(isEscPosConnected('barcode'));
  const [barcodeConnecting, setBarcodeConnecting] = useState(false);

  const { data: settings, isLoading } = useQuery({
    queryKey: queryKeys.settings.all,
    queryFn: async () => {
      const res = await api.get('/settings');
      return res.data.data as Settings;
    },
  });

  useEffect(() => {
    if (settings && !loaded) {
      setForm(settings);
      setLoaded(true);
    }
  }, [settings, loaded]);

  // Reconnect to a previously-authorized USB thermal printer (Web Serial).
  useEffect(() => {
    let active = true;
    restoreEscPosPort().then((ok) => {
      if (active) setPrinterConnected(ok);
    });
    restoreEscPosPort('barcode').then((ok) => {
      if (active) setBarcodePrinterConnected(ok);
    });
    return () => {
      active = false;
    };
  }, []);

  const updateMutation = useMutation({
    mutationFn: async (data: Record<string, string>) => api.put('/settings', { settings: data }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.settings.all });
      toast.success('Settings saved successfully');
    },
    onError: (error: Error & { response?: { data?: { message?: string } } }) =>
      toast.error(error.response?.data?.message || 'Failed to save settings'),
  });

  const setField = (key: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));

  const setToggle = (key: string) => (checked: boolean) =>
    setForm((prev) => ({ ...prev, [key]: checked ? '1' : '0' }));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = isCashier
      ? Object.fromEntries(CASHIER_SETTING_KEYS.filter((key) => key in form).map((key) => [key, form[key]]))
      : form;
    updateMutation.mutate(payload);
  };

  const handleConnect = async () => {
    if (!isSerialSupported()) {
      toast.error('USB printing needs Chrome or Edge on HTTPS/localhost');
      return;
    }
    setConnecting(true);
    try {
      const ok = await requestEscPosPort();
      setPrinterConnected(ok);
      if (ok) toast.success('Thermal printer connected');
      else toast.error('Could not connect to printer');
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    await disconnectEscPosPort();
    setPrinterConnected(false);
    toast.success('Printer disconnected');
  };

  const handleTestPrint = () => {
    const receiptSettings = parseReceiptSettings(form);
    const paperWidth = receiptSettings.paperSize;
    if (receiptSettings.printerMode === 'escpos' && isEscPosConnected()) {
      printTestEscPos(paperWidth).then((ok) => {
        if (ok) toast.success('Test receipt sent to printer');
        else toast.error('Failed to send test receipt');
      });
    } else {
      printReceipt(<TestReceipt paperWidth={paperWidth} businessName={form.business_name} />, {
        title: 'Printer Test',
        paperWidth,
      });
      toast.success('Test receipt sent to print queue');
    }
  };

  const handleOpenDrawer = () => {
    if (!isEscPosConnected()) {
      toast.error('Connect the USB printer first');
      return;
    }
    kickCashDrawer().then((ok) => {
      if (ok) toast.success('Cash drawer opened');
      else toast.error('Failed to open cash drawer');
    });
  };

  const handleBarcodeConnect = async () => {
    if (!isSerialSupported()) {
      toast.error('USB printing needs Chrome or Edge on HTTPS/localhost');
      return;
    }
    setBarcodeConnecting(true);
    try {
      const ok = await requestEscPosPort('barcode');
      setBarcodePrinterConnected(ok);
      if (ok) toast.success('Barcode printer connected');
      else toast.error('Could not connect to barcode printer');
    } finally {
      setBarcodeConnecting(false);
    }
  };

  const handleBarcodeDisconnect = async () => {
    await disconnectEscPosPort('barcode');
    setBarcodePrinterConnected(false);
    toast.success('Barcode printer disconnected');
  };

  const handleBarcodeTestPrint = async () => {
    const barcodeSettings = parseBarcodeLabelSettings(form);
    const size = LABEL_SIZES[barcodeSettings.labelSize];
    const testItem = [
      { productName: 'Test Product', sku: 'TEST-001', barcode: '897534', price: 'Rs. 100.00', quantity: 1 },
    ];
    const method = await printBarcodeLabels(
      barcodeSettings.printerMode,
      testItem,
      size,
    );
    if (method === 'none') toast.error('Could not open print dialog');
    else if (method === 'browser') toast.success('Test barcode sent to print queue');
    else toast.success('Test barcode sent to printer');
  };

  if (isLoading || !loaded) {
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
        <p className="text-sm text-gray-500 dark:text-gray-400">Configure your QuickBill store, receipt printer, and preferences</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Business Information */}
        {!isCashier && (
          <Card
            title="Business Information"
            subtitle="Shown on printed receipts and reports"
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Business Name"
                value={form.business_name || ''}
                onChange={setField('business_name')}
                required
              />
              <Input
                label="Business Email"
                type="email"
                value={form.business_email || ''}
                onChange={setField('business_email')}
              />
              <Input
                label="Business Phone"
                value={form.business_phone || ''}
                onChange={setField('business_phone')}
              />
              <Input
                label="Business Address"
                value={form.business_address || ''}
                onChange={setField('business_address')}
              />
            </div>
          </Card>
        )}

        {/* Thermal Printer */}
        <Card
          title="Thermal Printer"
          subtitle="ESC/POS over USB is the fastest path from Complete Sale to printer (no image rendering)"
        >
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Select
                  label="Paper Size"
                  value={form.paperSize === '58' ? '58' : '80'}
                  onChange={setField('paperSize')}
                  options={[
                    { value: '80', label: '80mm (standard)' },
                    { value: '58', label: '58mm (small)' },
                  ]}
                />
                <p className="mt-1 text-xs text-gray-400">Select the paper width of your receipt printer</p>
              </div>
              <div>
                <Select
                  label="Printing Method"
                  value={form.printerMode === 'escpos' ? 'escpos' : 'browser'}
                  onChange={setField('printerMode')}
                  options={[
                    { value: 'browser', label: 'Browser (HTML print)' },
                    { value: 'escpos', label: 'USB ESC/POS (fastest)' },
                  ]}
                />
                <p className="mt-1 text-xs text-gray-400">
                  USB ESC/POS prints directly to the printer without the browser print dialog
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-800/50">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-gray-900 dark:text-white">Printer Connection</p>
                  <div className="mt-1.5 flex items-center gap-2">
                    {printerConnected ? (
                      <Badge variant="success">
                        <CheckCircle2 className="mr-1 h-3 w-3" /> Connected
                      </Badge>
                    ) : (
                      <Badge variant="danger">
                        <XCircle className="mr-1 h-3 w-3" /> Not connected
                      </Badge>
                    )}
                    {!isSerialSupported() && (
                      <span className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
                        <ShieldAlert className="h-3.5 w-3.5" />
                        USB printing requires Chrome/Edge over HTTPS or localhost
                      </span>
                    )}
                  </div>
                  {!printerConnected && (
                    <p className="mt-1 text-xs text-gray-400">
                      Connect once and the app will remember the printer for instant printing.
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {printerConnected ? (
                    <Button variant="outline" onClick={handleDisconnect} icon={<Unplug className="h-4 w-4" />}>
                      Disconnect
                    </Button>
                  ) : (
                    <Button onClick={handleConnect} loading={connecting} disabled={!isSerialSupported()} icon={<PlugZap className="h-4 w-4" />}>
                      Connect USB Printer
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    onClick={handleTestPrint}
                    icon={<Printer className="h-4 w-4" />}
                    disabled={!isSerialSupported() && !printerConnected}
                  >
                    Test Print
                  </Button>
                  <Button
                    variant="outline"
                    onClick={handleOpenDrawer}
                    icon={<CheckCircle2 className="h-4 w-4" />}
                    disabled={!printerConnected}
                  >
                    Open Drawer
                  </Button>

                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Printer Name / Label"
                value={form.printerName || ''}
                onChange={setField('printerName')}
                placeholder="e.g. Counter printer"
              />
              <div className="flex items-end">
                <label className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-gray-200 px-4 py-3 dark:border-gray-700">
                  <span>
                    <span className="block text-sm font-medium text-gray-900 dark:text-white">Auto-print after sale</span>
                    <span className="block text-xs text-gray-400">Print the receipt as soon as a sale is completed</span>
                  </span>
                  <Toggle checked={form.autoPrint === '1' || form.autoPrint === 'true'} onChange={setToggle('autoPrint')} />
                </label>
              </div>
            </div>
          </div>
        </Card>

        {/* Barcode Label Printer */}
        {!isCashier && (
          <Card
            title="Barcode Label Printer"
            subtitle="USB ESC/POS prints barcodes natively (no image rendering); Browser mode renders SVG labels"
          >
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Select
                  label="Label Size"
                  value={parseBarcodeLabelSettings(form).labelSize}
                  onChange={setField('barcodeLabelSize')}
                  options={[
                    { value: 'a4-sticker', label: 'A4 Sticker Sheet (50x30mm)' },
                    { value: 'thermal-50x30', label: 'Thermal Printer (50x30mm)' },
                    { value: 'thermal-40x25', label: 'Thermal Printer (40x25mm)' },
                    { value: 'thermal-30x20', label: 'Thermal Printer (30x20mm)' },
                    { value: 'thermal-35x23', label: 'Thermal Printer (35x23mm)' },
                    { value: 'zebra-50x25', label: 'Zebra Printer (50x25mm)' },
                    { value: 'brother-62x38', label: 'Brother Label (62x38mm)' },
                  ]}
                />
                <p className="mt-1 text-xs text-gray-400">Size of the barcode labels you use</p>
              </div>
              <div>
                <Select
                  label="Printing Method"
                  value={parseBarcodeLabelSettings(form).printerMode}
                  onChange={setField('barcodePrinterMode')}
                  options={[
                    { value: 'browser', label: 'Browser (HTML print)' },
                    { value: 'escpos', label: 'USB ESC/POS (native, fastest)' },

                  ]}
                />
                <p className="mt-1 text-xs text-gray-400">
                  ESC/POS prints crisp barcodes natively to the label printer without images
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-800/50">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-gray-900 dark:text-white">Barcode Printer Connection</p>
                  <div className="mt-1.5 flex items-center gap-2">
                    {barcodePrinterConnected ? (
                      <Badge variant="success">
                        <CheckCircle2 className="mr-1 h-3 w-3" /> Connected
                      </Badge>
                    ) : (
                      <Badge variant="danger">
                        <XCircle className="mr-1 h-3 w-3" /> Not connected
                      </Badge>
                    )}
                    {!isSerialSupported() && (
                      <span className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
                        <ShieldAlert className="h-3.5 w-3.5" />
                        USB printing requires Chrome/Edge over HTTPS or localhost
                      </span>
                    )}
                  </div>
                  {!barcodePrinterConnected && (
                    <p className="mt-1 text-xs text-gray-400">
                      Use a separate connection from the receipt printer if you have a dedicated label printer.
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {barcodePrinterConnected ? (
                    <Button variant="outline" onClick={handleBarcodeDisconnect} icon={<Unplug className="h-4 w-4" />}>
                      Disconnect
                    </Button>
                  ) : (
                    <Button onClick={handleBarcodeConnect} loading={barcodeConnecting} disabled={!isSerialSupported()} icon={<PlugZap className="h-4 w-4" />}>
                      Connect Barcode Printer
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    onClick={handleBarcodeTestPrint}
                    icon={<Printer className="h-4 w-4" />}
                    disabled={
                      parseBarcodeLabelSettings(form).printerMode === 'escpos' &&
                      !isSerialSupported() &&
                      !barcodePrinterConnected
                    }
                  >
                    Test Barcode
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </Card>
        )}

        {/* Tax & Currency */}
        {!isCashier && (
          <Card title="Tax & Currency">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Currency"
                value={form.currency || 'PKR'}
                onChange={setField('currency')}
              />
              <Input
                label="Currency Symbol"
                value={form.currencySymbol || 'Rs.'}
                onChange={setField('currencySymbol')}
              />
            </div>
          </Card>
        )}

        {/* Inventory Settings */}
        {!isCashier && (
          <Card title="Inventory Settings">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Low Stock Alert Threshold"
                type="number"
                min="0"
                value={form.lowStockThreshold || '10'}
                onChange={setField('lowStockThreshold')}
              />
            </div>
          </Card>
        )}

        <div className="flex justify-end">
          <Button type="submit" loading={updateMutation.isPending} icon={<Save className="h-4 w-4" />}>
            Save Settings
          </Button>
        </div>
      </form>
    </div>
  );
}
