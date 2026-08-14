import qz from 'qz-tray';
import type { SaleReceiptData } from './receiptTypes';
import { buildSaleReceiptBytes } from './escpos';

/**
 * QZ Tray direct thermal printing. QZ Tray is a local desktop service that
 * exposes a WebSocket the browser can print to without the browser print
 * dialog. The receipt is encoded as raw ESC/POS bytes (same builder as the
 * Web Serial path) and sent straight to the configured receipt printer.
 *
 * Port selection: QZ Tray listens on the secure port (8181, wss) for HTTPS
 * sites and the plain port (8182, ws) for HTTP sites. The deployed POS is
 * served over HTTP, so 8182 is used unless the page itself is HTTPS.
 */
function qzConnection(): { host: string; port: number } {
  return window.location.protocol === 'https:'
    ? { host: 'localhost', port: 8181 }
    : { host: 'localhost', port: 8182 };
}

export async function isQzAvailable(): Promise<boolean> {
  try {
    const conn = qzConnection();
    await qz.websocket.connect({ ...conn, retries: 1, timeout: 2500 });
    await qz.websocket.disconnect();
    return true;
  } catch {
    return false;
  }
}

export async function printSaleReceiptQz(
  data: SaleReceiptData,
  printerName?: string
): Promise<boolean> {
  try {
    const conn = qzConnection();
    await qz.websocket.connect({ ...conn, retries: 2, delay: 500, timeout: 5000 });

    let printer: string | undefined;
    if (printerName) {
      const found = await qz.printers.find(printerName);
      printer = Array.isArray(found) ? found[0] : found;
    }
    if (!printer) {
      printer = await qz.printers.getDefault();
    }
    if (!printer) throw new Error('No printer found');

    const config = qz.configs.create(printer);
    const bytes = buildSaleReceiptBytes(data);
    await qz.print(config, [
      {
        type: 'raw',
        format: 'plain',
        data: Array.from(bytes),
        options: {},
      },
    ]);
    await qz.websocket.disconnect();
    return true;
  } catch {
    try {
      await qz.websocket.disconnect();
    } catch {
      // ignore
    }
    return false;
  }
}
