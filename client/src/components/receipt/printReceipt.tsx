import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { ReactNode } from 'react';

const buildPrintCss = (widthMM: number) => `
  * { margin: 0; padding: 0; box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; color-adjust: exact; }
  @page { size: ${widthMM}mm auto; margin: 0; }
  html, body { width: ${widthMM}mm; background: #ffffff; color: #000000; -webkit-print-color-adjust: exact; print-color-adjust: exact; color-adjust: exact; }
`;

let printBusy = false;

/**
 * Prints the exact same receipt component shown on screen using a hidden
 * iframe. This is the fastest reliable browser path to a thermal printer:
 * no popup window, no screenshot, no image rendering — the receipt is
 * printed as plain HTML at the configured paper width.
 */
export function printReceipt(node: ReactNode, options?: { title?: string; paperWidth?: number }) {
  if (printBusy) return;
  printBusy = true;

  const paperWidth = options?.paperWidth && options.paperWidth > 0 ? options.paperWidth : 80;
  const title = options?.title || 'Receipt';

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  // Must stay rendered (no display:none / visibility:hidden) or the browser
  // prints a blank page; off-screen positioning keeps it invisible on screen.
  iframe.style.cssText =
    `position: fixed; left: -9999px; top: 0; width: ${paperWidth}mm; height: 150px; border: 0; ` +
    'background: #ffffff; pointer-events: none;';
  document.body.appendChild(iframe);

  const win = iframe.contentWindow;
  if (!win) {
    iframe.remove();
    printBusy = false;
    return;
  }

  const doc = win.document;
  doc.open();
  doc.write(
    `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title>` +
      `<style>${buildPrintCss(paperWidth)}</style></head>` +
      '<body><div id="receipt-root"></div></body></html>'
  );
  doc.close();

  const mount = doc.getElementById('receipt-root');
  if (!mount) {
    iframe.remove();
    printBusy = false;
    return;
  }

  let finished = false;
  let root: ReturnType<typeof createRoot> | undefined;
  const finish = () => {
    if (finished) return;
    finished = true;
    try {
      root?.unmount();
    } catch {
      // ignore
    }
    iframe.remove();
    printBusy = false;
  };

  try {
    root = createRoot(mount);
    // flushSync guarantees the receipt is in the DOM before win.print() is
    // called, so the print preview is never blank.
    flushSync(() => {
      root?.render(node);
    });
  } catch {
    finish();
    return;
  }

  win.onafterprint = finish;

  // One animation frame gives the browser time to lay out the receipt before
  // printing. This keeps the Complete Sale -> printer path as close to instant
  // as the browser allows (no image rendering, no popup, no screenshots).
  requestAnimationFrame(() => {
    try {
      win.focus();
      win.print();
    } catch {
      finish();
    }
    // Safety net for browsers that do not fire onafterprint.
    setTimeout(finish, 5000);
  });
}
