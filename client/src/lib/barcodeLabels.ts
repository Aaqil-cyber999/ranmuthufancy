import JsBarcode from 'jsbarcode';

export const LABEL_SIZES: Record<string, { width: number; height: number; cols: number; rows: number }> = {
  'a4-sticker': { width: 50, height: 30, cols: 4, rows: 8 },
  'thermal-50x30': { width: 50, height: 30, cols: 1, rows: 1 },
  'thermal-40x25': { width: 40, height: 25, cols: 1, rows: 1 },
  'zebra-50x25': { width: 50, height: 25, cols: 1, rows: 1 },
  'brother-62x38': { width: 62, height: 38, cols: 1, rows: 1 },
};

export interface BarcodePrintItem {
  productName: string;
  sku: string;
  barcode: string;
  price?: string;
  quantity: number;
}

export interface BarcodeLabelSize {
  width: number;
  height: number;
  cols?: number;
  rows?: number;
}

export interface BarcodeLabelPrintOptions {
  paddingMm?: number;
  marginMm?: number;
  nameFontPx?: number;
  priceFontPx?: number;
  skuFontPx?: number;
  barcodeHeight?: number;
  barcodeFontPx?: number;
}

export function parseBarcodeLabelSettings(settings?: Record<string, string> | null) {
  const s = settings || {};
  const size = s.barcodeLabelSize;
  return {
    labelSize: size && LABEL_SIZES[size] ? size : 'thermal-50x30',
    printerMode: s.barcodePrinterMode === 'escpos' ? 'escpos' : 'browser',
  };
}

/**
 * Renders a CODE128 barcode as a standalone SVG string (vector). The SVG is
 * placed directly into the print document so the bars stay razor-sharp in the
 * Chrome print preview — the barcode is never rasterized through a canvas or
 * PNG for browser printing.
 */
export function renderLabelSvg(barcode: string, height: number, fontSize: number): string {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  try {
    JsBarcode(svg, barcode, {
      format: 'CODE128',
      width: 1.5,
      height,
      fontSize,
      displayValue: true,
      margin: 2,
    });
  } catch {
    return '';
  }
  return new XMLSerializer().serializeToString(svg);
}

export function buildBarcodeLabelHtml(
  items: BarcodePrintItem[],
  labelSize: BarcodeLabelSize,
  includeToolbar = true,
  options: BarcodeLabelPrintOptions = {}
): string {
  const isSheet = (labelSize.cols ?? 1) > 1 && (labelSize.rows ?? 1) > 1;
  const isThermal = !isSheet && labelSize.width <= 62;
  const paddingMm = options.paddingMm ?? 2;
  const marginMm = options.marginMm ?? 1;
  const nameFontPx = options.nameFontPx ?? (isThermal ? 7 : 9);
  const priceFontPx = options.priceFontPx ?? (isThermal ? 8 : 10);
  const skuFontPx = options.skuFontPx ?? (isThermal ? 6 : 7);
  const barcodeHeight = options.barcodeHeight ?? (isThermal ? 35 : 40);
  const barcodeFontPx = options.barcodeFontPx ?? (isThermal ? 10 : 12);

  let labelsHtml = '';
  for (const item of items) {
    for (let i = 0; i < item.quantity; i++) {
      const svg = renderLabelSvg(item.barcode, barcodeHeight, barcodeFontPx);
      labelsHtml += `
        <div class="label" style="width:${labelSize.width}mm; height:${labelSize.height}mm; display:inline-flex; flex-direction:column; align-items:center; justify-content:center; border:1px dashed #ccc; padding:${paddingMm}mm; margin:${marginMm}mm; box-sizing:border-box; page-break-inside:avoid;">
          <div class="brand">RANMUTHU FANCY</div>
          ${svg ? `<div class="barcode">${svg}</div>` : ''}
          ${item.price ? `<div class="price">${item.price}</div>` : ''}
          <div class="name">${item.productName}</div>
        </div>
      `;
    }
  }
  const totalLabels = items.reduce((sum, item) => sum + item.quantity, 0);

  const pageCss = isSheet
    ? `@page { size: A4; margin: 5mm; }
       .label-container { display: flex; flex-wrap: wrap; justify-content: flex-start; }
       .label { width: ${labelSize.width}mm !important; height: ${labelSize.height}mm !important; margin: 0 !important; }`
    : `@page { size: ${labelSize.width}mm ${labelSize.height}mm; margin: 0; }
       .label-container { display: block; }
       .label { width: ${labelSize.width}mm !important; height: ${labelSize.height}mm !important; margin: 0 !important; }`;

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8" />
      <title>Print Barcodes</title>
      <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: Arial, Helvetica, sans-serif; padding: 5mm; background: #fff; }
        .label-container { display: ${isSheet ? 'flex' : 'block'}; flex-wrap: wrap; gap: 0; }
        .label { display: inline-flex; flex-direction: column; align-items: center; justify-content: center; }
        .brand { font-size: ${nameFontPx}px; font-weight: bold; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; margin-bottom: 1mm; }
        .barcode { margin: 0 auto; max-width: 96%; }
        .barcode svg { display: block; max-width: 100%; height: auto; }
        .price { font-size: ${priceFontPx}px; font-weight: bold; margin-top: 0.5mm; }
        .name { font-size: ${skuFontPx}px; color: #333; margin-top: 0.5mm; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; letter-spacing: 0.2px; }
        @media print {
          body { padding: 0; margin: 0; }
          .no-print { display: none !important; }
          .label { border: none !important; }
          ${pageCss}
        }
      </style>
    </head>
    <body>
      ${
        includeToolbar
          ? `<div class="no-print" style="padding:10px; border-bottom:1px solid #eee; margin-bottom:10px;">
              <strong>Barcode Labels Preview</strong> - ${totalLabels} labels (${items.length} products)
              <button onclick="printLabels()" style="margin-left:20px; padding:8px 16px; cursor:pointer; background:#3b82f6; color:white; border:none; border-radius:4px; font-size:14px;">Print Labels</button>
              <button onclick="closePrintWindow()" style="margin-left:8px; padding:8px 16px; cursor:pointer; background:#6b7280; color:white; border:none; border-radius:4px; font-size:14px;">Close</button>
            </div>`
          : ''
      }
      <div class="label-container">${labelsHtml}</div>
      ${
        includeToolbar
          ? `<script>
              // Only needed for the popup preview window. The hidden-iframe print
              // path stays a pure static document (like the receipts) so that
              // window.print() fires reliably.
              function printLabels() {
                function go() {
                  requestAnimationFrame(function () {
                    window.print();
                  });
                }
                if (document.readyState === 'complete') {
                  go();
                } else {
                  window.addEventListener('load', go);
                }
              }
              function closePrintWindow() {
                window.close();
              }
            </script>`
          : ''
      }
    </body>
    </html>
  `;
}

let printBusy = false;

/**
 * Browser barcode printing via a hidden iframe — the same proven path used for
 * thermal receipts. The SVG labels are written into the iframe and the parent
 * calls win.print() in the next animation frame, then cleans the iframe up
 * after printing. No popup window (frequently blocked, and window.print()
 * inside such popups silently no-ops in Chrome), no extra waiting. The barcode
 * is vector SVG so it stays sharp in the Chrome print preview.
 */
export function printBarcodeLabelsBrowser(
  items: BarcodePrintItem[],
  labelSize: BarcodeLabelSize,
  options?: BarcodeLabelPrintOptions
) {
  if (printBusy) return false;

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText = 'position: fixed; left: -9999px; top: 0; width: 800px; height: 600px; border: 0; visibility: hidden;';
  document.body.appendChild(iframe);

  const win = iframe.contentWindow;
  if (!win) {
    iframe.remove();
    return false;
  }

  // No toolbar for the iframe path — the labels print on their own and Chrome
  // shows its own print preview dialog.
  const doc = win.document;
  doc.open();
  doc.write(buildBarcodeLabelHtml(items, labelSize, false, options));
  doc.close();

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    iframe.remove();
    printBusy = false;
  };

  // Exactly mirrors printReceipt(): win.print() in the next animation frame,
  // within the user gesture that triggered the button click.
  requestAnimationFrame(() => {
    try {
      win.focus();
      win.print();
    } catch {
      finish();
    }
    // Safety net for browsers that do not fire afterprint.
    setTimeout(finish, 5000);
  });

  return true;
}