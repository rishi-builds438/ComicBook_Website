import { useEffect, useRef, useState } from 'react';

const pageImageCache = new Map<string, string>();
const pageInflight = new Map<string, Promise<string>>();

async function loadBundledPageImage(
  url: string,
  pageNumber: number,
  width: number,
): Promise<string> {
  const key = `${url}#p=${pageNumber}#w=${width}`;
  const existing = pageImageCache.get(key);
  if (existing) return existing;

  const pending = pageInflight.get(key);
  if (pending) return pending;

  const task = (async () => {
    try {
      const { getSharedBundledPdfDoc, renderPdfPageToDataUrl } = await import('../lib/pdfService');
      const doc = await getSharedBundledPdfDoc(url);
      const dataUrl = await renderPdfPageToDataUrl(doc, pageNumber, width, 0.8);
      pageImageCache.set(key, dataUrl);
      return dataUrl;
    } finally {
      pageInflight.delete(key);
    }
  })();

  pageInflight.set(key, task);
  return task;
}

interface PdfCoverImgProps {
  bundledPdfUrl?: string;
  pageNumber?: number;
  renderWidth?: number;
  fallbackUrl: string;
  alt: string;
  className?: string;
}

export function PdfCoverImg({
  bundledPdfUrl,
  pageNumber = 1,
  renderWidth = 520,
  fallbackUrl,
  alt,
  className = '',
}: PdfCoverImgProps) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const cacheKey = bundledPdfUrl ? `${bundledPdfUrl}#p=${pageNumber}#w=${renderWidth}` : '';
  const [visible, setVisible] = useState<boolean>(() =>
    Boolean(cacheKey && pageImageCache.has(cacheKey)),
  );
  const [src, setSrc] = useState<string>(() =>
    cacheKey && pageImageCache.has(cacheKey)
      ? (pageImageCache.get(cacheKey) as string)
      : fallbackUrl,
  );

  // Lazy-trigger PDF page decoding only when scrolled near viewport
  useEffect(() => {
    if (!bundledPdfUrl || visible) return;
    const node = imgRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '300px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [bundledPdfUrl, visible]);

  useEffect(() => {
    if (!bundledPdfUrl) {
      setSrc(fallbackUrl);
      return;
    }
    const cached = pageImageCache.get(cacheKey);
    if (cached) {
      setSrc(cached);
      return;
    }
    if (!visible) return;

    let active = true;
    loadBundledPageImage(bundledPdfUrl, pageNumber, renderWidth)
      .then((url) => {
        if (active) setSrc(url);
      })
      .catch(() => {
        // Keep crisp fallback illustration if PDF stream hiccups
      });
    return () => {
      active = false;
    };
  }, [bundledPdfUrl, cacheKey, fallbackUrl, pageNumber, renderWidth, visible]);

  return (
    <img
      ref={imgRef}
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      decoding="async"
      className={className}
    />
  );
}
