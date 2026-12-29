/**
 * Crisp 5x7 integer pixel font for HP badges, damage forecast pills, and floating numbers.
 * Uses only palette.json colors with 1px ink outline.
 */

const GLYPHS: Readonly<Record<string, readonly string[] | undefined>> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '%': ['11001', '11010', '00100', '00100', '01011', '10011', '00000'],
};

export function measurePixelText(
  text: string,
  pxSize: number
): { readonly width: number; readonly height: number } {
  const chars = text.length;
  if (chars === 0) return { width: 0, height: 0 };
  return {
    width: (chars * 6 - 1) * pxSize,
    height: 7 * pxSize,
  };
}

export function drawPixelText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  pxSize: number,
  fill: string,
  outline = '#1B1E2E'
): void {
  const ox = Math.round(x);
  const oy = Math.round(y);
  const offsets: readonly (readonly [number, number])[] = [
    [-pxSize, 0],
    [pxSize, 0],
    [0, -pxSize],
    [0, pxSize],
  ];

  // Outline pass
  ctx.fillStyle = outline;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i] ?? '';
    const glyph = GLYPHS[ch];
    if (!glyph) continue;
    const gx = ox + i * 6 * pxSize;
    for (let row = 0; row < glyph.length; row += 1) {
      const line = glyph[row] ?? '';
      for (let col = 0; col < line.length; col += 1) {
        if (line[col] !== '1') continue;
        for (const [dx, dy] of offsets) {
          ctx.fillRect(gx + col * pxSize + dx, oy + row * pxSize + dy, pxSize, pxSize);
        }
      }
    }
  }

  // Fill pass
  ctx.fillStyle = fill;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i] ?? '';
    const glyph = GLYPHS[ch];
    if (!glyph) continue;
    const gx = ox + i * 6 * pxSize;
    for (let row = 0; row < glyph.length; row += 1) {
      const line = glyph[row] ?? '';
      for (let col = 0; col < line.length; col += 1) {
        if (line[col] !== '1') continue;
        ctx.fillRect(gx + col * pxSize, oy + row * pxSize, pxSize, pxSize);
      }
    }
  }
}
