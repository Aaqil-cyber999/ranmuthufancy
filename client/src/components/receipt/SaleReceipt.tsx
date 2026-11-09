import type { SaleReceiptData, SaleReceiptItem } from './receiptTypes';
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
  savingsBoxStyle,
  savingsHeadingStyle,
  savingsAmountStyle,
  savingsSubtitleStyle,
} from './receiptStyles';
import { formatReceiptCurrency, formatReceiptDate, formatReceiptTime, getReceiptPaperWidth } from './receiptTypes';

export function SaleReceipt({ data }: { data: SaleReceiptData }) {
  const sale = data.sale;
  // Existing Total Discount value, reused for the savings callout below the
  // grand total (the old "Total Discount" row is no longer displayed).
  const totalDiscount = sale.discountAmount;
  const paperWidth = getReceiptPaperWidth(data);
  const receiptPaperStyle = { ...paperStyle, width: `${paperWidth}mm` };
  return (
    <div style={receiptPaperStyle}>
      <div style={centerStyle}>
        <div style={shopNameStyle}>{data.business.name}</div>
        {data.business.address && <div style={subStyle}>{data.business.address}</div>}
        {data.business.phone && <div style={subStyle}>☎ {data.business.phone}</div>}
      </div>

      <div style={dividerStyle} />

      <div style={centerStyle}>
        <div style={boldStyle}>INVOICE</div>
      </div>
      <div style={rowStyle}>
        <span style={rowLabelStyle}>Invoice No: {sale.invoiceNumber}</span>
      </div>
      <div style={rowStyle}>
        <span style={rowLabelStyle}>Payment: {sale.paymentMethod}</span>
      </div>
      <div style={rowStyle}>
        <span style={rowLabelStyle}>Date: {formatReceiptDate(sale.createdAt)}</span>
        <span style={rowValueStyle}>Time: {formatReceiptTime(sale.createdAt)}</span>
      </div>
      {sale.customer?.name && (
        <div style={rowStyle}>
          <span style={rowLabelStyle}>Customer: {sale.customer.name}</span>
        </div>
      )}

      <div style={dividerStyle} />

      <table style={tableStyle}>
        <thead>
          <tr>
            <th style={thStyle}>Item</th>
            <th style={thRightStyle}>Qty</th>
            <th style={thRightStyle}>Price</th>
            <th style={thRightStyle}>Disc</th>
            <th style={thRightStyle}>Total</th>
          </tr>
        </thead>
        <tbody>
          {sale.items.map((item, idx) => (
            <SaleReceiptItemRow key={idx} item={item} />
          ))}
        </tbody>
      </table>

      <div>
        <span>No of items: {sale.items.length}</span>
      </div>

      <div style={dividerStyle} />

      <div style={{ ...rowStyle, ...boldStyle }}>
        <span style={rowLabelStyle}>Subtotal</span>
        <span style={rowValueStyle}>{formatReceiptCurrency(sale.subtotal)}</span>
      </div>
      <div style={{ ...rowStyle, ...boldStyle, borderTop: '1px dashed #000000', marginTop: '4px', paddingTop: '4px' }}>
        <span style={rowLabelStyle}>GRAND TOTAL</span>
        <span style={rowValueStyle}>{formatReceiptCurrency(sale.totalAmount)}</span>
      </div>
      <div style={rowStyle}>
        <span style={rowLabelStyle}>Amount Paid</span>
        <span style={rowValueStyle}>{formatReceiptCurrency(sale.paidAmount)}</span>
      </div>
      <div style={rowStyle}>
        <span style={rowLabelStyle}>Change</span>
        <span style={rowValueStyle}>{formatReceiptCurrency(sale.changeAmount)}</span>
      </div>
      {totalDiscount > 0 && (
        <div style={savingsBoxStyle}>
          <div style={savingsHeadingStyle}>YOU SAVED!</div>
          <div style={savingsAmountStyle}>{formatReceiptCurrency(totalDiscount)}</div>
          <div style={savingsSubtitleStyle}>Your savings with us today!</div>
        </div>
      )}

      <div style={dividerStyle} />

      <div style={centerStyle}>
        {(data.business.receiptFooter || 'Thank you for your purchase!').split('\n').map((line, i) => (
          <div key={i}>{line}</div>
        ))}
      </div>
    </div>
  );
}

function SaleReceiptItemRow({ item }: { item: SaleReceiptItem }) {
  return (
    <tr>
      <td style={tdLeftStyle}>{item.product.name}</td>
      <td style={tdCenterStyle}>{item.quantity}</td>
      <td style={tdRightStyle}>{formatReceiptCurrency(item.originalUnitPrice || item.unitPrice)}</td>
      <td style={tdRightStyle}>{item.totalDiscount > 0 ? `-${formatReceiptCurrency(item.totalDiscount)}` : '-'}</td>
      <td style={tdRightStyle}>{formatReceiptCurrency(item.totalAmount)}</td>
    </tr>
  );
}
