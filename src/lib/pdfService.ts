import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { ComicIssue, ComicPanel, PanelGridPreset, ReadingDirection } from '../types/comic';
export { formatBytes } from './format';

// Configure pdf.js worker with Vite-bundled local URL (works offline, zero CDN errors)
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface PdfDocumentHandle {
  proxy: pdfjsLib.PDFDocumentProxy;
  numPages: number;
  destroy: () => Promise<void>;
}

const sharedBundledDocCache = new Map<string, Promise<PdfDocumentHandle>>();

function wrapHandle(
  proxy: pdfjsLib.PDFDocumentProxy,
  loadingTask: ReturnType<typeof pdfjsLib.getDocument>,
): PdfDocumentHandle {
  return {
    proxy,
    numPages: proxy.numPages,
    destroy: async () => {
      try {
        await proxy.cleanup();
      } catch {
        // Ignore cleanup failures
      }
      await loadingTask.destroy();
    },
  };
}

/**
 * Opens a PDF from raw ArrayBuffer with resilient retry options
 * (handles scanned, non-standard, and very large comic PDFs).
 */
export async function openPdfFromBuffer(data: ArrayBuffer): Promise<PdfDocumentHandle> {
  const bytes = new Uint8Array(data.slice(0));
  try {
    const loadingTask = pdfjsLib.getDocument({
      data: bytes,
      enableXfa: false,
      stopAtErrors: false,
    });
    const proxy = await loadingTask.promise;
    return wrapHandle(proxy, loadingTask);
  } catch (err) {
    // Retry with stricter compatibility flags if primary open failed
    const msg = err instanceof Error ? err.message : '';
    if (/password/i.test(msg)) {
      throw new Error('This PDF is password-protected. Please unlock it first and try again.');
    }
    const retryBytes = new Uint8Array(data.slice(0));
    const loadingTask = pdfjsLib.getDocument({
      data: retryBytes,
      enableXfa: false,
      stopAtErrors: false,
      disableFontFace: true,
    });
    const proxy = await loadingTask.promise;
    return wrapHandle(proxy, loadingTask);
  }
}

/**
 * Opens a PDF from a File/Blob directly, reading bytes once.
 */
export async function openPdfFromBlob(blob: Blob | ArrayBuffer): Promise<PdfDocumentHandle> {
  if (blob instanceof ArrayBuffer) {
    return openPdfFromBuffer(blob);
  }
  const buffer = await blob.arrayBuffer();
  return openPdfFromBuffer(buffer);
}

/**
 * Shared cached loader for bundled PDF assets (Nagayan 38MB, Pinki 30MB, Chacha 5MB).
 * Uses URL streaming first so pdf.js avoids double-cloning huge binaries in main-thread RAM.
 * NEVER call destroy() on handles returned from this helper.
 */
export function getSharedBundledPdfDoc(url: string): Promise<PdfDocumentHandle> {
  const existing = sharedBundledDocCache.get(url);
  if (existing) return existing;

  const task = (async (): Promise<PdfDocumentHandle> => {
    try {
      const loadingTask = pdfjsLib.getDocument({
        url,
        enableXfa: false,
        stopAtErrors: false,
        disableAutoFetch: false,
        disableStream: false,
      });
      const proxy = await loadingTask.promise;
      return wrapHandle(proxy, loadingTask);
    } catch {
      // Graceful fallback to fetch + buffer if range/stream loading fails
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`Failed to fetch comic PDF (${res.status}).`);
      }
      const buffer = await res.arrayBuffer();
      return openPdfFromBuffer(buffer);
    }
  })().catch((err) => {
    sharedBundledDocCache.delete(url);
    throw err;
  });

  sharedBundledDocCache.set(url, task);
  return task;
}

async function renderPageToCanvas(
  pdf: PdfDocumentHandle,
  pageNumber: number,
  targetWidth: number,
  maxCanvasWidth: number,
  signal?: AbortSignal,
): Promise<HTMLCanvasElement> {
  if (signal?.aborted) {
    throw new DOMException('PDF page rendering was cancelled.', 'AbortError');
  }
  const page = await pdf.proxy.getPage(pageNumber);
  try {
    const baseViewport = page.getViewport({ scale: 1 });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const desiredPx = Math.min(targetWidth * dpr, maxCanvasWidth);
    const scale = Math.min(desiredPx / Math.max(baseViewport.width, 1), 2.5);
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Could not initialize canvas context for PDF rendering.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const renderTask = page.render({
      canvas,
      canvasContext: ctx,
      viewport,
    });
    const cancelRender = () => renderTask.cancel();
    if (signal?.aborted) {
      renderTask.cancel();
    } else {
      signal?.addEventListener('abort', cancelRender, { once: true });
    }
    try {
      await renderTask.promise;
    } catch (error) {
      canvas.width = 0;
      canvas.height = 0;
      throw error;
    } finally {
      signal?.removeEventListener('abort', cancelRender);
    }

    return canvas;
  } finally {
    // Release decoded scanned image buffers inside pdf.js immediately to keep RAM low
    try {
      page.cleanup();
    } catch {
      // Ignore cleanup failures
    }
  }
}

export async function renderPdfPageToDataUrl(
  pdf: PdfDocumentHandle,
  pageNumber: number,
  targetWidth = 640,
  quality = 0.82,
): Promise<string> {
  const canvas = await renderPageToCanvas(pdf, pageNumber, targetWidth, Math.min(targetWidth * 1.5, 1100));
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  // Help GC free large canvas backing store immediately
  canvas.width = 0;
  canvas.height = 0;
  return dataUrl;
}

/**
 * Renders a PDF page to a lightweight blob: Object URL (far lower JS heap pressure
 * than base64 strings — crucial for smooth flipping on 84-page scanned comics).
 */
export async function renderPdfPageToBlobUrl(
  pdf: PdfDocumentHandle,
  pageNumber: number,
  targetWidth = 1120,
  quality = 0.84,
  signal?: AbortSignal,
): Promise<string> {
  const canvas = await renderPageToCanvas(pdf, pageNumber, targetWidth, 1480, signal);
  return new Promise<string>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        canvas.width = 0;
        canvas.height = 0;
        if (signal?.aborted) {
          reject(new DOMException('PDF page rendering was cancelled.', 'AbortError'));
          return;
        }
        if (!blob) {
          reject(new Error('Could not encode rendered PDF page.'));
          return;
        }
        resolve(URL.createObjectURL(blob));
      },
      'image/jpeg',
      quality,
    );
  });
}

export async function extractPdfMetadata(input: Blob | ArrayBuffer): Promise<{
  pageCount: number;
  coverUrl: string;
}> {
  const doc = await openPdfFromBlob(input);
  try {
    const pageCount = doc.numPages;
    // Compact cover thumbnail so localStorage metadata never hits its 5MB quota
    const coverUrl = await renderPdfPageToDataUrl(doc, 1, 360, 0.74);
    return { pageCount, coverUrl };
  } finally {
    await doc.destroy().catch(() => {});
  }
}

/**
 * Generates clean sequential panel bounding boxes for imported PDFs
 * (supporting both Western LTR and Manga RTL reading order).
 */
export function generateGridPanels(
  preset: PanelGridPreset,
  direction: ReadingDirection = 'ltr',
): ComicPanel[] {
  if (preset === '1x1') {
    return [
      {
        id: 'full-page',
        label: 'Full Page',
        x: 0,
        y: 0,
        w: 100,
        h: 100,
        caption:
          'Tap or swipe to move through pages. Switch to 2x2 or 2x3 grid in the menu for close-up panel stepping.',
      },
    ];
  }

  const [cols, rows] = preset === '2x2' ? [2, 2] : preset === '2x3' ? [2, 3] : [3, 2];

  const margin = 2;
  const gap = 1.5;
  const cellW = (100 - margin * 2 - gap * (cols - 1)) / cols;
  const cellH = (100 - margin * 2 - gap * (rows - 1)) / rows;

  const panels: ComicPanel[] = [];
  let index = 1;

  for (let r = 0; r < rows; r += 1) {
    for (let cStep = 0; cStep < cols; cStep += 1) {
      const c = direction === 'rtl' ? cols - 1 - cStep : cStep;
      panels.push({
        id: `grid-${r}-${c}`,
        label: `Section ${index}`,
        x: margin + c * (cellW + gap),
        y: margin + r * (cellH + gap),
        w: cellW,
        h: cellH,
      });
      index += 1;
    }
  }

  return panels;
}

async function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load image: ${src}`));
    img.src = src;
  });
}

/**
 * Exports any built-in illustrated comic issue into a real downloadable PDF.
 */
export async function exportComicToPdf(comic: ComicIssue): Promise<void> {
  const pages = comic.pages ?? [];
  if (pages.length === 0) {
    throw new Error('This comic has no exportable pages.');
  }

  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: [612, 816],
  });

  for (let i = 0; i < pages.length; i += 1) {
    const page = pages[i];
    if (!page.imageUrl) continue;
    if (i > 0) pdf.addPage([612, 816], 'portrait');

    const img = await loadImageElement(page.imageUrl);
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || 900;
    canvas.height = img.naturalHeight || 1200;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    if (page.title && i === 0) {
      ctx.fillStyle = 'rgba(20, 18, 16, 0.82)';
      ctx.fillRect(0, canvas.height - 96, canvas.width, 96);
      ctx.fillStyle = '#F6F4EF';
      ctx.font = 'bold 34px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        `${comic.series} — #${comic.issueNumber}: ${comic.title}`,
        canvas.width / 2,
        canvas.height - 40,
      );
    }

    const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
    pdf.addImage(dataUrl, 'JPEG', 0, 0, 612, 816);
  }

  const slug = `${comic.series}-${comic.issueNumber}-${comic.title}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  pdf.save(`${slug}.pdf`);
}
