import type { ReturnReceiptProps } from './receiptTypes';
import {
  paperStyle,
  centerStyle,
  boldStyle,
  shopNameStyle,
  subStyle,
  dividerStyle,
  rowStyle,
  rowLabelStyle,
  rowValueStyle,
  tableStyle,
  thStyle,
  thRightStyle,
  tdLeftStyle,
  tdCenterStyle,
  tdRightStyle,
} from './receiptStyles';
import { formatReceiptCurrency, formatReceiptDateTime } from './receiptTypes';

export function ReturnReceipt({ receipt, business }: ReturnReceiptProps) {
  const originalInvoice = receipt.sale?.invoiceNumber || 'Manual Return';
  const cashier = receipt.user ? `${receipt.user.firstName} ${receipt.user.lastName}` : '';
  return (
    <div style={paperStyle}>
      <div style={centerStyle}>
        <div style={shopNameStyle}>{business.name}</div>
        {business.address && <div style={subStyle}>{business.address}</div>}
        {business.phone && <div style={subStyle}>☎ {business.phone}</div>}
      </div>

      <div style={dividerStyle} />

      <div style={centerStyle}>
        <div style={boldStyle}>RETURN RECEIPT</div>
        <div style={subStyle}>{receipt.returnNumber}</div>
        <div style={subStyle}>Original Invoice: {originalInvoice}</div>
        {cashier && <div style={subStyle}>Cashier: {cashier}</div>}
        <div style={subStyle}>{formatReceiptDateTime(receipt.createdAt)}</div>
      </div>

      <div style={dividerStyle} />

      <table style={tableStyle}>
        <thead>
          <tr>
            <th style={thStyle}>Item</th>
            <th style={thRightStyle}>Qty</th>
            <th style={thRightStyle}>Price</th>
            <th style={thRightStyle}>Disc</th>
            <th style={thRightStyle}>Refund</th>
          </tr>
        </thead>
        <tbody>
          {receipt.items.map((item, idx) => {
            const refundPerUnit = item.quantity > 0 ? item.refundAmount / item.quantity : item.unitPrice;
            return (
              <tr key={idx}>
                <td style={tdLeftStyle}>
                  {item.product?.name || 'Product'}
                  {item.reason && <div style={subStyle}>Reason: {item.reason}</div>}
                  <div style={subStyle}>{item.restock ? 'Returned to Stock' : 'Damaged Inventory'}</div>
                </td>
                <td style={tdCenterStyle}>{item.quantity}</td>
                <td style={tdRightStyle}>{formatReceiptCurrency(refundPerUnit)}</td>
                <td style={tdRightStyle}>{item.totalDiscount > 0 ? `-${formatReceiptCurrency(item.totalDiscount)}` : '-'}</td>
                <td style={{ ...tdRightStyle, ...boldStyle }}>{formatReceiptCurrency(item.refundAmount || item.totalAmount)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div style={dividerStyle} />

      <div style={{ ...rowStyle, ...boldStyle, borderTop: '1px dashed #000000', marginTop: '4px', paddingTop: '4px' }}>
        <span style={rowLabelStyle}>TOTAL REFUND</span>
        <span style={rowValueStyle}>{formatReceiptCurrency(receipt.totalAmount)}</span>
      </div>
      <div style={rowStyle}>
        <span style={rowLabelStyle}>Refund Method</span>
        <span style={rowValueStyle}>{receipt.refundMethod}</span>
      </div>

      <div style={dividerStyle} />

      <div style={centerStyle}>Thank you for your purchase!</div>
    </div>
  );
}
