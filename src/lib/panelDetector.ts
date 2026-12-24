import { ComicPanel, PanelGridPreset, ReadingDirection } from '../types/comic';

export interface ContentBox {
  x: number; // % 0..100
  y: number; // % 0..100
  w: number; // % 0..100
  h: number; // % 0..100
}

export interface PagePanelAnalysis {
  naturalWidth: number;
  naturalHeight: number;
  aspectRatio: number; // width / height
  contentBox: ContentBox;
  panels: ComicPanel[];
  detected: boolean;
}

const analysisCache = new Map<string, PagePanelAnalysis>();

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function colorDist(
  r: number,
  g: number,
  b: number,
  br: number,
  bg: number,
  bb: number,
): number {
  const dr = r - br;
  const dg = g - bg;
  const db = b - bb;
  return Math.abs(dr) + Math.abs(dg) + Math.abs(db);
}

/**
 * Samples the 4 outer edge bands to determine the page's margin/gutter background color.
 * Scanned Indian comics almost always have bright white or cream outer borders.
 */
function sampleBackgroundColor(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): [number, number, number] {
  const samples: [number, number, number][] = [];
  const stepX = Math.max(1, Math.floor(width / 32));
  const stepY = Math.max(1, Math.floor(height / 32));

  const pushPx = (x: number, y: number) => {
    const idx = (y * width + x) * 4;
    samples.push([data[idx], data[idx + 1], data[idx + 2]]);
  };

  for (let x = 0; x < width; x += stepX) {
    pushPx(x, 0);
    pushPx(x, Math.min(height - 1, 1));
    pushPx(x, height - 1);
    pushPx(x, Math.max(0, height - 2));
  }
  for (let y = 0; y < height; y += stepY) {
    pushPx(0, y);
    pushPx(Math.min(width - 1, 1), y);
    pushPx(width - 1, y);
    pushPx(Math.max(0, width - 2), y);
  }

  // Use median brightness of edge samples so a few stray ink pixels don't skew it
  const sortedR = samples.map((s) => s[0]).sort((a, b) => a - b);
  const sortedG = samples.map((s) => s[1]).sort((a, b) => a - b);
  const sortedB = samples.map((s) => s[2]).sort((a, b) => a - b);
  const mid = Math.floor(samples.length / 2);
  return [sortedR[mid] ?? 255, sortedG[mid] ?? 255, sortedB[mid] ?? 255];
}

/**
 * Generates a neat grid strictly INSIDE the detected artwork bounding box
 * (never over blank outer page borders/margins) with subtle overlap so edge speech
 * bubbles aren't clipped off.
 */
export function generateTrimmedGridPanels(
  contentBox: ContentBox,
  preset: PanelGridPreset,
  direction: ReadingDirection = 'ltr',
): ComicPanel[] {
  if (preset === '1x1') {
    return [
      {
        id: 'full-artwork',
        label: 'Full Page',
        x: contentBox.x,
        y: contentBox.y,
        w: contentBox.w,
        h: contentBox.h,
      },
    ];
  }

  const [cols, rows] = preset === '2x2' ? [2, 2] : preset === '2x3' ? [2, 3] : [3, 2];
  const overlapX = contentBox.w * 0.025;
  const overlapY = contentBox.h * 0.025;
  const cellW = contentBox.w / cols;
  const cellH = contentBox.h / rows;

  const panels: ComicPanel[] = [];
  let index = 1;

  for (let r = 0; r < rows; r += 1) {
    for (let cStep = 0; cStep < cols; cStep += 1) {
      const c = direction === 'rtl' ? cols - 1 - cStep : cStep;
      const x0 = Math.max(contentBox.x, contentBox.x + c * cellW - overlapX);
      const y0 = Math.max(contentBox.y, contentBox.y + r * cellH - overlapY);
      const x1 = Math.min(contentBox.x + contentBox.w, contentBox.x + (c + 1) * cellW + overlapX);
      const y1 = Math.min(contentBox.y + contentBox.h, contentBox.y + (r + 1) * cellH + overlapY);

      panels.push({
        id: `trim-grid-${preset}-${r}-${c}`,
        label: `Section ${index}`,
        x: x0,
        y: y0,
        w: Math.max(8, x1 - x0),
        h: Math.max(8, y1 - y0),
      });
      index += 1;
    }
  }

  return panels;
}

interface PxRect {
  x0: number;
  y0: number;
  x1: number; // exclusive
  y1: number; // exclusive
}

function trimRect(
  isInk: Uint8Array,
  width: number,
  rect: PxRect,
  minDensityRatio: number,
): PxRect | null {
  let { x0, y0, x1, y1 } = rect;
  const w = x1 - x0;
  const h = y1 - y0;
  if (w < 4 || h < 4) return null;

  const rowMin = Math.max(2, Math.floor(w * minDensityRatio));
  const colMin = Math.max(2, Math.floor(h * minDensityRatio));

  const rowCount = (y: number) => {
    let count = 0;
    const base = y * width;
    for (let x = x0; x < x1; x += 1) count += isInk[base + x];
    return count;
  };
  const colCount = (x: number) => {
    let count = 0;
    for (let y = y0; y < y1; y += 1) count += isInk[y * width + x];
    return count;
  };

  while (y0 < y1 && rowCount(y0) < rowMin) y0 += 1;
  while (y1 > y0 && rowCount(y1 - 1) < rowMin) y1 -= 1;
  if (y1 - y0 < 8) return null;

  while (x0 < x1 && colCount(x0) < colMin) x0 += 1;
  while (x1 > x0 && colCount(x1 - 1) < colMin) x1 -= 1;
  if (x1 - x0 < 8) return null;

  return { x0, y0, x1, y1 };
}

/**
 * Finds contiguous horizontal or vertical bands that are almost entirely background (gutters).
 */
function findGutterSplits(
  isInk: Uint8Array,
  width: number,
  rect: PxRect,
  axis: 'horizontal' | 'vertical',
): PxRect[] {
  const start = axis === 'horizontal' ? rect.y0 : rect.x0;
  const end = axis === 'horizontal' ? rect.y1 : rect.x1;
  const span = axis === 'horizontal' ? rect.x1 - rect.x0 : rect.y1 - rect.y0;
  const length = end - start;

  // A gutter row/col has almost zero non-background ink pixels
  const maxInkPerLine = Math.max(1, Math.floor(span * 0.032));
  const minGutterThickness = Math.max(2, Math.floor(length * 0.01));
  const minSliceSize = Math.max(16, Math.floor(length * 0.14));

  const isEmpty = (pos: number) => {
    let ink = 0;
    if (axis === 'horizontal') {
      const base = pos * width;
      for (let x = rect.x0; x < rect.x1; x += 1) {
        ink += isInk[base + x];
        if (ink > maxInkPerLine) return false;
      }
    } else {
      for (let y = rect.y0; y < rect.y1; y += 1) {
        ink += isInk[y * width + pos];
        if (ink > maxInkPerLine) return false;
      }
    }
    return true;
  };

  const slices: PxRect[] = [];
  let cursor = start;
  let pos = start;

  while (pos < end) {
    if (!isEmpty(pos)) {
      pos += 1;
      continue;
    }
    let gapEnd = pos;
    while (gapEnd < end && isEmpty(gapEnd)) gapEnd += 1;
    const gapSize = gapEnd - pos;

    if (gapSize >= minGutterThickness && pos - cursor >= minSliceSize) {
      const slice: PxRect =
        axis === 'horizontal'
          ? { x0: rect.x0, y0: cursor, x1: rect.x1, y1: pos }
          : { x0: cursor, y0: rect.y0, x1: pos, y1: rect.y1 };
      slices.push(slice);
      cursor = gapEnd;
    }
    pos = gapEnd;
  }

  if (end - cursor >= minSliceSize && slices.length > 0) {
    const tail: PxRect =
      axis === 'horizontal'
        ? { x0: rect.x0, y0: cursor, x1: rect.x1, y1: end }
        : { x0: cursor, y0: rect.y0, x1: end, y1: rect.y1 };
    slices.push(tail);
  }

  return slices.length >= 2 ? slices : [rect];
}

function loadImgForAnalysis(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = src;
  });
}

function analyzeImagePixels(
  img: HTMLImageElement,
  direction: ReadingDirection,
  fallbackGrid: PanelGridPreset,
): PagePanelAnalysis {
  const naturalWidth = img.naturalWidth || 900;
  const naturalHeight = img.naturalHeight || 1200;
  const aspectRatio = naturalWidth / Math.max(1, naturalHeight);

  const defaultContent: ContentBox = { x: 0, y: 0, w: 100, h: 100 };

  const sampleW = 240;
  const sampleH = Math.max(120, Math.round(sampleW / Math.max(0.35, Math.min(2.5, aspectRatio))));
  const canvas = document.createElement('canvas');
  canvas.width = sampleW;
  canvas.height = sampleH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return {
      naturalWidth,
      naturalHeight,
      aspectRatio,
      contentBox: defaultContent,
      panels: generateTrimmedGridPanels(defaultContent, fallbackGrid, direction),
      detected: false,
    };
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, sampleW, sampleH);
  ctx.drawImage(img, 0, 0, sampleW, sampleH);

  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, sampleW, sampleH).data;
  } catch {
    canvas.width = 0;
    canvas.height = 0;
    return {
      naturalWidth,
      naturalHeight,
      aspectRatio,
      contentBox: defaultContent,
      panels: generateTrimmedGridPanels(defaultContent, fallbackGrid, direction),
      detected: false,
    };
  }

  const [bgR, bgG, bgB] = sampleBackgroundColor(data, sampleW, sampleH);
  const bgLuma = (bgR + bgG + bgB) / 3;
  const threshold = bgLuma > 215 ? 42 : 34;

  // Build binary ink mask (1 = artwork/border pixel, 0 = page margin/gutter pixel)
  const isInk = new Uint8Array(sampleW * sampleH);
  let totalInk = 0;
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const diff = colorDist(r, g, b, bgR, bgG, bgB);
    // Treat very pale pixels close to white background as gutter/margin
    const isNearBg = diff < threshold;
    if (!isNearBg) {
      isInk[p] = 1;
      totalInk += 1;
    }
  }

  canvas.width = 0;
  canvas.height = 0;

  const inkFraction = totalInk / Math.max(1, sampleW * sampleH);

  // Full-bleed / dark-background pages (e.g., Nagayan) have very little outer light margin
  const fullRect: PxRect = { x0: 0, y0: 0, x1: sampleW, y1: sampleH };
  const trimmedPage =
    inkFraction > 0.94 || bgLuma < 185
      ? fullRect
      : trimRect(isInk, sampleW, fullRect, 0.045) ?? fullRect;

  // If the bottom edge has a tiny isolated page-number strip separated by white space, drop it
  const initialRows = findGutterSplits(isInk, sampleW, trimmedPage, 'horizontal');
  let artworkRect = trimmedPage;
  if (initialRows.length >= 2) {
    const keptRows = initialRows.filter((r) => {
      const hFrac = (r.y1 - r.y0) / Math.max(1, sampleH);
      return hFrac >= 0.09;
    });
    if (keptRows.length > 0) {
      artworkRect = {
        x0: Math.min(...keptRows.map((r) => r.x0)),
        y0: Math.min(...keptRows.map((r) => r.y0)),
        x1: Math.max(...keptRows.map((r) => r.x1)),
        y1: Math.max(...keptRows.map((r) => r.y1)),
      };
    }
  }

  // Re-trim tight around the actual comic artwork frame
  artworkRect = trimRect(isInk, sampleW, artworkRect, 0.05) ?? trimmedPage;

  const contentBox: ContentBox = {
    x: clamp((artworkRect.x0 / sampleW) * 100, 0, 90),
    y: clamp((artworkRect.y0 / sampleH) * 100, 0, 90),
    w: clamp(((artworkRect.x1 - artworkRect.x0) / sampleW) * 100, 10, 100),
    h: clamp(((artworkRect.y1 - artworkRect.y0) / sampleH) * 100, 10, 100),
  };

  // Detect real comic panel rectangles via recursive XY-cut on clean background gutters
  const detectedPxRects: PxRect[] = [];
  if (bgLuma >= 195 && inkFraction < 0.92) {
    const rows = findGutterSplits(isInk, sampleW, artworkRect, 'horizontal');
    for (const row of rows) {
      const trimmedRow = trimRect(isInk, sampleW, row, 0.03) ?? row;
      const cols = findGutterSplits(isInk, sampleW, trimmedRow, 'vertical');
      const orderedCols = direction === 'rtl' ? [...cols].reverse() : cols;
      for (const col of orderedCols) {
        const tight = trimRect(isInk, sampleW, col, 0.03) ?? col;
        const areaFrac =
          ((tight.x1 - tight.x0) * (tight.y1 - tight.y0)) /
          Math.max(1, (artworkRect.x1 - artworkRect.x0) * (artworkRect.y1 - artworkRect.y0));
        if (areaFrac >= 0.045) {
          detectedPxRects.push(tight);
        }
      }
    }
  }

  // Accept detected panels when we found 2 to 10 crisp comic panels
  if (detectedPxRects.length >= 2 && detectedPxRects.length <= 10) {
    const padX = 1.0; // subtle breathing pad in %
    const padY = 1.0;
    const panels: ComicPanel[] = detectedPxRects.map((r, i) => {
      const x = clamp((r.x0 / sampleW) * 100 - padX, 0, 98);
      const y = clamp((r.y0 / sampleH) * 100 - padY, 0, 98);
      const right = clamp((r.x1 / sampleW) * 100 + padX, x + 6, 100);
      const bottom = clamp((r.y1 / sampleH) * 100 + padY, y + 6, 100);
      return {
        id: `auto-panel-${i + 1}`,
        label: `Panel ${i + 1}`,
        x,
        y,
        w: right - x,
        h: bottom - y,
      };
    });

    return {
      naturalWidth,
      naturalHeight,
      aspectRatio,
      contentBox,
      panels,
      detected: true,
    };
  }

  // Fallback for full-bleed / overlapping pages: trim outer borders & slice smart grid
  return {
    naturalWidth,
    naturalHeight,
    aspectRatio,
    contentBox,
    panels: generateTrimmedGridPanels(contentBox, fallbackGrid, direction),
    detected: false,
  };
}

export async function detectPagePanels(
  imageUrl: string,
  direction: ReadingDirection,
  fallbackGrid: PanelGridPreset,
): Promise<PagePanelAnalysis> {
  const key = `${imageUrl}|${direction}|${fallbackGrid}`;
  const cached = analysisCache.get(key);
  if (cached) return cached;

  const img = await loadImgForAnalysis(imageUrl);
  const result = analyzeImagePixels(img, direction, fallbackGrid);
  analysisCache.set(key, result);
  return result;
}
