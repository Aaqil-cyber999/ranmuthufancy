import { paperStyle, centerStyle, boldStyle, shopNameStyle, dividerStyle } from './receiptStyles';
import { formatReceiptDate, formatReceiptTime } from './receiptTypes';

/** Minimal receipt used for "Test Print" in Settings (browser print mode). */
export function TestReceipt({ paperWidth = 80, businessName }: { paperWidth?: number; businessName?: string }) {
  return (
    <div style={{ ...paperStyle, width: `${paperWidth}mm` }}>
      <div style={centerStyle}>
        <div style={shopNameStyle}>{businessName || 'POS System'}</div>
        <div style={{ fontSize: '11px', textAlign: 'center' }}>Printer Test</div>
      </div>

      <div style={dividerStyle} />

      <div style={centerStyle}>
        <div style={boldStyle}>TEST RECEIPT</div>
        <div style={{ fontSize: '11px', textAlign: 'center' }}>
          If you can read this, your thermal printer is working correctly.
        </div>
      </div>

      <div style={dividerStyle} />

      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
        <span>Paper width</span>
        <span>{paperWidth}mm</span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
        <span>Date</span>
        <span>{formatReceiptDate(new Date().toISOString())}</span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
        <span>Time</span>
        <span>{formatReceiptTime(new Date().toISOString())}</span>
      </div>

      <div style={dividerStyle} />

      <div style={centerStyle}>Thank you for using QuickBill!</div>
    </div>
  );
}
