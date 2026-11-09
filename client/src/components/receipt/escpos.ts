import type { SaleReceiptData } from './receiptTypes';
import { formatReceiptCurrency, formatReceiptDate, formatReceiptTime, getReceiptPaperWidth } from './receiptTypes';

/**
 * Direct ESC/POS thermal printing via the Web Serial API (Chrome / Edge,
 * HTTPS or localhost). Used as an optional fast path: the receipt is encoded
 * as plain ESC/POS text bytes and written straight to the printer — no
 * images, no screenshots, no browser print dialog.
 *
 * Falls back to normal HTML printing when Web Serial is unavailable or the
 * printer has not been connected from Settings.
 */

interface SerialPortLike {
  open(opts: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readonly isOpen: boolean;
  readonly writable: WritableStream | null;
  getInfo?(): { usbVendorId?: number; usbProductId?: number; serialNumber?: string };
}

/**
 * Each physical printer keeps its own Web Serial connection, so the receipt
 * printer and the barcode/label printer can be different USB devices. Ports
 * are keyed by role; an optional saved USB identity (vendor/product id) lets
 * us restore the right printer for each role on app load.
 */
type PortKey = 'receipt' | 'barcode';

// ---- ESC/POS commands ----------------------------------------------------
const ESC = 0x1b;
const GS = 0x1d;

const init = [ESC, 0x40];
const alignCenter = [ESC, 0x61, 1];
const alignLeft = [ESC, 0x61, 0];
const alignRight = [ESC, 0x61, 2];
const boldOn = [ESC, 0x45, 1];
const boldOff = [ESC, 0x45, 0];
const doubleStrikeOn = [ESC, 0x47, 1];
const doubleStrikeOff = [ESC, 0x47, 0];
const doubleHeightOn = [ESC, 0x21, 0x10];
const doubleHeightOff = [ESC, 0x21, 0x00];
const feed = (n: number) => [ESC, 0x64, n];
const cut = [GS, 0x56, 0x00];

/**
 * Cash drawer kick (ESC p m t1 t2). Pin 2 is the most common cash drawer
 * connector on thermal receipt printers. t1/t2 are in units of 2ms (50 = 100ms
 * on, 100 = 200ms off). Sent before the receipt so the drawer pops as the
 * receipt is being printed.
 */
const cashDrawerKick = [ESC, 0x70, 0x00, 0x50, 0x64];

function encodeText(text: string): number[] {
  const bytes: number[] = [];
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 32;
    // Receipt footers may contain a heart emoji. PC437 (the ESC/POS default
    // code page) has a heart at 0x03, so map it instead of printing "?".
    if (code === 0xfe0f) continue; // emoji variation selector
    if (code === 0x2764 || code === 0x2665) {
      bytes.push(0x03);
      continue;
    }
    bytes.push(code > 0xff ? 63 : code);
  }
  return bytes;
}

// ---- low level line helpers ----------------------------------------------
function line(
  text: string,
  opts: {
    center?: boolean;
    right?: boolean;
    bold?: boolean;
    doubleStrike?: boolean;
    doubleHeight?: boolean;
  } = {}
): number[] {
  const out: number[] = [];
  if (opts.center) out.push(...alignCenter);
  else if (opts.right) out.push(...alignRight);
  else out.push(...alignLeft);
  out.push(...(opts.doubleHeight ? doubleHeightOn : []));
  out.push(...(opts.bold ? boldOn : []));
  out.push(...(opts.doubleStrike ? doubleStrikeOn : []));
  out.push(...encodeText(text));
  out.push(...(opts.doubleStrike ? doubleStrikeOff : []));
  out.push(...(opts.bold ? boldOff : []));
  out.push(...(opts.doubleHeight ? doubleHeightOff : []));
  out.push(...[0x0a]);
  return out;
}

function twoCol(left: string, right: string, cols: number): number[] {
  const r = right.length > cols ? right.slice(0, cols) : right;
  const l = left.length > cols - r.length ? left.slice(0, cols - r.length) : left;
  return line(l.padEnd(cols - r.length) + r);
}

function divider(cols: number, ch = '-'): number[] {
  return line(ch.repeat(cols));
}

function blank(): number[] {
  return line('');
}

/** Centers text inside a fixed character width for the text-mode savings box. */
function centerPad(text: string, width: number): string {
  const t = text.length > width ? text.slice(0, width) : text;
  const left = Math.floor((width - t.length) / 2);
  return ' '.repeat(left) + t + ' '.repeat(width - t.length - left);
}

/**
 * Native-text double-border savings box. Drawn with '=' / '|' so it prints
 * identically on every ESC/POS thermal printer regardless of code page.
 */
function savingsBox(totalDiscount: number, cols: number): number[] {
  const inner = cols - 4;
  const outerBorder = '='.repeat(cols);
  const innerBorder = `||${'='.repeat(inner)}||`;
  const row = (text: string) => `||${centerPad(text, inner)}||`;

  return [
    ...line(outerBorder),
    ...line(innerBorder),
    ...line(row('YOU SAVED!'), { bold: true, doubleStrike: true, doubleHeight: true }),
    ...line(row(formatReceiptCurrency(totalDiscount)), { bold: true, doubleStrike: true, doubleHeight: true }),
    ...line(row('Your savings with us today!')),
    ...line(innerBorder),
    ...line(outerBorder),
  ];
}

// ---- receipt builders ----------------------------------------------------
function itemRow(
  name: string,
  qty: number,
  price: string,
  total: string,
  cols: number
): number[] {
  const fixed = 4 + 8 + 8; // qty + price + total columns
  const nameCols = Math.max(8, cols - fixed);
  const n = name.length > nameCols ? name.slice(0, nameCols - 1) + '~' : name.padEnd(nameCols);
  const q = String(qty).padStart(4);
  const p = price.length > 8 ? price.slice(0, 8) : price.padStart(8);
  const t = total.length > 8 ? total.slice(0, 8) : total.padStart(8);
  return line(n + q + p + t);
}

export function getReceiptColumns(paperWidth: number): number {
  return paperWidth === 58 ? 32 : 42;
}

export function buildSaleReceiptBytes(data: SaleReceiptData): Uint8Array {
  const sale = data.sale;
  const paperWidth = getReceiptPaperWidth(data);
  const cols = getReceiptColumns(paperWidth);
  const fmt = (v: number | undefined | null) => formatReceiptCurrency(v);
  // Existing Total Discount value, reused for the savings callout below the
  // grand total (the old "Total Discount" row is no longer displayed).
  const totalDiscount = sale.discountAmount;

  const out: number[] = [...init, ...cashDrawerKick, ...blank()];

  out.push(...line(data.business.name, { center: true, bold: true }));
  if (data.business.address) out.push(...line(data.business.address, { center: true }));
  if (data.business.phone) out.push(...line(data.business.phone, { center: true }));
  out.push(...divider(cols));

  out.push(...line('INVOICE', { center: true, bold: true }));
  out.push(...line(`Invoice No: ${sale.invoiceNumber}`, { bold: false }));
  out.push(...line(`Payment: ${sale.paymentMethod}`));
  out.push(...twoCol(`Date: ${formatReceiptDate(sale.createdAt)}`, `Time: ${formatReceiptTime(sale.createdAt)}`, cols));
  if (sale.customer?.name) out.push(...twoCol('Customer:', sale.customer.name, cols));
  out.push(...divider(cols));

  out.push(...line('Item'.padEnd(Math.max(8, cols - 20)) + 'Qty'.padStart(4) + 'Price'.padStart(8) + 'Total'.padStart(8)));
  for (const item of sale.items) {
    out.push(...itemRow(
      item.product.name,
      item.quantity,
      fmt(item.originalUnitPrice || item.unitPrice),
      fmt(item.totalAmount),
      cols
    ));
  }
  out.push(...line(`No of items: ${sale.items.length}`));
  out.push(...divider(cols));

  out.push(...twoCol('Subtotal', fmt(sale.subtotal), cols));
  out.push(...line(`GRAND TOTAL${' '.repeat(Math.max(0, cols - 11 - fmt(sale.totalAmount).length))}${fmt(sale.totalAmount)}`, { bold: true }));
  out.push(...twoCol('Amount Paid', fmt(sale.paidAmount), cols));
  out.push(...twoCol('Change', fmt(sale.changeAmount), cols));
  if (totalDiscount > 0) out.push(...savingsBox(totalDiscount, cols));
  out.push(...divider(cols));

  const footer = (data.business.receiptFooter || 'Thank you for your purchase!').split('\n');
  for (const f of footer) {
    out.push(...line(f || ' ', { center: true }));
  }
  out.push(...feed(3));
  out.push(...cut);

  return new Uint8Array(out);
}

export function buildTestReceiptBytes(paperWidth: number): Uint8Array {
  const cols = getReceiptColumns(paperWidth);
  const out: number[] = [...init, ...cashDrawerKick, ...blank()];
  out.push(...line('TEST RECEIPT', { center: true, bold: true }));
  out.push(...divider(cols));
  out.push(...line('If you can read this,', { center: true }));
  out.push(...line('your thermal printer', { center: true }));
  out.push(...line('is working correctly.', { center: true }));
  out.push(...divider(cols));
  out.push(...line(`Paper: ${paperWidth}mm`, { center: true }));
  out.push(...feed(3));
  out.push(...cut);
  return new Uint8Array(out);
}

// ---- barcode label builders (native ESC/POS, no images) -----------------
export interface BarcodeLabelData {
  productName: string;
  sku: string;
  barcode: string;
  price?: string;
  widthMm?: number;
  heightMm?: number;
  quantity?: number;
}

/**
 * Native CODE128 module count for a value. GS k auto-selects subset C for
 * digit pairs, so a 15-digit value encodes as: start (11) + 9 data symbols
 * (7 pairs + switch-to-B + tail digit, 11 each) + checksum (11) + stop (13) =
 * 134 modules. Non-numeric values fall back to subset B (one symbol per char).
 */
function code128Modules(value: string): number {
  const isNumeric = /^\d+$/.test(value);

  if (isNumeric) {
    const dataSymbols = Math.ceil(value.length / 2);
    return 11 * (1 + dataSymbols + 1) + 13;
  }

  return 11 * (value.length + 2) + 13;
}
function encodeCode128Data(value: string): number[] {
  // Numeric barcode → CODE128-C
  if (/^\d+$/.test(value)) {
    const digits = value;

    // Even number of digits → entirely CODE128-C
    if (digits.length % 2 === 0) {
      return [
        123, 67, // {C
        ...Array.from(
          { length: digits.length / 2 },
          (_, i) => Number(digits.slice(i * 2, i * 2 + 2))
        ),
      ];
    }

    // Odd number → first digit in B, then switch to C
    return [
      123, 66, // {B
      digits.charCodeAt(0),
      123, 67, // {C
      ...Array.from(
        { length: (digits.length - 1) / 2 },
        (_, i) => Number(digits.slice(1 + i * 2, 3 + i * 2))
      ),
    ];
  }

  // Other barcodes → CODE128-B
  return [
    123, 66, // {B
    ...Array.from(value).map((ch) => ch.charCodeAt(0)),
  ];
}

/**
 * Widest GS w multiplier (dots per module) that keeps the whole barcode plus a
 * ~1.5mm quiet zone on each side inside the label width. 1 dot = 0.125mm.
 * A hardcoded GS w 3 (0.375mm) makes a 15-digit CODE128 ~50mm wide — far wider
 * than a 30mm label, so the bars run off the label and nothing is scannable.
 */
function barcodeModuleWidthDots(modules: number, labelWidthMm: number): number {
  const dotsPerMm = 8; // 203 dpi
  const labelDots = Math.floor(labelWidthMm * dotsPerMm);
  const quietDots = Math.round(1.5 * dotsPerMm);
  const available = labelDots - 2 * quietDots;
  return Math.max(1, Math.min(6, Math.floor(available / Math.max(1, modules))));
}

/**
 * Builds one barcode label as raw ESC/POS. The barcode itself is printed with
 * the printer's native CODE128 command (GS k), so there is no image rendering
 * or pixel scaling — the printer generates crisp, scanner-friendly bars.
 */
export function buildBarcodeLabelBytes(data: BarcodeLabelData): Uint8Array {
  const out: number[] = [...init];
  // ESC 7 n : print density (Epson ESC/POS; higher n = darker). Sent after the
  // init reset. Xprinter firmwares that implement it print darker labels; ones
  // that don't simply ignore it. 92 is a dark-but-safe setting: 40 (the old
  // value) renders faint gray-black on many Xprinter units, while values above
  // ~100 risk overburn that makes bars bleed together.
  out.push(...[ESC, 0x37, 0x5c]);
  out.push(...alignCenter);

  const brand = 'RANMUTHU FANCY';
  out.push(...line(brand, { center: true, bold: true }));

  // Native CODE128 barcode with the human-readable value printed below it.
  // The module width is fitted to the label (GS w) so the bars stay on the
  // label with a real quiet zone. Bar height adapts to the label height: up to
  // ~55% of it (capped so brand + price + name lines always fit). Taller bars
  // and wider modules are what let a scanner read the code from a distance.
  const modules = code128Modules(data.barcode);
  const widthDots = barcodeModuleWidthDots(modules, data.widthMm || 30);
  const labelDots = Math.round((data.heightMm || 20) * 8);
  const heightDots = Math.max(
    55,
    Math.min(labelDots - 80, Math.round(labelDots * 0.55))
  );
  out.push(...[GS, 0x48, 0x02]);   // GS H 2 : HRI below barcode
  out.push(...[GS, 0x66, 0x01]);   // GS f 1 : HRI font B (smaller)
  out.push(...[GS, 0x68, heightDots]); // GS h : barcode height (dots)
  out.push(...[GS, 0x77, widthDots]);  // GS w : horizontal scale (dots/module)

  // GS k 73 <n> <d1...dn> : CODE128 (length-counted form, no NUL). n must be
  // the number of data bytes; the first two bytes select the code set ({C for
  // digit pairs, {B for text) and the printer adds start/stop + check digit.
  // Using this encoding with a NUL terminator, or without n, corrupts the
  // value on Epson/Xprinter-class firmware.
  const barcodeData = encodeCode128Data(data.barcode);
  out.push(...[GS, 0x6b, 0x49, barcodeData.length]); // GS k 73 n : CODE128
  out.push(...barcodeData);
  out.push(0x0a);                  // advance past the barcode

  if (data.price) out.push(...line(data.price, { center: true, bold: true }));

  // Font A is 12 dots per character, so a 30mm (240 dot) label fits at most 20
  // characters. Longer names are truncated so the last line stays on the label.
  const name = data.productName.length > 20 ? data.productName.slice(0, 19) + '~' : data.productName;
  out.push(...line(name, { center: true, bold: true }));

  // Advance to the next label's gap: after the content (brand line + barcode
  // block, which feeds its own height including HRI + price + name) feed the
  // remaining distance plus ~2mm (16 dots) of gap. No cutter command: the
  // XP-236B has no cutter and a partial cut (GS V 1) is ignored there anyway.
  const contentDots = 24 + heightDots + (data.price ? 24 : 0) + 24;
  const feedDots = Math.min(255, Math.max(8, labelDots - contentDots + 16));
  out.push(...[ESC, 0x4A, feedDots]); // ESC J n : print and feed n dots

  console.log(
    '[BARCODE] native label:',
    JSON.stringify({ barcode: data.barcode, encodedBytes: barcodeData.length, gsW: widthDots, gsH: heightDots, feed: feedDots })
  );

  return new Uint8Array(out);
}

export function buildBarcodeTestBytes(labelSize: { width: number; height: number }): Uint8Array {
  return buildBarcodeLabelBytes({
    productName: 'Test Product',
    sku: 'TEST-001',
    barcode: '4801234567890',
    price: 'Rs. 100.00',
    widthMm: labelSize.width,
    heightMm: labelSize.height,
  });
}

// ---- Web Serial handling -------------------------------------------------
interface PortHandle {
  port: SerialPortLike | null;
  writer: WritableStreamDefaultWriter | null;
}

const portState: Record<PortKey, PortHandle> = {
  receipt: { port: null, writer: null },
  barcode: { port: null, writer: null },
};

const IDENTITY_KEY: Record<PortKey, string> = {
  receipt: 'escpos-port-receipt',
  barcode: 'escpos-port-barcode',
};

interface PortIdentity {
  usbVendorId?: number;
  usbProductId?: number;
}

function getIdentity(port: SerialPortLike): PortIdentity {
  const info = port.getInfo?.() ?? {};
  return { usbVendorId: info.usbVendorId, usbProductId: info.usbProductId };
}

function identityMatches(port: SerialPortLike, saved: PortIdentity | null): boolean {
  if (!saved || saved.usbVendorId == null) return true;
  const info = getIdentity(port);
  return info.usbVendorId === saved.usbVendorId && info.usbProductId === saved.usbProductId;
}

function saveIdentity(key: PortKey, port: SerialPortLike) {
  try {
    localStorage.setItem(IDENTITY_KEY[key], JSON.stringify(getIdentity(port)));
  } catch {
    // ignore storage errors
  }
}

function getSavedIdentity(key: PortKey): PortIdentity | null {
  try {
    const raw = localStorage.getItem(IDENTITY_KEY[key]);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function isPortAssigned(port: SerialPortLike): boolean {
  return Object.values(portState).some((s) => s.port === port && !!s.writer);
}

export function isSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export function isEscPosConnected(key: PortKey = 'receipt'): boolean {
  const s = portState[key];
  return !!s && !!s.port && !!s.writer;
}

async function openPort(key: PortKey, port: SerialPortLike): Promise<boolean> {
  const owner = (Object.entries(portState) as [PortKey, PortHandle][]).find(
    ([k, s]) => s.port === port && k !== key && !!s.writer
  );
  if (owner) return isEscPosConnected(key);
  try {
    if (!port.isOpen) await port.open({ baudRate: 9600 });
    portState[key].port = port;
    portState[key].writer = port.writable?.getWriter() ?? null;
    saveIdentity(key, port);
    return isEscPosConnected(key);
  } catch {
    return false;
  }
}

export async function requestEscPosPort(key: PortKey = 'receipt'): Promise<boolean> {
  if (!isSerialSupported()) return false;
  try {
    const serial = (navigator as unknown as { serial?: { requestPort(): Promise<SerialPortLike> } }).serial;
    if (!serial) return false;
    const nextPort = await serial.requestPort();
    await disconnectEscPosPort(key);
    return openPort(key, nextPort);
  } catch {
    return false;
  }
}

/**
 * Reconnects to a USB thermal printer that was previously authorized by the
 * user (Web Serial permission persists for the origin). Called once on app
 * load so the fast ESC/POS path is ready without another connect prompt.
 * When a USB identity was saved for this role, the matching granted port is
 * opened; otherwise the first granted port that is not already in use is used.
 */
export async function restoreEscPosPort(key: PortKey = 'receipt'): Promise<boolean> {
  if (!isSerialSupported() || isEscPosConnected(key)) return isEscPosConnected(key);
  try {
    const serial = (navigator as unknown as { serial?: { getPorts(): Promise<SerialPortLike[]> } }).serial;
    if (!serial) return false;
    const granted = await serial.getPorts();
    if (granted.length === 0) return false;

    const saved = getSavedIdentity(key);
    const target = saved
      ? granted.find((p) => identityMatches(p, saved) && !isPortAssigned(p))
      : granted.find((p) => !isPortAssigned(p));
    if (!target) return false;
    return openPort(key, target);
  } catch {
    return false;
  }
}

export async function disconnectEscPosPort(key: PortKey = 'receipt'): Promise<void> {
  const s = portState[key];
  if (!s) return;
  try {
    if (s.writer) s.writer.releaseLock();
  } catch {
    // ignore
  }
  try {
    if (s.port && s.port.isOpen) await s.port.close();
  } catch {
    // ignore
  }
  s.port = null;
  s.writer = null;
}

async function writeBytes(bytes: Uint8Array, key: PortKey): Promise<boolean> {
  const s = portState[key];
  if (!s.writer) return false;
  try {
    await s.writer.write(bytes);
    console.log(`[BARCODE] writeBytes key=${key} bytes=${bytes.length}`);
    return true;
  } catch {
    return false;
  }
}

export async function printSaleReceiptEscPos(data: SaleReceiptData, key: PortKey = 'receipt'): Promise<boolean> {
  return writeBytes(buildSaleReceiptBytes(data), key);
}

export async function printTestEscPos(paperWidth: number, key: PortKey = 'receipt'): Promise<boolean> {
  return writeBytes(buildTestReceiptBytes(paperWidth), key);
}

/** Sends just the cash drawer kick command to the receipt printer. */
export async function kickCashDrawer(key: PortKey = 'receipt'): Promise<boolean> {
  return writeBytes(new Uint8Array([...cashDrawerKick]), key);
}

export async function printBarcodeTestEscPos(
  labelSize: { width: number; height: number },
  key: PortKey = 'barcode'
): Promise<boolean> {
  return writeBytes(buildBarcodeTestBytes(labelSize), key);
}

export async function printBarcodeLabelsEscPos(
  labels: BarcodeLabelData[],
  key: PortKey = 'barcode'
): Promise<boolean> {
  const connected = isEscPosConnected(key);
  console.log(`[BARCODE] printBarcodeLabelsEscPos: connected=${connected} labels=${labels.length}`);
  if (!connected) return false;
  for (const label of labels) {
    const copies = Math.max(1, Math.floor(label.quantity || 1));
    for (let i = 0; i < copies; i++) {
      const ok = await writeBytes(buildBarcodeLabelBytes(label), key);
      if (!ok) return false;
    }
  }
  return true;
}
