import type { Return } from '../../types';

export interface SaleReceiptItem {
  quantity: number;
  unitPrice: number;
  originalUnitPrice: number;
  finalUnitPrice: number;
  discountPerUnit: number;
  totalDiscount: number;
  discount: number;
  totalAmount: number;
  product: { id?: string; name: string; sku?: string; unit?: string };
}

export interface SaleReceiptData {
  business: {
    name: string;
    address: string;
    phone: string;
    receiptFooter?: string;
    paperSize?: string;
  };
  sale: {
    id: string;
    invoiceNumber: string;
    subtotal: number;
    discountAmount: number;
    totalAmount: number;
    paidAmount: number;
    changeAmount: number;
    paymentMethod: string;
    status: string;
    createdAt: string;
    customer: { id?: string; name: string; phone?: string } | null;
    user?: { firstName: string; lastName: string };
    items: SaleReceiptItem[];
  };
}

export function getReceiptPaperWidth(data: SaleReceiptData): number {
  const size = Number(data.business?.paperSize);
  return size === 58 || size === 80 ? size : 80;
}

export interface ReceiptBusiness {
  name: string;
  address: string;
  phone: string;
}

export interface ReturnReceiptProps {
  receipt: Return;
  business: ReceiptBusiness;
}

export function formatReceiptCurrency(value: number | undefined | null): string {
  if (value == null || isNaN(value)) return '0.00';
  return value.toFixed(2);
}

export function formatReceiptDateTime(value: string): string {
  return new Date(value).toLocaleString(undefined, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatReceiptDate(value: string): string {
  return new Date(value).toLocaleDateString(undefined, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

export function formatReceiptTime(value: string): string {
  return new Date(value).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
}
