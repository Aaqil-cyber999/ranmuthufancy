import QRCode from 'qrcode';

export const generateBarcodeString = (): string => {
  // Short numeric product ID (6 digits). CODE128 auto-selects subset C for
  // digit pairs, so 6 digits encode in only ~68 modules — roughly half of a
  // 13-digit EAN (123 modules) and a third of the old 15-digit auto value
  // (134 modules). On a 30mm label that lets each module print at 2-3 dots
  // (0.25-0.375mm) instead of 1 dot, which scanners read far more reliably.
  return String(Math.floor(100000 + Math.random() * 900000));
};

/**
 * Generates a short barcode that does not collide with any existing product
 * barcode. `isTaken` should query the database for the candidate value. With
 * a 900k value space this almost always succeeds on the first try.
 */
export const generateUniqueBarcodeString = async (
  isTaken: (value: string) => Promise<boolean>
): Promise<string> => {
  for (let i = 0; i < 25; i++) {
    const candidate = generateBarcodeString();
    if (!(await isTaken(candidate))) return candidate;
  }
  throw new Error('Could not generate a unique barcode');
};

// Simple Code128 barcode SVG generator (pure JS, no native deps)
const CODE128_PATTERNS: Record<string, number[]> = {
  ' ': [2, 1, 2, 2, 2, 2], '!': [2, 2, 2, 1, 2, 2], '"': [2, 2, 2, 2, 2, 1],
  '#': [1, 2, 1, 2, 2, 3], '$': [1, 2, 1, 3, 2, 2], '%': [1, 3, 1, 2, 2, 2],
  '&': [1, 2, 2, 2, 1, 3], "'": [1, 2, 2, 3, 1, 2], '(': [1, 3, 2, 2, 1, 2],
  ')': [2, 2, 1, 2, 1, 3], '*': [2, 2, 1, 3, 1, 2], '+': [2, 3, 1, 2, 1, 2],
  ',': [1, 1, 2, 2, 3, 2], '-': [1, 2, 2, 1, 3, 2], '.': [1, 2, 2, 2, 3, 1],
  '/': [1, 1, 3, 2, 2, 2], '0': [1, 2, 3, 1, 2, 2], '1': [1, 2, 3, 2, 2, 1],
  '2': [2, 2, 3, 2, 1, 1], '3': [2, 2, 1, 1, 3, 2], '4': [2, 2, 1, 2, 3, 1],
  '5': [2, 1, 3, 2, 1, 2], '6': [2, 2, 3, 1, 1, 2], '7': [3, 1, 2, 1, 3, 1],
  '8': [3, 1, 1, 2, 2, 2], '9': [3, 2, 1, 1, 2, 2], ':': [3, 2, 1, 2, 2, 1],
  ';': [3, 1, 2, 2, 1, 2], '<': [3, 2, 2, 1, 1, 2], '=': [3, 2, 2, 2, 1, 1],
  '>': [2, 1, 2, 1, 2, 3], '?': [2, 1, 2, 3, 2, 1], '@': [2, 3, 2, 1, 2, 1],
  'A': [1, 1, 1, 3, 2, 3], 'B': [1, 3, 1, 1, 2, 3], 'C': [1, 3, 1, 3, 2, 1],
  'D': [1, 1, 2, 3, 1, 3], 'E': [1, 3, 2, 1, 1, 3], 'F': [1, 3, 2, 3, 1, 1],
  'G': [2, 1, 1, 3, 1, 3], 'H': [2, 3, 1, 1, 1, 3], 'I': [2, 3, 1, 3, 1, 1],
  'J': [1, 1, 2, 1, 3, 3], 'K': [1, 1, 2, 3, 3, 1], 'L': [1, 3, 2, 1, 3, 1],
  'M': [1, 1, 3, 1, 2, 3], 'N': [1, 1, 3, 3, 2, 1], 'O': [1, 3, 3, 1, 2, 1],
  'P': [3, 1, 3, 1, 2, 1], 'Q': [2, 1, 1, 3, 3, 1], 'R': [2, 3, 1, 1, 3, 1],
  'S': [2, 1, 3, 1, 1, 3], 'T': [2, 1, 3, 3, 1, 1], 'U': [2, 1, 3, 1, 3, 1],
  'V': [3, 1, 1, 1, 2, 3], 'W': [3, 1, 1, 3, 2, 1], 'X': [3, 3, 1, 1, 2, 1],
  'Y': [3, 1, 2, 1, 1, 3], 'Z': [3, 1, 2, 3, 1, 1], '[': [3, 3, 2, 1, 1, 1],
  '\\': [3, 1, 4, 1, 1, 1], ']': [2, 2, 1, 4, 1, 1], '^': [4, 3, 1, 1, 1, 1],
  '_': [1, 1, 1, 2, 2, 4], '`': [1, 1, 1, 4, 2, 2], 'a': [1, 2, 1, 1, 2, 4],
  'b': [1, 2, 1, 4, 2, 1], 'c': [1, 4, 1, 1, 2, 2], 'd': [1, 4, 1, 2, 2, 1],
  'e': [1, 1, 2, 2, 1, 4], 'f': [1, 1, 2, 4, 1, 2], 'g': [1, 2, 2, 1, 1, 4],
  'h': [1, 2, 2, 4, 1, 1], 'i': [1, 4, 2, 1, 1, 2], 'j': [1, 4, 2, 2, 1, 1],
  'k': [2, 4, 1, 2, 1, 1], 'l': [2, 2, 1, 1, 1, 4], 'm': [4, 1, 3, 1, 1, 1],
  'n': [2, 4, 1, 1, 1, 2], 'o': [1, 3, 4, 1, 1, 1], 'p': [1, 1, 1, 2, 4, 2],
  'q': [1, 2, 1, 1, 4, 2], 'r': [1, 2, 1, 2, 4, 1], 's': [1, 1, 4, 2, 1, 2],
  't': [1, 2, 4, 1, 1, 2], 'u': [1, 2, 4, 2, 1, 1], 'v': [4, 1, 1, 2, 1, 2],
  'w': [4, 2, 1, 1, 1, 2], 'x': [4, 2, 1, 2, 1, 1], 'y': [2, 1, 2, 1, 4, 1],
  'z': [2, 1, 4, 1, 2, 1], '{': [4, 1, 2, 1, 2, 1], '|': [1, 1, 1, 1, 4, 3],
  '}': [1, 1, 1, 3, 4, 1], '~': [1, 3, 1, 1, 4, 1], '\x00': [1, 1, 4, 1, 1, 3],
};

const START_CODE_B = 104;
const STOP_PATTERN = [2, 3, 3, 1, 1, 1, 2];

function getChecksum(data: string): number {
  let sum = START_CODE_B;
  for (let i = 0; i < data.length; i++) {
    const charCode = data.charCodeAt(i) - 32;
    sum += charCode * (i + 1);
  }
  return sum % 103;
}

export const generateBarcodeSVG = (data: string, options?: {
  width?: number;
  height?: number;
  fontSize?: number;
  showText?: boolean;
}): string => {
  const barWidth = options?.width || 2;
  const barHeight = options?.height || 60;
  const fontSize = options?.fontSize || 12;
  const showText = options?.showText !== false;

  const startPattern = [1, 1, 1, 3, 1, 1, 2]; // START B
  const dataPatterns: number[] = [];

  for (const char of data.toUpperCase()) {
    const pattern = CODE128_PATTERNS[char];
    if (pattern) {
      dataPatterns.push(...pattern);
    }
  }

  const checksumValue = getChecksum(data.toUpperCase());
  const checksumPattern = CODE128_PATTERNS[String.fromCharCode(checksumValue + 32)] || [2, 1, 1, 2, 3, 2];
  const allPatterns = [...startPattern, ...dataPatterns, ...checksumPattern, ...STOP_PATTERN];

  const totalBars = allPatterns.reduce((a, b) => a + b, 0);
  const svgWidth = totalBars * barWidth + 20;
  const textHeight = showText ? fontSize + 10 : 0;
  const svgHeight = barHeight + textHeight + 10;

  let bars = '';
  let x = 10;
  let isBar = true;

  for (const width of allPatterns) {
    if (isBar) {
      bars += `<rect x="${x}" y="5" width="${width * barWidth}" height="${barHeight}" fill="black"/>`;
    }
    x += width * barWidth;
    isBar = !isBar;
  }

  const text = showText
    ? `<text x="${svgWidth / 2}" y="${barHeight + fontSize + 10}" text-anchor="middle" font-size="${fontSize}" font-family="monospace">${data}</text>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${svgWidth}" height="${svgHeight}" viewBox="0 0 ${svgWidth} ${svgHeight}">${bars}${text}</svg>`;
};

export const generateBarcodeBuffer = async (barcode: string, options?: {
  width?: number;
  height?: number;
  fontSize?: number;
}): Promise<Buffer> => {
  const svg = generateBarcodeSVG(barcode, options);
  return Buffer.from(svg, 'utf-8');
};

export const generateQRBuffer = async (data: string): Promise<Buffer> => {
  return QRCode.toBuffer(data, { type: 'png', width: 256, margin: 2 });
};

export const generateQRDataUrl = async (data: string): Promise<string> => {
  return QRCode.toDataURL(data, { width: 256, margin: 2 });
};
