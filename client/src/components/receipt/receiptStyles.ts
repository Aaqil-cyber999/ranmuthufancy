import type { CSSProperties } from 'react';

/** Thermal receipt paper width in millimeters. Change to 58 for 58mm printers. */
export const RECEIPT_WIDTH_MM = 80;

export const paperStyle: CSSProperties = {
  width: `${RECEIPT_WIDTH_MM}mm`,
  margin: '0 auto',
  padding: '10px 8px',
  boxSizing: 'border-box',
  backgroundColor: '#ffffff',
  color: '#000000',
  fontFamily: '"Arial", "Helvetica Neue", "Helvetica", sans-serif',
  fontSize: '16px',
  lineHeight: '1.5',
  fontVariantNumeric: 'tabular-nums',
  textRendering: 'geometricPrecision',
  WebkitPrintColorAdjust: 'exact',
  printColorAdjust: 'exact',
};

export const centerStyle: CSSProperties = { textAlign: 'center' };

export const boldStyle: CSSProperties = { fontWeight: 'bold', fontSize: '15px' };

export const shopNameStyle: CSSProperties = {
  fontFamily: '"Arial Black", "Helvetica Neue", Arial, sans-serif',
  fontWeight: 'bold',
  fontSize: '19px',
  textAlign: 'center',
  textTransform: 'uppercase',
  letterSpacing: '1px',
};

export const subStyle: CSSProperties = {
  fontSize: '11px',
  textAlign: 'center',
};

export const dividerStyle: CSSProperties = {
  borderTop: '1px dashed #000000',
  margin: '8px 0',
};

export const rowStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
};

/** Left side of a receipt info row — shrinks/ellipsis instead of wrapping
 *  so the right (value) column never gets pushed down or misaligned. */
export const rowLabelStyle: CSSProperties = {
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};

/** Right side of a receipt info row — pinned to the right edge. */
export const rowValueStyle: CSSProperties = {
  whiteSpace: 'nowrap',
  marginLeft: '4px',
  flexShrink: 0,
};

export const tableStyle: CSSProperties = {
  width: '100%',
  borderCollapse: 'collapse',
  fontSize: '15px',
};

export const thStyle: CSSProperties = {
  textAlign: 'left',
  padding: '2px 2px',
  borderBottom: '1px dashed #000000',
};

export const thRightStyle: CSSProperties = {
  textAlign: 'right',
  padding: '2px 2px',
  borderBottom: '1px dashed #000000',
};

export const tdStyle: CSSProperties = {
  padding: '2px 2px',
  verticalAlign: 'top',
};

export const tdLeftStyle: CSSProperties = { ...tdStyle, textAlign: 'left' };

export const tdCenterStyle: CSSProperties = { ...tdStyle, textAlign: 'center', whiteSpace: 'nowrap' };

export const tdRightStyle: CSSProperties = { ...tdStyle, textAlign: 'right', whiteSpace: 'nowrap' };

/** Double-border savings callout printed below the grand total. Monochrome
 *  and compact so it stays crisp on 80mm/58mm thermal paper. */
export const savingsBoxStyle: CSSProperties = {
  border: '4px double #000000',
  padding: '8px 6px',
  marginTop: '8px',
  textAlign: 'center',
};

export const savingsHeadingStyle: CSSProperties = {
  fontFamily: '"Arial Black", "Helvetica Neue", Arial, sans-serif',
  fontSize: '20px',
  fontWeight: 900,
  lineHeight: '1.15',
  letterSpacing: '1px',
  textTransform: 'uppercase',
};

export const savingsAmountStyle: CSSProperties = {
  fontFamily: '"Arial Black", "Helvetica Neue", Arial, sans-serif',
  fontSize: '24px',
  fontWeight: 900,
  lineHeight: '1.2',
  marginTop: '2px',
};

export const savingsSubtitleStyle: CSSProperties = {
  fontSize: '11px',
  lineHeight: '1.3',
  marginTop: '2px',
};
