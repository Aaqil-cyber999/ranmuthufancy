export interface ReceiptPrintSettings {
  paperSize: number;
  autoPrint: boolean;
  printerMode: 'browser' | 'escpos';
  printerName: string;
}

export function parseReceiptSettings(settings: Record<string, string> | undefined): ReceiptPrintSettings {
  const s = settings || {};
  return {
    paperSize: s.paperSize === '58' ? 58 : 80,
    autoPrint: s.autoPrint === '1' || s.autoPrint === 'true',
    printerMode: s.printerMode === 'escpos' ? 'escpos' : 'browser',
    printerName: s.printerName || '',
  };
}
