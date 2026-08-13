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
    bytes.push(code > 0xff ? 63 : code);
  }
  return bytes;
}

// ---- low level line helpers ----------------------------------------------
function line(text: string, opts: { center?: boolean; right?: boolean; bold?: boolean } = {}): number[] {
  const out: number[] = [];
  if (opts.center) out.push(...alignCenter);
  else if (opts.right) out.push(...alignRight);
  else out.push(...alignLeft);
  out.push(...(opts.bold ? boldOn : []));
  out.push(...encodeText(text));
  out.push(...(opts.bold ? boldOff : []));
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

  out.push(...line(`Item${' '.repeat(cols - 20)}Qty  Price    Total`));
  for (const item of sale.items) {
    out.push(...itemRow(
      item.product.name,
      item.quantity,
      fmt(item.originalUnitPrice || item.unitPrice),
      fmt(item.totalAmount),
      cols
    ));
  }
  out.push(...line(`Number of Items: ${sale.items.reduce((sum, i) => sum + i.quantity, 0)}`));
  out.push(...divider(cols));

  out.push(...twoCol('Subtotal', fmt(sale.subtotal), cols));
  out.push(...twoCol('Total Discount', `-${fmt(sale.discountAmount)}`, cols));
  out.push(...line(`GRAND TOTAL${' '.repeat(Math.max(0, cols - 11 - fmt(sale.totalAmount).length))}${fmt(sale.totalAmount)}`, { bold: true }));
  out.push(...twoCol('Amount Paid', fmt(sale.paidAmount), cols));
  out.push(...twoCol('Change', fmt(sale.changeAmount), cols));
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
 * Builds one barcode label as raw ESC/POS. The barcode itself is printed with
 * the printer's native CODE128 command (GS k), so there is no image rendering
 * or pixel scaling — the printer generates crisp, scanner-friendly bars.
 */
export function buildBarcodeLabelBytes(data: BarcodeLabelData): Uint8Array {
  const out: number[] = [...init];
  out.push(...alignCenter);

  const name = data.productName.length > 24 ? data.productName.slice(0, 23) + '~' : data.productName;
  out.push(...line(name, { center: true, bold: true }));

  if (data.price) out.push(...line(data.price, { center: true, bold: true }));

  // Native CODE128 barcode with the human-readable value printed below it.
  const heightDots = Math.max(80, Math.min(180, Math.round((data.heightMm || 30) * 6)));
  out.push(...[GS, 0x48, 0x02]);   // GS H 2 : HRI below barcode
  out.push(...[GS, 0x66, 0x01]);   // GS f 1 : HRI font B (smaller)
  out.push(...[GS, 0x68, heightDots]); // GS h : barcode height (dots)
  out.push(...[GS, 0x77, 0x03]);   // GS w : horizontal scale
  out.push(...[GS, 0x6b, 0x4a]);   // GS k 74 : CODE128, HRI printed
  out.push(...encodeText(data.barcode));
  out.push(0x00);                  // NUL terminator for GS k data
  out.push(0x0a);                  // advance past the barcode

  if (data.sku) out.push(...line(data.sku, { center: true }));

  // Feed roughly the label height so the next label starts at the gap, then a
  // partial cut (ignored by printers without a cutter).
  const feedDots = Math.min(255, Math.max(1, Math.round((data.heightMm || 30) * 8 * 0.7)));
  out.push(...[ESC, 0x4a, feedDots]); // ESC J n : print and feed n dots
  out.push(...[GS, 0x56, 0x01]);      // GS V 1 : partial cut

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
  if (!isEscPosConnected(key)) return false;
  for (const label of labels) {
    const copies = Math.max(1, Math.floor(label.quantity || 1));
    for (let i = 0; i < copies; i++) {
      const ok = await writeBytes(buildBarcodeLabelBytes(label), key);
      if (!ok) return false;
    }
  }
  return true;
}
