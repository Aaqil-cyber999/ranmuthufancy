import {
  printBarcodeLabelsBrowser,
  type BarcodeLabelSize,
  type BarcodePrintItem,
} from '../../lib/barcodeLabels';
import { isEscPosConnected, printBarcodeLabelsEscPos } from './escpos';

export type BarcodePrintMethod = 'escpos' | 'browser' | 'none';

/**
 * Routes a barcode label batch to the best available printer, matching how
 * receipts pick their path:
 * 1. ESC/POS over Web Serial when chosen and a serial printer is connected.
 * 2. Browser (vector SVG labels through a hidden iframe / Chrome print dialog)
 *    as the fallback whenever the preferred method is unavailable or fails.
 *
 * Returns which method actually handled the job so the caller can toast the
 * right message ('none' means the browser print dialog could not be opened).
 */
export async function printBarcodeLabels(
  mode: 'browser' | 'escpos',
  items: BarcodePrintItem[],
  size: BarcodeLabelSize,
): Promise<BarcodePrintMethod> {
  const sized = items.map((item) => ({ ...item, widthMm: size.width, heightMm: size.height }));

  if (mode === 'escpos' && isEscPosConnected('barcode')) {
    const ok = await printBarcodeLabelsEscPos(sized);
    if (ok) return 'escpos';
  }

  const opened = printBarcodeLabelsBrowser(items, size);
  return opened ? 'browser' : 'none';
}
