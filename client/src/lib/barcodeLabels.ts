import JsBarcode from 'jsbarcode';

export const LABEL_SIZES: Record<string, { width: number; height: number; cols: number; rows: number }> = {
  'a4-sticker': { width: 50, height: 30, cols: 4, rows: 8 },
  'thermal-50x30': { width: 50, height: 30, cols: 1, rows: 1 },
  'thermal-40x25': { width: 40, height: 25, cols: 1, rows: 1 },
  'thermal-30x20': { width: 30, height: 20, cols: 1, rows: 1 },
  'thermal-35x23': { width: 35, height: 23, cols: 1, rows: 1 },
  'zebra-50x25': { width: 50, height: 25, cols: 1, rows: 1 },
  'brother-62x38': { width: 62, height: 38, cols: 1, rows: 1 },
};

/**
 * Printer resolution used to size barcode bars. Thermal label printers like
 * the Xprinter XP-256B are 203 dpi (8 dots/mm), so a 1-dot module is 0.125mm —
 * the GS1 minimum X-dimension for CODE128. Sizing bars in whole printer dots
 * keeps every bar an integer number of dots wide, which is what a scanner
 * needs to decode reliably.
 */
export const BARCODE_PRINT_DPI = 203;

const PX_PER_MM = 96 / 25.4;

// Thermal (single-label-per-page) labels are printed slightly reduced so the
// barcode and its quiet zones fit fully on the label with no overflow onto a
// second / blank page. 0.97 == 97% scale.
const PRINT_SCALE = 0.97;

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

/**
 * Counts the modules (bars + spaces) JsBarcode produces for a CODE128 value
 * by rendering it once at unit module width with no margins and reading the
 * resulting pixel width. CODE128 auto-selects subset C for digit pairs, so a
 * 15-digit value encodes in 134 modules (start 11 + 9 symbols x 11 + check 11
 * + stop 13).
 */
export function code128ModuleCount(value: string): number {
  if (!value) return 0;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  try {
    JsBarcode(svg, value, {
      format: 'CODE128',
      width: 1,
      height: 1,
      displayValue: false,
      margin: 0,
    });
    const w = parseInt(String(svg.getAttribute('width')), 10);
    return Number.isFinite(w) && w > 0 ? w : 0;
  } catch {
    return 0;
  }
}

export interface BarcodeLabelFit {
  /** Total module count for the value. */
  modules: number;
  /** Bar (module) width in printer dots. */
  moduleDots: number;
  /** Quiet zone width in printer dots on each side (>= 10x where possible). */
  quietDots: number;
  /** Bar width in CSS px so each module lands on a whole number of dots. */
  moduleWidthPx: number;
  /** Quiet zone width in CSS px. */
  quietZonePx: number;
}

/**
 * Chooses the thickest module width (in 203-dpi printer dots) that keeps the
 * whole CODE128 symbol plus a real quiet zone on both sides inside the label
 * width, then converts to CSS px so the SVG prints at exact dot widths with no
 * browser scaling. Returns a 1-dot width when nothing thicker fits (e.g. a
 * 15-digit CODE128 on a 30mm label).
 */
export function fitBarcodeToLabelWidth(value: string, labelWidthMm: number): BarcodeLabelFit {
  const modules = code128ModuleCount(value);
  const dotsPerMm = BARCODE_PRINT_DPI / 25.4;
  const labelDots = Math.floor(labelWidthMm * dotsPerMm);

  let moduleDots = 1;
  let quietDots = Math.max(12, Math.round(10 * moduleDots));

  if (modules > 0) {
    outer: for (let w = 6; w >= 1; w--) {
      // Prefer a spec 10x quiet zone, only shrinking toward 6x (>=1.5mm) when
      // a thicker module would otherwise not fit the label.
      for (let q = 10 * w; q >= 6 * w; q--) {
        const qq = Math.max(q, Math.round(1.5 * dotsPerMm));
        if (modules * w + 2 * qq <= labelDots) {
          moduleDots = w;
          quietDots = qq;
          break outer;
        }
      }
    }
  }

  const pxPerDot = 96 / BARCODE_PRINT_DPI;
  return {
    modules,
    moduleDots,
    quietDots,
    moduleWidthPx: moduleDots * pxPerDot,
    quietZonePx: quietDots * pxPerDot,
  };
}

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

export type BarcodePrinterMode = 'browser' | 'escpos';

export function parseBarcodeLabelSettings(
  settings?: Record<string, string> | null
): { labelSize: string; printerMode: BarcodePrinterMode; printerName: string } {
  const s = settings || {};
  const size = s.barcodeLabelSize;
  const mode = s.barcodePrinterMode;
  return {
    labelSize: size && LABEL_SIZES[size] ? size : 'thermal-50x30',
    // 'browser' is explicit; anything else (including an unset setting) routes
    // to the printer's native ESC/POS path. Every call site falls back to
    // browser print when the chosen method is not available.
    printerMode: mode === 'browser' ? 'browser' : 'escpos',
    printerName: s.barcodePrinterName || '',
  };
}

/**
 * Renders a CODE128 barcode as a standalone SVG string (vector), sized in
 * printer dots so it prints at exact bar widths with no browser scaling.
 * `widthPx` is the module width in CSS px — chosen by fitBarcodeToLabelWidth so
 * each module lands on a whole number of 203-dpi printer dots — and `quietPx`
 * is the real CODE128 quiet zone. `shape-rendering: crispEdges` keeps the bars
 * free of anti-alias blur when the print driver rasterizes the SVG.
 *
 * Returns the serialized SVG together with the exact pixel box JsBarcode
 * actually produced (bars + HRI text + quiet zones). The caller pins the
 * container to these exact dimensions so the browser never re-lays out, shrinks
 * or scales the barcode when printing.
 */
export function renderLabelSvg(
  barcode: string,
  opts: { widthPx: number; quietPx: number; heightPx: number; fontSizePx: number }
): { svg: string; widthPx: number; heightPx: number } {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  try {
    JsBarcode(svg, barcode, {
      format: 'CODE128',
      width: opts.widthPx,
      height: opts.heightPx,
      fontSize: opts.fontSizePx,
      fontOptions: 'bold',
      textMargin: 1,
      // Human-readable barcode value printed below the bars so staff can read
      // the number even if the bars are faint or damaged.
      displayValue: true,
      textAlign: 'center',
      margin: opts.quietPx,
      // fixOptions does `marginTop = marginTop || margin`, so a tiny truthy
      // value keeps the left/right quiet zone while removing the useless top
      // and bottom padding — leaving the full label height for the bars.
      marginTop: 0.01,
      marginBottom: 0.01,
    });
  } catch {
    return { svg: '', widthPx: 0, heightPx: 0 };
  }
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.style.shapeRendering = 'crispEdges';
  const widthPx = parseFloat(String(svg.getAttribute('width'))) || 0;
  const heightPx = parseFloat(String(svg.getAttribute('height'))) || 0;
  return { svg: new XMLSerializer().serializeToString(svg), widthPx, heightPx };
}

export function buildBarcodeLabelHtml(
  items: BarcodePrintItem[],
  labelSize: BarcodeLabelSize,
  includeToolbar = true,
  options: BarcodeLabelPrintOptions = {}
): string {
  const isSheet = (labelSize.cols ?? 1) > 1 && (labelSize.rows ?? 1) > 1;
  const isThermal = !isSheet && labelSize.width <= 62;
  const paddingMm = options.paddingMm ?? (isThermal ? 0.4 : 2);
  const marginMm = options.marginMm ?? 1;
  // Thermal labels need large, bold, pure-black text: thin small type renders
  // faint on a 203-dpi thermal head. All three are big — shop name, product
  // name, and the customer-facing price (the biggest). The barcode height is
  // computed below from the space these leave over, so it shrinks just enough
  // to keep everything on the label while staying scannable.
  const nameFontPx = options.nameFontPx ?? (isThermal ? 13 : 9);
  const priceFontPx = options.priceFontPx ?? (isThermal ? 17 : 10);
  const skuFontPx = options.skuFontPx ?? (isThermal ? 10 : 7);
  const barcodeFontPx = options.barcodeFontPx ?? (isThermal ? 8 : 12);
  // Vertical space reserved for the brand line and its gap. The barcode sits
  // just under the shop name, and the price and product name go below it.
  const textReservedMm = (nameFontPx + priceFontPx + skuFontPx) / PX_PER_MM + 0.8;

  let labelsHtml = '';
  for (const item of items) {
    // One fit per item: bars sized so each module prints at a whole number of
    // 203-dpi printer dots with a real CODE128 quiet zone — never scaled.
    const fit = fitBarcodeToLabelWidth(item.barcode, labelSize.width);
    const maxSvgMm = labelSize.height - 2 * paddingMm - textReservedMm;
    // Barcode bars get the space left over, but are capped (~26% of label
    // height, min 20px / 5.3mm) so the shop name, product name and price stay
    // large. 5.3mm keeps the bars above the ~5mm practical scanner minimum for
    // CODE128.
    const barcodeHeight =
      options.barcodeHeight ??
      Math.min(
        clamp(Math.round((maxSvgMm - 0.5) * PX_PER_MM), 20, 110),
        isThermal ? clamp(Math.round(0.26 * labelSize.height * PX_PER_MM), 20, 42) : Infinity
      );

    const rendered =
      fit.modules > 0
        ? renderLabelSvg(item.barcode, {
            widthPx: fit.moduleWidthPx,
            quietPx: fit.quietZonePx,
            heightPx: barcodeHeight,
            fontSizePx: barcodeFontPx,
          })
        : null;

    for (let i = 0; i < item.quantity; i++) {
      labelsHtml += `
        <div class="label" style="width:${labelSize.width}mm; height:${labelSize.height}mm; display:inline-flex; flex-direction:column; align-items:center; justify-content:${isThermal ? 'flex-start' : 'center'}; border:1px dashed #ccc; padding:${paddingMm}mm; margin:${marginMm}mm; box-sizing:border-box; page-break-inside:avoid;">
          <div class="brand">RANMUTHU FANCY</div>
          ${
            rendered && rendered.svg
              ? `<div class="barcode" style="width:${rendered.widthPx}px; height:${rendered.heightPx}px;">${rendered.svg}</div>`
              : ''
          }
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
       .label { display: flex; width: ${labelSize.width}mm !important; height: ${labelSize.height}mm !important; margin: 0 !important; }`
    : `@page { size: ${labelSize.width}mm ${labelSize.height}mm; margin: 0; }
       .label-container { display: block; }
       .label { display: flex; width: ${labelSize.width}mm !important; height: ${labelSize.height}mm !important; margin: 0 !important; }
       html { zoom: ${PRINT_SCALE}; }`;

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8" />
      <title>Print Barcodes</title>
      <style>
        * { margin: 0; padding: 0; box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; color-adjust: exact; }
        body { font-family: Arial, Helvetica, sans-serif; padding: 5mm; background: #fff; }
        .label-container { display: ${isSheet ? 'flex' : 'block'}; flex-wrap: wrap; gap: 0; }
        .label { display: inline-flex; flex-direction: column; align-items: center; justify-content: center; overflow: visible; }
        .brand { font-size: ${nameFontPx}px; font-weight: bold; color: #000; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; letter-spacing: 0.4px; margin-bottom: 0.2mm; line-height: 1.15; }
        .barcode { margin: 0 auto; flex-shrink: 0; }
        .barcode svg { display: block; max-width: none; shape-rendering: crispEdges; }
        .price { font-size: ${priceFontPx}px; font-weight: bold; color: #000; margin-top: 0.3mm; white-space: nowrap; line-height: 1.15; }
        .name { font-size: ${skuFontPx}px; font-weight: bold; color: #000; margin-top: 0.3mm; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; letter-spacing: 0.2px; line-height: 1.15; }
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