import type { SaleReceiptData } from './receiptTypes';
import { SaleReceipt } from './SaleReceipt';
import { printReceipt } from './printReceipt';
import { isEscPosConnected, printSaleReceiptEscPos } from './escpos';
import type { ReceiptPrintSettings } from './receiptSettings';

/**
 * Fastest available path from a completed sale to the printer:
 * 1. ESC/POS over Web Serial when the cashier connected a USB thermal printer.
 * 2. Plain HTML print through a hidden iframe (no popup, no image rendering).
 */
export function printSaleReceipt(data: SaleReceiptData, settings: ReceiptPrintSettings) {
  const title = `Receipt ${data.sale.invoiceNumber}`;
  const runHtml = () =>
    printReceipt(<SaleReceipt data={data} />, { title, paperWidth: settings.paperSize });

  if (settings.printerMode === 'escpos' && isEscPosConnected()) {
    printSaleReceiptEscPos(data)
      .then((ok) => {
        if (!ok) runHtml();
      })
      .catch(() => runHtml());
  } else {
    runHtml();
  }
}
