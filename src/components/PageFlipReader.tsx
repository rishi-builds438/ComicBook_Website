import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Download,
  Grid2x2,
  LayoutPanelTop,
  Loader2,
  MessageSquareText,
  Moon,
  ScrollText,
  SlidersHorizontal,
  Sun,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  BookmarkItem,
  ComicIssue,
  ComicPanel,
  PanelGridPreset,
  ReaderMode,
  ReadingDirection,
  UserPreferences,
} from '../types/comic';
import {
  exportComicToPdf,
  generateGridPanels,
  getSharedBundledPdfDoc,
  openPdfFromBlob,
  PdfDocumentHandle,
  renderPdfPageToBlobUrl,
} from '../lib/pdfService';
import {
  detectPagePanels,
  generateTrimmedGridPanels,
  PagePanelAnalysis,
} from '../lib/panelDetector';
import { getPdfBlob } from '../lib/storage';
import { CurvedPageLeaf } from './CurvedPageLeaf';
import { LetteringOverlay } from './LetteringOverlay';

function LazyPageThumb({
  pageNum,
  thumbUrl,
  onVisible,
}: {
  pageNum: number;
  thumbUrl?: string;
  onVisible: (pageNum: number) => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (thumbUrl) return;
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      onVisible(pageNum);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          onVisible(pageNum);
          observer.disconnect();
        }
      },
      { rootMargin: '220px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [onVisible, pageNum, thumbUrl]);

  return (
    <div ref={ref} className="relative aspect-[3/4] bg-[#001c2c] overflow-hidden">
      {thumbUrl ? (
        <img
          src={thumbUrl}
          alt={`Page ${pageNum}`}
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-xs font-mono font-bold text-[#8bafcc]">
          {pageNum}
        </div>
      )}
    </div>
  );
}

interface PageFlipReaderProps {
  issue: ComicIssue;
  initialPage: number;
  initialMode: ReaderMode;
  preferences: UserPreferences;
  bookmarks: BookmarkItem[];
  onClose: () => void;
  onProgressChange: (page: number, mode: ReaderMode) => void;
  onToggleBookmark: (pageNumber: number, note?: string) => void;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onDirectionChange: (issueId: string, direction: ReadingDirection) => void;
}

type SheetTab = 'pages' | 'bookmarks' | 'settings';

interface FlipAnimState {
  originPage: number;
  targetPage: number;
  direction: 'forward' | 'backward';
  isSpread: boolean;
  progress: number;
  grabYNorm?: number;
}

const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function PageFlipReader({
  issue,
  initialPage,
  initialMode,
  preferences,
  bookmarks,
  onClose,
  onProgressChange,
  onToggleBookmark,
  onUpdatePreferences,
  onDirectionChange,
}: PageFlipReaderProps) {
  const totalPages = Math.max(1, issue.pageCount);
  const clampedInitial = Math.min(Math.max(1, initialPage), totalPages);

  const [currentPage, setCurrentPage] = useState<number>(clampedInitial);
  const [mode, setMode] = useState<ReaderMode>(initialMode);
  const [panelIndex, setPanelIndex] = useState<number>(0);
  const [showChrome, setShowChrome] = useState<boolean>(true);
  const [activeSheet, setActiveSheet] = useState<SheetTab | null>(null);
  const [bookmarkDraft, setBookmarkDraft] = useState<string>('');
  const hasDirectImages = Boolean(issue.pageImageUrls && issue.pageImageUrls.length > 0);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [pdfRetryTick, setPdfRetryTick] = useState<number>(0);
  const [loadingPdf, setLoadingPdf] = useState<boolean>(
    issue.source === 'pdf' && !hasDirectImages,
  );
  const [exportingPdf, setExportingPdf] = useState<boolean>(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Live PDF page cache (lightweight blob: Object URLs keyed by 1-indexed page number)
  const pdfDocRef = useRef<PdfDocumentHandle | null>(null);
  const ownsDocRef = useRef<boolean>(false);
  const activeRendersRef = useRef<number>(0);
  const renderQueueRef = useRef<{ pageNum: number; width: number; high: boolean }[]>([]);
  const renderControllersRef = useRef<Map<number, AbortController>>(new Map());
  const mountedRef = useRef<boolean>(true);
  const [renderedPages, setRenderedPages] = useState<Record<number, string>>({});
  const renderedPagesRef = useRef<Record<number, string>>({});
  const currentPageRef = useRef(currentPage);
  const renderedWidthsRef = useRef<Record<number, number>>({});
  const renderingSetRef = useRef<Set<number>>(new Set());

  // Unified physical 3D Page-Flip animation & pointer drag state
  const [flipState, setFlipState] = useState<FlipAnimState | null>(null);
  const flipStateRef = useRef<FlipAnimState | null>(null);
  const flipRafRef = useRef<number | null>(null);
  const flipStageRef = useRef<HTMLDivElement | null>(null);
  const wasDragRef = useRef<boolean>(false);
  const pointerDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastTime: number;
    velocityX: number;
    lockedAxis: 'horizontal' | 'vertical' | null;
    direction: 'forward' | 'backward' | null;
    targetPage: number | null;
    grabYNorm: number;
  } | null>(null);
  const [rubberBandX, setRubberBandX] = useState<number>(0);

  // Pinch & double-tap zoom inside Flip stage
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const pinchRef = useRef<{ startDist: number; startZoom: number } | null>(null);
  const panStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });

  // Measure viewport to auto-enable two-page spread only on wide screens
  const [isWideDesktop, setIsWideDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : false,
  );

  // Scroll mode refs
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pageRefs = useRef<Record<number, HTMLDivElement | null>>({});

  // PDF grid preset scoped per session ('auto' uses smart margin-trim + gutter detection)
  const [pdfGrid, setPdfGrid] = useState<PanelGridPreset>(
    issue.defaultPanelGrid ?? preferences.pdfPanelGrid ?? '2x2',
  );
  const [panelModeGrid, setPanelModeGrid] = useState<'auto' | PanelGridPreset>('auto');
  const [panelAnalysis, setPanelAnalysis] = useState<PagePanelAnalysis | null>(null);
  const [panelZoomBoost, setPanelZoomBoost] = useState<number>(1);
  const panelStageRef = useRef<HTMLDivElement | null>(null);
  const [panelStageSize, setPanelStageSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  const isRtl = issue.readingDirection === 'rtl';
  const useSpread =
    mode === 'flip' && isWideDesktop && preferences.spreadOnDesktop && totalPages > 1;

  const getPdfRenderWidth = useCallback(() => {
    const stageWidth = flipStageRef.current?.clientWidth || window.innerWidth;
    return Math.min(1120, Math.max(360, Math.round(stageWidth * 1.5)));
  }, []);

  // Keep ref in sync with React state
  useEffect(() => {
    renderedPagesRef.current = renderedPages;
  }, [renderedPages]);

  useEffect(() => {
    currentPageRef.current = currentPage;
  }, [currentPage]);

  useEffect(() => {
    flipStateRef.current = flipState;
  }, [flipState]);

  // Clean up any running rAF on unmount
  useEffect(() => {
    return () => {
      if (flipRafRef.current !== null) {
        window.cancelAnimationFrame(flipRafRef.current);
        flipRafRef.current = null;
      }
    };
  }, []);

  // Notify user briefly
  const flashNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((prev) => (prev === msg ? null : prev));
    }, 2200);
  }, []);

  useEffect(() => {
    const onResize = () => setIsWideDesktop(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Track mount status & revoke all rendered blob: Object URLs on unmount
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      Object.values(renderedPagesRef.current).forEach((url) => {
        if (url.startsWith('blob:')) URL.revokeObjectURL(url);
      });
    };
  }, []);

  // Load real PDF (skip completely when issue has pre-extracted high-res pageImageUrls)
  useEffect(() => {
    if (issue.source !== 'pdf' || hasDirectImages) {
      setLoadingPdf(false);
      setPdfError(null);
      return;
    }

    let cancelled = false;
    setLoadingPdf(true);
    setPdfError(null);
    Object.values(renderedPagesRef.current).forEach((url) => {
      if (url.startsWith('blob:')) URL.revokeObjectURL(url);
    });
    setRenderedPages({});
    renderedPagesRef.current = {};
    renderedWidthsRef.current = {};
    renderingSetRef.current.clear();
    renderQueueRef.current = [];

    (async () => {
      try {
        let doc: PdfDocumentHandle;
        if (issue.bundledPdfUrl) {
          ownsDocRef.current = false;
          doc = await getSharedBundledPdfDoc(issue.bundledPdfUrl);
        } else {
          const payload = await getPdfBlob(issue.id);
          if (cancelled) return;
          if (!payload) {
            setPdfError(
              'PDF file data was cleared from browser storage. Please upload the PDF file again.',
            );
            setLoadingPdf(false);
            return;
          }
          ownsDocRef.current = true;
          doc = await openPdfFromBlob(payload);
        }
        if (cancelled) {
          if (ownsDocRef.current) {
            await doc.destroy();
          }
          return;
        }
        pdfDocRef.current = doc;
        setLoadingPdf(false);
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : '';
          setPdfError(
            msg ||
              'Unable to open this PDF right now. Tap Retry, or try uploading an unencrypted comic PDF.',
          );
          setLoadingPdf(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      renderQueueRef.current = [];
      renderControllersRef.current.forEach((controller) => controller.abort());
      renderControllersRef.current.clear();
      if (pdfDocRef.current && ownsDocRef.current) {
        pdfDocRef.current.destroy().catch(() => {});
      }
      pdfDocRef.current = null;
      ownsDocRef.current = false;
    };
  }, [hasDirectImages, issue.bundledPdfUrl, issue.id, issue.source, pdfRetryTick]);

  const pumpRenderQueue = useCallback(() => {
    const MAX_CONCURRENT = 2;
    while (activeRendersRef.current < MAX_CONCURRENT && renderQueueRef.current.length > 0) {
      const doc = pdfDocRef.current;
      if (!doc || !mountedRef.current) return;
      const next = renderQueueRef.current.shift()!;
      const existingWidth = renderedWidthsRef.current[next.pageNum] ?? 0;
      if (
        (renderedPagesRef.current[next.pageNum] && existingWidth >= next.width * 0.9) ||
        renderingSetRef.current.has(next.pageNum)
      ) {
        continue;
      }

      activeRendersRef.current += 1;
      renderingSetRef.current.add(next.pageNum);
      const controller = new AbortController();
      renderControllersRef.current.set(next.pageNum, controller);

      renderPdfPageToBlobUrl(
        doc,
        next.pageNum,
        next.width,
        next.width <= 480 ? 0.72 : 0.84,
        controller.signal,
      )
        .then((blobUrl) => {
          if (
            controller.signal.aborted ||
            !mountedRef.current ||
            pdfDocRef.current !== doc
          ) {
            URL.revokeObjectURL(blobUrl);
            return;
          }
          const prevUrl = renderedPagesRef.current[next.pageNum];
          renderedWidthsRef.current[next.pageNum] = next.width;
          renderedPagesRef.current = { ...renderedPagesRef.current, [next.pageNum]: blobUrl };
          setRenderedPages((prev) => ({ ...prev, [next.pageNum]: blobUrl }));
          if (prevUrl && prevUrl.startsWith('blob:') && prevUrl !== blobUrl) {
            window.setTimeout(() => URL.revokeObjectURL(prevUrl), 500);
          }
        })
        .catch(() => {
          // Ignore single-page cancel/failure during rapid page switching
        })
        .finally(() => {
          if (renderControllersRef.current.get(next.pageNum) === controller) {
            renderControllersRef.current.delete(next.pageNum);
          }
          renderingSetRef.current.delete(next.pageNum);
          activeRendersRef.current = Math.max(0, activeRendersRef.current - 1);
          if (
            controller.signal.aborted &&
            mountedRef.current &&
            pdfDocRef.current === doc &&
            Math.abs(next.pageNum - currentPageRef.current) <= 3 &&
            !renderQueueRef.current.some((item) => item.pageNum === next.pageNum)
          ) {
            renderQueueRef.current.unshift(next);
          }
          pumpRenderQueue();
        });
    }
  }, []);

  const ensurePdfPageRendered = useCallback(
    (pageNum: number, width = 1120, high = false) => {
      if (issue.source !== 'pdf' || hasDirectImages) return;
      if (!pdfDocRef.current) return;
      if (pageNum < 1 || pageNum > totalPages) return;
      const existingWidth = renderedWidthsRef.current[pageNum] ?? 0;
      if (
        (renderedPagesRef.current[pageNum] && existingWidth >= width * 0.9) ||
        renderingSetRef.current.has(pageNum)
      ) {
        return;
      }

      const existingIdx = renderQueueRef.current.findIndex((item) => item.pageNum === pageNum);
      if (existingIdx >= 0) {
        if (high && existingIdx > 0) {
          const [item] = renderQueueRef.current.splice(existingIdx, 1);
          renderQueueRef.current.unshift({ ...item, width: Math.max(item.width, width), high: true });
        }
        return;
      }

      if (high) {
        renderQueueRef.current.unshift({ pageNum, width, high: true });
      } else {
        renderQueueRef.current.push({ pageNum, width, high: false });
      }
      pumpRenderQueue();
    },
    [hasDirectImages, issue.source, pumpRenderQueue, totalPages],
  );

  // Preload only nearby pages needed by the reader; scroll mode uses native lazy loading.
  useEffect(() => {
    if (!hasDirectImages || !issue.pageImageUrls || mode === 'scroll') return;
    const urls = issue.pageImageUrls;
    const offsets = isWideDesktop ? [-2, -1, 1, 2, 3] : [-1, 1];
    const targets = offsets.map((offset) => currentPage + offset);
    targets.forEach((p) => {
      if (p >= 1 && p <= urls.length) {
        const img = new Image();
        img.decoding = 'async';
        img.fetchPriority = 'low';
        img.src = urls[p - 1];
      }
    });
  }, [currentPage, hasDirectImages, isWideDesktop, issue.pageImageUrls, mode]);

  // Prioritize the active page and a small viewport-aware neighborhood.
  useEffect(() => {
    if (issue.source !== 'pdf' || hasDirectImages || loadingPdf || !pdfDocRef.current) return;
    const width = getPdfRenderWidth();
    if (mode === 'scroll') {
      ensurePdfPageRendered(currentPage, width, true);
      ensurePdfPageRendered(currentPage + 1, width, false);
    } else {
      ensurePdfPageRendered(currentPage, width, true);
      if (useSpread) {
        ensurePdfPageRendered(currentPage + 1, width, true);
        ensurePdfPageRendered(currentPage - 1, width, false);
        ensurePdfPageRendered(currentPage + 2, width, false);
        ensurePdfPageRendered(currentPage + 3, width, false);
      } else {
        ensurePdfPageRendered(currentPage + 1, width, false);
        ensurePdfPageRendered(currentPage - 1, width, false);
        if (isWideDesktop) {
          ensurePdfPageRendered(currentPage + 2, width, false);
          ensurePdfPageRendered(currentPage - 2, width, false);
        }
      }
    }
  }, [
    currentPage,
    ensurePdfPageRendered,
    getPdfRenderWidth,
    hasDirectImages,
    isWideDesktop,
    issue.source,
    loadingPdf,
    mode,
    useSpread,
  ]);

  useEffect(() => {
    if (issue.source !== 'pdf' || hasDirectImages) return;

    const radius = mode === 'scroll' ? 2 : isWideDesktop ? 3 : 2;
    const shouldKeep = (pageNum: number) => Math.abs(pageNum - currentPage) <= radius;
    renderQueueRef.current = renderQueueRef.current.filter((item) =>
      shouldKeep(item.pageNum),
    );
    renderControllersRef.current.forEach((controller, pageNum) => {
      if (!shouldKeep(pageNum)) controller.abort();
    });

    const nextPages: Record<number, string> = {};
    for (const [pageText, url] of Object.entries(renderedPagesRef.current)) {
      const pageNum = Number(pageText);
      if (shouldKeep(pageNum)) {
        nextPages[pageNum] = url;
      } else {
        if (url.startsWith('blob:')) URL.revokeObjectURL(url);
        delete renderedWidthsRef.current[pageNum];
      }
    }

    if (Object.keys(nextPages).length !== Object.keys(renderedPagesRef.current).length) {
      renderedPagesRef.current = nextPages;
      setRenderedPages(nextPages);
    }
  }, [currentPage, hasDirectImages, isWideDesktop, issue.source, mode]);

  const handleThumbVisible = useCallback(
    (pageNum: number) => {
      ensurePdfPageRendered(pageNum, 380, false);
    },
    [ensurePdfPageRendered],
  );

  // Persist reading progress whenever page or mode updates
  useEffect(() => {
    onProgressChange(currentPage, mode);
  }, [currentPage, mode, onProgressChange]);

  // Reset zoom/pan when changing pages
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setPanelZoomBoost(1);
  }, [currentPage, mode]);

  // Measure the exact pixel size of the Panels viewport so scaling & centering never clip
  useEffect(() => {
    if (mode !== 'panel') return;
    const node = panelStageRef.current;
    if (!node) return;
    const update = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setPanelStageSize({ w: rect.width, h: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(node);
    window.addEventListener('resize', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [mode, showChrome]);

  const getPageImageUrl = useCallback(
    (pageNum: number): string | undefined => {
      if (hasDirectImages && issue.pageImageUrls) {
        return issue.pageImageUrls[pageNum - 1];
      }
      if (issue.source === 'pdf') return renderedPages[pageNum];
      return issue.pages?.find((p) => p.pageNumber === pageNum)?.imageUrl;
    },
    [hasDirectImages, issue.pageImageUrls, issue.pages, issue.source, renderedPages],
  );

  const currentPageMeta = useMemo(
    () => issue.pages?.find((p) => p.pageNumber === currentPage),
    [issue.pages, currentPage],
  );

  const activeChapter = useMemo(() => {
    if (!issue.chapters || issue.chapters.length === 0) return null;
    let found = issue.chapters[0];
    for (const ch of issue.chapters) {
      if (ch.pageNumber <= currentPage) found = ch;
    }
    return found;
  }, [currentPage, issue.chapters]);

  // Run fast margin-trimming + ink-gutter panel detection whenever the active page changes
  const activePageUrl = getPageImageUrl(currentPage);
  useEffect(() => {
    if (mode !== 'panel' || issue.source === 'illustrated' || !activePageUrl) {
      return;
    }
    let cancelled = false;
    detectPagePanels(activePageUrl, issue.readingDirection, pdfGrid)
      .then((result) => {
        if (!cancelled) {
          setPanelAnalysis(result);
        }
      })
      .catch(() => {
        if (!cancelled) setPanelAnalysis(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activePageUrl, issue.readingDirection, issue.source, mode, pdfGrid]);

  const currentPanels: ComicPanel[] = useMemo(() => {
    if (issue.source === 'illustrated' && currentPageMeta?.panels?.length) {
      return currentPageMeta.panels;
    }
    if (panelAnalysis) {
      if (panelModeGrid === 'auto') {
        return panelAnalysis.panels;
      }
      return generateTrimmedGridPanels(
        panelAnalysis.contentBox,
        panelModeGrid,
        issue.readingDirection,
      );
    }
    return generateGridPanels(panelModeGrid === 'auto' ? pdfGrid : panelModeGrid, issue.readingDirection);
  }, [currentPageMeta, issue.readingDirection, issue.source, panelAnalysis, panelModeGrid, pdfGrid]);

  // Keep panelIndex strictly within bounds when switching between auto-detected pages
  useEffect(() => {
    if (panelIndex >= currentPanels.length) {
      setPanelIndex(Math.max(0, currentPanels.length - 1));
    }
  }, [currentPanels.length, panelIndex]);

  const activePanel: ComicPanel =
    currentPanels[Math.min(panelIndex, currentPanels.length - 1)] ?? {
      id: 'fallback',
      label: `Page ${currentPage}`,
      x: 0,
      y: 0,
      w: 100,
      h: 100,
    };

  const issueBookmarks = useMemo(
    () =>
      bookmarks
        .filter((b) => b.issueId === issue.id)
        .sort((a, b) => a.pageNumber - b.pageNumber),
    [bookmarks, issue.id],
  );

  const isCurrentBookmarked = issueBookmarks.some((b) => b.pageNumber === currentPage);

  // Helper to get spread pair [left, right] for any anchor page
  const getSpreadPair = useCallback(
    (anchorPage: number): { left: number | null; right: number | null } => {
      const leftAnchor = anchorPage % 2 === 1 ? anchorPage : Math.max(1, anchorPage - 1);
      const rightAnchor = leftAnchor + 1 <= totalPages ? leftAnchor + 1 : null;
      return isRtl
        ? { left: rightAnchor, right: leftAnchor }
        : { left: leftAnchor, right: rightAnchor };
    },
    [isRtl, totalPages],
  );

  // Helper to compute next/prev anchor page in current mode
  const getNeighborPage = useCallback(
    (origin: number, direction: 'forward' | 'backward'): number | null => {
      if (useSpread) {
        const leftAnchor = origin % 2 === 1 ? origin : Math.max(1, origin - 1);
        const nextAnchor = direction === 'forward' ? leftAnchor + 2 : leftAnchor - 2;
        if (nextAnchor < 1 || nextAnchor > totalPages) return null;
        return nextAnchor;
      }
      const next = direction === 'forward' ? origin + 1 : origin - 1;
      if (next < 1 || next > totalPages) return null;
      return next;
    },
    [totalPages, useSpread],
  );

  // Unified rAF animator driving both button/key flips AND pointer-drag settles
  const runFlipAnimation = useCallback(
    (
      base: Omit<FlipAnimState, 'progress'>,
      fromProgress: number,
      toProgress: number,
      durationMs: number,
      commitOnFinish: boolean,
      easing: (t: number) => number,
      targetPanelIndex = 0,
    ) => {
      if (flipRafRef.current !== null) {
        window.cancelAnimationFrame(flipRafRef.current);
        flipRafRef.current = null;
      }

      const finalDuration = prefersReducedMotion() ? 1 : Math.max(1, durationMs);
      const startTime = performance.now();

      const step = (now: number) => {
        const elapsed = now - startTime;
        const rawT = Math.min(1, elapsed / finalDuration);
        const eased = easing(rawT);
        const nextProgress = fromProgress + (toProgress - fromProgress) * eased;

        if (rawT >= 1) {
          flipRafRef.current = null;
          if (commitOnFinish) {
            setCurrentPage(base.targetPage);
            setPanelIndex(targetPanelIndex);
          }
          flipStateRef.current = null;
          setFlipState(null);
          return;
        }

        const nextState: FlipAnimState = { ...base, progress: nextProgress };
        flipStateRef.current = nextState;
        setFlipState(nextState);
        flipRafRef.current = window.requestAnimationFrame(step);
      };

      const initialState: FlipAnimState = { ...base, progress: fromProgress };
      flipStateRef.current = initialState;
      setFlipState(initialState);
      flipRafRef.current = window.requestAnimationFrame(step);
    },
    [],
  );

  // Clean physical 3D page flip trigger (works in single-page AND desktop spread)
  const turnToPage = useCallback(
    (targetPage: number, animate = true, targetPanelIndex = 0) => {
      const activeFlip = flipStateRef.current;
      const baseOrigin = activeFlip ? activeFlip.targetPage : currentPage;
      const clamped = Math.min(Math.max(1, targetPage), totalPages);
      if (clamped === baseOrigin) return;

      if (flipRafRef.current !== null) {
        window.cancelAnimationFrame(flipRafRef.current);
        flipRafRef.current = null;
      }

      // If interrupting an active flip, settle to its target first
      if (activeFlip && activeFlip.targetPage !== currentPage) {
        setCurrentPage(activeFlip.targetPage);
      }

      const direction: 'forward' | 'backward' =
        clamped > baseOrigin ? 'forward' : 'backward';

      if (animate && mode === 'flip') {
        const isAdjacent = useSpread
          ? Math.abs(
              (clamped % 2 === 1 ? clamped : clamped - 1) -
                (baseOrigin % 2 === 1 ? baseOrigin : baseOrigin - 1),
            ) <= 2
          : true;

        runFlipAnimation(
          {
            originPage: baseOrigin,
            targetPage: clamped,
            direction,
            isSpread: useSpread && isAdjacent,
            grabYNorm: 0.62,
          },
          0,
          1,
          useSpread ? 720 : 660,
          true,
          easeInOutCubic,
          targetPanelIndex,
        );
      } else {
        flipStateRef.current = null;
        setFlipState(null);
        setCurrentPage(clamped);
        setPanelIndex(targetPanelIndex);
      }

      if (mode === 'scroll') {
        const el = pageRefs.current[clamped];
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [currentPage, mode, runFlipAnimation, totalPages, useSpread],
  );

  const goForward = useCallback(() => {
    if (mode === 'panel') {
      if (panelIndex < currentPanels.length - 1) {
        setPanelIndex((i) => i + 1);
      } else if (currentPage < totalPages) {
        turnToPage(currentPage + 1, false, 0);
      }
      return;
    }
    const baseOrigin = flipStateRef.current ? flipStateRef.current.targetPage : currentPage;
    const target = getNeighborPage(baseOrigin, 'forward');
    if (target !== null) {
      turnToPage(target);
    }
  }, [currentPage, currentPanels.length, getNeighborPage, mode, panelIndex, totalPages, turnToPage]);

  const goBackward = useCallback(() => {
    if (mode === 'panel') {
      if (panelIndex > 0) {
        setPanelIndex((i) => i - 1);
      } else if (currentPage > 1) {
        const prevPage = currentPage - 1;
        const prevMeta = issue.pages?.find((p) => p.pageNumber === prevPage);
        const prevCount =
          issue.source === 'illustrated' && prevMeta?.panels?.length
            ? prevMeta.panels.length
            : generateGridPanels(pdfGrid, issue.readingDirection).length;
        turnToPage(prevPage, false, Math.max(0, prevCount - 1));
      }
      return;
    }
    const baseOrigin = flipStateRef.current ? flipStateRef.current.targetPage : currentPage;
    const target = getNeighborPage(baseOrigin, 'backward');
    if (target !== null) {
      turnToPage(target);
    }
  }, [
    currentPage,
    getNeighborPage,
    issue.pages,
    issue.readingDirection,
    issue.source,
    mode,
    panelIndex,
    pdfGrid,
    turnToPage,
  ]);

  // Left/Right directional helpers aware of Manga RTL mode
  const handleLeftAction = useCallback(() => {
    if (isRtl) goForward();
    else goBackward();
  }, [goBackward, goForward, isRtl]);

  const handleRightAction = useCallback(() => {
    if (isRtl) goBackward();
    else goForward();
  }, [goBackward, goForward, isRtl]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        if (e.key === 'Escape') setActiveSheet(null);
        return;
      }
      if (e.key === 'Escape') {
        if (activeSheet) setActiveSheet(null);
        else onClose();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleRightAction();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleLeftAction();
      } else if (e.key === ' ') {
        e.preventDefault();
        goForward();
      } else if (e.key.toLowerCase() === 'p') {
        setMode('panel');
        setPanelIndex(0);
      } else if (e.key.toLowerCase() === 'f') {
        setMode('flip');
      } else if (e.key.toLowerCase() === 's') {
        setMode('scroll');
      } else if (e.key.toLowerCase() === 'b') {
        onToggleBookmark(currentPage);
        flashNotice(isCurrentBookmarked ? 'Bookmark removed' : `Bookmarked page ${currentPage}`);
      } else if (e.key.toLowerCase() === 't') {
        setActiveSheet((prev) => (prev === 'pages' ? null : 'pages'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeSheet,
    currentPage,
    flashNotice,
    goForward,
    handleLeftAction,
    handleRightAction,
    isCurrentBookmarked,
    onClose,
    onToggleBookmark,
  ]);

  // Scroll mode intersection tracking
  useEffect(() => {
    if (mode !== 'scroll' || !scrollContainerRef.current) return;
    const container = scrollContainerRef.current;
    const observer = new IntersectionObserver(
      (entries) => {
        let bestPage = currentPage;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.intersectionRatio > bestRatio) {
            bestRatio = entry.intersectionRatio;
            const num = Number((entry.target as HTMLElement).dataset.pageNumber);
            if (num) bestPage = num;
          }
        }
        if (bestRatio > 0.25 && bestPage !== currentPage) {
          setCurrentPage(bestPage);
        }
      },
      { root: container, threshold: [0.25, 0.5, 0.75] },
    );
    Object.values(pageRefs.current).forEach((node) => {
      if (node) observer.observe(node);
    });
    return () => observer.disconnect();
  }, [currentPage, mode, totalPages]);

  // Touch gestures: 2-finger pinch-to-zoom, pan when zoomed, panel-mode swipe, double-tap zoom
  const getTouchDistance = (touches: React.TouchList) => {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
  };

  const panelSwipeStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (mode === 'scroll') return;

    if (e.touches.length === 2) {
      pinchRef.current = {
        startDist: getTouchDistance(e.touches),
        startZoom: zoom,
      };
      pointerDragRef.current = null;
      return;
    }

    if (e.touches.length === 1) {
      const t = e.touches[0];
      if (zoom > 1.05 && mode === 'flip') {
        panStartRef.current = {
          x: t.clientX,
          y: t.clientY,
          origX: pan.x,
          origY: pan.y,
        };
      } else if (mode === 'panel') {
        panelSwipeStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now() };
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (mode === 'scroll') return;

    if (e.touches.length === 2 && pinchRef.current) {
      const dist = getTouchDistance(e.touches);
      const nextZoom = Math.min(
        2.6,
        Math.max(1, pinchRef.current.startZoom * (dist / pinchRef.current.startDist)),
      );
      setZoom(nextZoom);
      if (nextZoom <= 1.02) setPan({ x: 0, y: 0 });
      return;
    }

    if (e.touches.length === 1 && panStartRef.current && zoom > 1.05) {
      const t = e.touches[0];
      const maxPan = 180 * (zoom - 1);
      setPan({
        x: Math.max(-maxPan, Math.min(maxPan, panStartRef.current.origX + (t.clientX - panStartRef.current.x))),
        y: Math.max(-maxPan, Math.min(maxPan, panStartRef.current.origY + (t.clientY - panStartRef.current.y))),
      });
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (mode === 'scroll') return;

    if (pinchRef.current && e.touches.length < 2) {
      pinchRef.current = null;
      return;
    }

    if (panStartRef.current) {
      panStartRef.current = null;
      return;
    }

    // Panel-mode horizontal swipe
    if (mode === 'panel' && panelSwipeStartRef.current && e.changedTouches.length > 0) {
      const start = panelSwipeStartRef.current;
      panelSwipeStartRef.current = null;
      const t = e.changedTouches[0];
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.1) {
        if (dx < 0) handleRightAction();
        else handleLeftAction();
      }
      return;
    }

    // Double-tap zoom inside flip mode
    if (mode === 'flip' && !wasDragRef.current && e.changedTouches.length === 1) {
      const t = e.changedTouches[0];
      const now = Date.now();
      const dt = now - lastTapRef.current.time;
      const dist = Math.hypot(t.clientX - lastTapRef.current.x, t.clientY - lastTapRef.current.y);
      if (dt < 280 && dist < 36) {
        setZoom((z) => {
          const next = z > 1.2 ? 1 : 2;
          if (next === 1) setPan({ x: 0, y: 0 });
          return next;
        });
        lastTapRef.current = { time: 0, x: 0, y: 0 };
        return;
      }
      lastTapRef.current = { time: now, x: t.clientX, y: t.clientY };
    }
  };

  // Interactive Pointer Drag-to-Turn (Touch + Mouse!)
  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (mode !== 'flip' || zoom > 1.05 || activeSheet || pinchRef.current) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement)?.closest('button')) return;

    const rect = flipStageRef.current?.getBoundingClientRect();
    const grabYNorm = rect
      ? Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)))
      : 0.5;

    wasDragRef.current = false;
    pointerDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastTime: performance.now(),
      velocityX: 0,
      lockedAxis: null,
      direction: null,
      targetPage: null,
      grabYNorm,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = pointerDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (pinchRef.current || zoom > 1.05) {
      pointerDragRef.current = null;
      return;
    }

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const now = performance.now();
    const dt = Math.max(1, now - drag.lastTime);
    drag.velocityX = (e.clientX - drag.lastX) / dt;
    drag.lastX = e.clientX;
    drag.lastTime = now;

    if (!drag.lockedAxis) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (Math.abs(dx) > Math.abs(dy) * 0.85) {
        drag.lockedAxis = 'horizontal';
        wasDragRef.current = true;
        if (flipRafRef.current !== null) {
          window.cancelAnimationFrame(flipRafRef.current);
          flipRafRef.current = null;
        }
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore capture failures on synthetic events
        }
      } else {
        drag.lockedAxis = 'vertical';
        pointerDragRef.current = null;
        return;
      }
    }

    const direction: 'forward' | 'backward' =
      dx < 0 ? (isRtl ? 'backward' : 'forward') : isRtl ? 'forward' : 'backward';
    const targetPage = getNeighborPage(currentPage, direction);

    if (targetPage === null) {
      // Gentle elastic rubber-band feedback at book cover / back cover
      setRubberBandX(Math.max(-28, Math.min(28, dx * 0.14)));
      if (flipStateRef.current) {
        flipStateRef.current = null;
        setFlipState(null);
      }
      drag.direction = null;
      drag.targetPage = null;
      return;
    }

    setRubberBandX(0);
    drag.direction = direction;
    drag.targetPage = targetPage;

    const stageW = flipStageRef.current?.clientWidth || window.innerWidth || 390;
    const dragSpan = Math.max(200, Math.min(620, stageW * (useSpread ? 0.44 : 0.72)));
    const progress = Math.min(1, Math.max(0, Math.abs(dx) / dragSpan));

    const nextState: FlipAnimState = {
      originPage: currentPage,
      targetPage,
      direction,
      isSpread: useSpread,
      progress,
      grabYNorm: drag.grabYNorm,
    };
    flipStateRef.current = nextState;
    setFlipState(nextState);
  };

  const finishPointerDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = pointerDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    pointerDragRef.current = null;
    setRubberBandX(0);

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release failures
    }

    const activeFlip = flipStateRef.current;
    if (drag.lockedAxis === 'horizontal' && activeFlip && drag.targetPage !== null) {
      const sameDirVel =
        (e.clientX - drag.startX < 0 ? -drag.velocityX : drag.velocityX) > 0.3;
      const shouldCommit =
        activeFlip.progress >= 0.22 || (sameDirVel && activeFlip.progress > 0.04);

      const { progress, ...base } = activeFlip;
      const remaining = shouldCommit ? 1 - progress : progress;
      const duration = Math.max(220, Math.round(remaining * (useSpread ? 580 : 520)));

      runFlipAnimation(base, progress, shouldCommit ? 1 : 0, duration, shouldCommit, easeOutCubic, 0);
    }

    if (wasDragRef.current) {
      window.setTimeout(() => {
        wasDragRef.current = false;
      }, 60);
    }
  };

  // Interactive tap zones for desktop & mobile clicks on the comic page
  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (zoom > 1.05 || activeSheet || wasDragRef.current) return;
    if (mode === 'panel') return; // Panel clicks are handled directly on panel overlays
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    if (relX < 0.26) {
      handleLeftAction();
    } else if (relX > 0.74) {
      handleRightAction();
    } else {
      setShowChrome((v) => !v);
    }
  };

  // Compute exact pixel-space dimensions & camera transform for Guided Panel view
  const panelLayout = useMemo(() => {
    const stageW = Math.max(1, panelStageSize.w);
    const stageH = Math.max(1, panelStageSize.h);
    const padX = Math.min(28, stageW * 0.04);
    const padY = Math.min(20, stageH * 0.04);
    const availW = Math.max(120, stageW - padX * 2);
    const availH = Math.max(120, stageH - padY * 2);

    const natRatio = panelAnalysis?.aspectRatio ?? 0.75;
    let fitW = availW;
    let fitH = fitW / Math.max(0.35, natRatio);
    if (fitH > availH) {
      fitH = availH;
      fitW = fitH * natRatio;
    }

    const p = activePanel;
    const px = (p.x / 100) * fitW;
    const py = (p.y / 100) * fitH;
    const pw = Math.max(12, (p.w / 100) * fitW);
    const ph = Math.max(12, (p.h / 100) * fitH);

    // Comfortable framing: fit panel nicely inside ~92% of the stage, capped so it never over-zooms
    const scaleX = (availW * 0.94) / pw;
    const scaleY = (availH * 0.94) / ph;
    const isFullArtwork = p.w >= 86 && p.h >= 86;
    const rawFit = Math.min(scaleX, scaleY);
    const baseScale = isFullArtwork
      ? Math.min(Math.max(rawFit, 1), 1.35)
      : Math.min(Math.max(rawFit, 1.0), 2.35);
    const scale = Math.min(2.8, Math.max(0.95, baseScale * panelZoomBoost));

    const targetCenterX = px + pw / 2;
    const targetCenterY = py + ph / 2;
    const tx = stageW / 2 - targetCenterX * scale;
    const ty = stageH / 2 - targetCenterY * scale;

    return {
      fitW,
      fitH,
      scale,
      tx,
      ty,
    };
  }, [activePanel, panelAnalysis?.aspectRatio, panelStageSize.h, panelStageSize.w, panelZoomBoost]);

  const handleExportPdf = async () => {
    if (issue.source !== 'illustrated') return;
    setExportingPdf(true);
    try {
      await exportComicToPdf(issue);
      flashNotice('PDF downloaded');
    } catch {
      flashNotice('Export failed — please try again');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleAddBookmarkNote = (e: React.FormEvent) => {
    e.preventDefault();
    onToggleBookmark(currentPage, bookmarkDraft.trim());
    setBookmarkDraft('');
    flashNotice(`Saved bookmark on page ${currentPage}`);
  };

  // Spread pages pair when two-page mode is active on wide desktops
  const spreadPair = useMemo(() => getSpreadPair(currentPage), [currentPage, getSpreadPair]);

  const progressPct = totalPages > 1 ? Math.round(((currentPage - 1) / (totalPages - 1)) * 100) : 100;

  const renderPageCanvas = (pageNum: number, interactivePanels = false) => {
    const imgUrl = getPageImageUrl(pageNum);
    const pageData = issue.pages?.find((p) => p.pageNumber === pageNum);

    if (!imgUrl) {
      return (
        <div className="flex aspect-[3/4] w-full flex-col items-center justify-center bg-[#001c2c] text-[#8bafcc] gap-3 p-6 text-center">
          <Loader2 className="h-6 w-6 animate-spin text-[#FFB703]" />
          <span className="text-xs font-mono tabular-nums">Rendering page {pageNum}</span>
        </div>
      );
    }

    return (
      <div className="relative w-full aspect-[3/4] bg-[#F1FAEE] overflow-hidden select-none [container-type:inline-size]">
        <img
          src={imgUrl}
          alt={pageData?.title ?? `${issue.title} page ${pageNum}`}
          referrerPolicy="no-referrer"
          draggable={false}
          loading={mode === 'scroll' ? 'lazy' : 'eager'}
          decoding="async"
          fetchPriority={pageNum === currentPage ? 'high' : 'auto'}
          className="block h-full w-full object-contain bg-[#F1FAEE]"
        />

        {issue.source === 'illustrated' && (
          <LetteringOverlay balloons={pageData?.balloons} visible={preferences.showLettering} />
        )}

        {interactivePanels && (
          <div className="absolute inset-0">
            {currentPanels.map((panel, idx) => {
              const isActive = idx === panelIndex;
              return (
                <button
                  key={panel.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isActive) {
                      goForward();
                    } else {
                      setPanelIndex(idx);
                    }
                  }}
                  aria-label={`Focus panel ${idx + 1}: ${panel.label}`}
                  style={{
                    left: `${panel.x}%`,
                    top: `${panel.y}%`,
                    width: `${panel.w}%`,
                    height: `${panel.h}%`,
                  }}
                  className={`absolute transition-all duration-300 cursor-pointer ${
                    isActive
                      ? 'ring-[3px] ring-[#FFB703] shadow-[0_0_0_9999px_rgba(0,16,27,0.76)] z-10'
                      : 'hover:ring-[2px] hover:ring-[#a0e7ff]/80 bg-transparent z-0'
                  }`}
                />
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#00101b] text-[#cee9ff] overflow-hidden select-none halftone-subtle">
      {/* Slim Top Reader Bar */}
      <header
        className={`relative z-30 flex h-[56px] shrink-0 items-center justify-between gap-2 px-2 sm:px-5 pt-safe bg-[#001c2c]/95 backdrop-blur-sm sm:backdrop-blur-md border-b-4 border-[#002f47] shadow-[0_4px_0_0_#000] transition-all duration-200 ${
          showChrome ? 'translate-y-0 opacity-100' : '-translate-y-full opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back to library"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded bg-[#E63946] border-2 border-black text-white comic-shadow-sm hover:opacity-90 transition-opacity shrink-0 cursor-pointer"
          >
            <ArrowLeft className="h-4.5 w-4.5" />
          </button>
          <div className="min-w-0 pr-2 pl-1">
            <h1 className="truncate font-headline text-sm font-black italic uppercase tracking-tight text-[#FFB703] leading-tight">
              {issue.title}
            </h1>
            <p className="truncate text-[11px] font-mono font-bold tabular-nums text-[#a0e7ff] leading-tight">
              {currentPage} / {totalPages}
              {activeChapter ? ` · ${activeChapter.title.toUpperCase()}` : ''}
              {mode === 'panel' ? ` · PANEL ${panelIndex + 1}/${currentPanels.length}` : ''}
              {isRtl ? ' · RTL' : ''}
            </p>
          </div>
        </div>

        {/* Center quick mode switch on tablet/desktop */}
        <div className="hidden md:flex items-center gap-1 p-1 rounded bg-[#00101b] border-2 border-[#002f47]">
          {(
            [
              { id: 'flip', label: 'FLIP', icon: BookOpen },
              { id: 'panel', label: 'PANELS', icon: LayoutPanelTop },
              { id: 'scroll', label: 'SCROLL', icon: ScrollText },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setMode(id);
                if (id === 'panel') setPanelIndex(0);
              }}
              className={`h-8 inline-flex items-center gap-1.5 px-3 rounded-sm text-xs font-black italic tracking-wider transition-colors whitespace-nowrap cursor-pointer ${
                mode === id
                  ? 'bg-[#FFB703] text-[#00101b]'
                  : 'text-[#8bafcc] hover:text-white hover:bg-[#002f47]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {issue.source === 'illustrated' && (
            <button
              type="button"
              onClick={() => onUpdatePreferences({ showLettering: !preferences.showLettering })}
              aria-label={preferences.showLettering ? 'Hide speech bubbles' : 'Show speech bubbles'}
              title={preferences.showLettering ? 'Hide lettering' : 'Show lettering'}
              className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded border-2 border-black transition-colors cursor-pointer ${
                preferences.showLettering
                  ? 'bg-[#FFB703] text-[#00101b]'
                  : 'bg-[#002f47] text-[#a0e7ff] hover:text-white'
              }`}
            >
              <MessageSquareText className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onToggleBookmark(currentPage);
              flashNotice(isCurrentBookmarked ? 'Bookmark removed' : `Bookmarked page ${currentPage}`);
            }}
            aria-label={isCurrentBookmarked ? 'Remove bookmark' : 'Bookmark current page'}
            className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded border-2 border-black transition-colors cursor-pointer ${
              isCurrentBookmarked
                ? 'bg-[#E63946] text-white'
                : 'bg-[#002f47] text-[#a0e7ff] hover:text-white'
            }`}
          >
            <Bookmark className={`h-4 w-4 ${isCurrentBookmarked ? 'fill-current' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setActiveSheet((s) => (s === 'settings' ? null : 'settings'))}
            aria-label="Reader settings"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded border-2 border-black bg-[#002f47] text-[#a0e7ff] hover:text-white transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Brief non-intrusive toast */}
      {statusNotice && (
        <div className="pointer-events-none fixed top-[66px] left-1/2 z-40 -translate-x-1/2 rounded bg-[#FFB703] border-2 border-black comic-shadow-sm px-4 py-1.5 text-xs font-black uppercase tracking-wider text-[#00101b]">
          {statusNotice}
        </div>
      )}

      {/* Main Reading Stage */}
      <main
        className="relative flex-1 min-h-0 overflow-hidden"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {loadingPdf ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-[#FFB703]" />
            <p className="font-headline font-black italic uppercase tracking-wide text-base text-white">
              Opening {issue.title}...
            </p>
            <p className="text-xs font-mono text-[#a0e7ff]">
              {totalPages} pages · Preparing curved page-flip reader
            </p>
          </div>
        ) : pdfError ? (
          <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center max-w-md mx-auto">
            <p className="font-headline font-black italic uppercase text-xl text-[#FFB703]">
              Unable to open PDF
            </p>
            <p className="text-sm text-[#cee9ff]/85">{pdfError}</p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setPdfRetryTick((n) => n + 1)}
                className="min-h-[44px] px-5 rounded bg-[#FFB703] border-2 border-black text-[#00101b] font-headline font-black italic uppercase text-xs comic-shadow-sm cursor-pointer"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-5 rounded bg-[#E63946] border-2 border-black text-white font-headline font-black italic uppercase text-xs comic-shadow-sm cursor-pointer"
              >
                Return to library
              </button>
            </div>
          </div>
        ) : mode === 'scroll' ? (
          /* VERTICAL WEBTOON SCROLL MODE */
          <div
            ref={scrollContainerRef}
            onClick={() => setShowChrome((v) => !v)}
            className="h-full overflow-y-auto scrollbar-subtle px-2 sm:px-6 py-4 space-y-4"
          >
            {Array.from({ length: totalPages }, (_, idx) => {
              const pNum = idx + 1;
              return (
                <div
                  key={pNum}
                  ref={(el) => {
                    pageRefs.current[pNum] = el;
                  }}
                  data-page-number={pNum}
                  className="mx-auto w-full max-w-[780px] rounded-md overflow-hidden shadow-2xl bg-[#FFFFFF]"
                >
                  {renderPageCanvas(pNum, false)}
                  <div className="flex items-center justify-between px-4 py-2 bg-[#1B1D22] text-xs font-mono tabular-nums text-[#9D9A92]">
                    <span>Page {pNum}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCurrentPage(pNum);
                        setPanelIndex(0);
                        setMode('panel');
                      }}
                      className="font-sans text-[11px] font-medium text-[#E87A6B] hover:text-white transition-colors"
                    >
                      Inspect panels
                    </button>
                  </div>
                </div>
              );
            })}
            <div className="h-24" />
          </div>
        ) : mode === 'panel' ? (
          /* INTERACTIVE SMART GUIDED PANEL VIEW */
          <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-[#00101b]">
            <div
              ref={panelStageRef}
              className="relative flex-1 min-h-0 w-full overflow-hidden bg-[#00101b]"
            >
              {activePageUrl ? (
                <div
                  style={{
                    width: `${panelLayout.fitW}px`,
                    height: `${panelLayout.fitH}px`,
                    transformOrigin: '0 0',
                    transform: `translate3d(${panelLayout.tx}px, ${panelLayout.ty}px, 0) scale(${panelLayout.scale})`,
                  }}
                  className="absolute left-0 top-0 transition-transform duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform bg-[#F1FAEE] shadow-2xl"
                >
                  <img
                    src={activePageUrl}
                    alt={`${issue.title} page ${currentPage}`}
                    referrerPolicy="no-referrer"
                    draggable={false}
                    className="block h-full w-full object-fill select-none"
                  />

                  {issue.source === 'illustrated' && (
                    <LetteringOverlay
                      balloons={currentPageMeta?.balloons}
                      visible={preferences.showLettering}
                    />
                  )}

                  {/* Crisp SVG spotlight mask dimming everything outside the active comic panel */}
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    className="pointer-events-none absolute inset-0 h-full w-full"
                  >
                    <path
                      fill="rgba(0,16,27,0.72)"
                      fillRule="evenodd"
                      d={`M0,0 H100 V100 H0 Z M${activePanel.x},${activePanel.y} h${activePanel.w} v${activePanel.h} h-${activePanel.w} Z`}
                    />
                  </svg>

                  {/* Clickable panel hitboxes + clean ink highlight frame */}
                  <div className="absolute inset-0">
                    {currentPanels.map((panel, idx) => {
                      const isActive = idx === panelIndex;
                      return (
                        <button
                          key={panel.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (isActive) {
                              goForward();
                            } else {
                              setPanelIndex(idx);
                            }
                          }}
                          aria-label={`Focus ${panel.label}`}
                          style={{
                            left: `${panel.x}%`,
                            top: `${panel.y}%`,
                            width: `${panel.w}%`,
                            height: `${panel.h}%`,
                          }}
                          className={`absolute transition-all duration-300 cursor-pointer ${
                            isActive
                              ? 'ring-[2px] ring-[#FFB703] z-10'
                              : 'hover:ring-[1.5px] hover:ring-[#a0e7ff]/85 bg-transparent z-0'
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-3 text-[#8bafcc]">
                  <Loader2 className="h-6 w-6 animate-spin text-[#FFB703]" />
                  <span className="text-xs font-mono">Loading page {currentPage}</span>
                </div>
              )}

              {/* Subtle desktop side controls for panel stepping */}
              <button
                type="button"
                onClick={handleLeftAction}
                disabled={
                  isRtl
                    ? currentPage >= totalPages && panelIndex >= currentPanels.length - 1
                    : currentPage <= 1 && panelIndex <= 0
                }
                aria-label="Previous panel"
                className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 z-20 h-11 w-11 items-center justify-center rounded-full bg-[#001c2c]/85 border-2 border-black text-white comic-shadow-sm hover:bg-[#FFB703] hover:text-[#00101b] disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
              <button
                type="button"
                onClick={handleRightAction}
                disabled={
                  isRtl
                    ? currentPage <= 1 && panelIndex <= 0
                    : currentPage >= totalPages && panelIndex >= currentPanels.length - 1
                }
                aria-label="Next panel"
                className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 z-20 h-11 w-11 items-center justify-center rounded-full bg-[#001c2c]/85 border-2 border-black text-white comic-shadow-sm hover:bg-[#FFB703] hover:text-[#00101b] disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            </div>

            {/* Interactive Panel Caption & Smart Controls Dock */}
            <div className="w-full max-w-2xl mx-auto px-3 pb-2 shrink-0">
              <div className="rounded-lg bg-[#001c2c]/95 backdrop-blur-md border-2 border-[#002f47] px-3.5 py-2.5 comic-shadow">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex items-center gap-2 text-[11px] font-mono tabular-nums text-[#FFB703]">
                    <span className="font-black">
                      Panel {panelIndex + 1} / {currentPanels.length}
                    </span>
                    <span aria-hidden="true" className="text-[#557a94]">·</span>
                    <span className="text-[#a0e7ff] truncate">
                      {issue.source === 'illustrated'
                        ? activePanel.label
                        : panelModeGrid === 'auto'
                          ? panelAnalysis?.detected
                            ? 'Smart Fit'
                            : `Trimmed ${pdfGrid}`
                          : panelModeGrid === '1x1'
                            ? 'Full Artwork'
                            : `Trimmed ${panelModeGrid}`}
                    </span>
                    {activePanel.sfx && (
                      <>
                        <span aria-hidden="true" className="text-[#557a94]">·</span>
                        <span className="font-headline font-black text-[#E63946]">
                          {activePanel.sfx}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {issue.source !== 'illustrated' && (
                      <div className="hidden sm:flex items-center gap-0.5 rounded bg-[#00101b] border border-[#002f47] p-0.5">
                        {(['auto', '2x2', '2x3', '1x1'] as const).map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => {
                              setPanelModeGrid(preset);
                              setPanelIndex(0);
                              setPanelZoomBoost(1);
                            }}
                            className={`px-2 py-0.5 rounded-sm text-[10px] font-mono font-bold uppercase transition-colors cursor-pointer ${
                              panelModeGrid === preset
                                ? 'bg-[#FFB703] text-[#00101b]'
                                : 'text-[#8bafcc] hover:text-white'
                            }`}
                          >
                            {preset === '1x1' ? 'Full' : preset}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center rounded bg-[#00101b] border border-[#002f47]">
                      <button
                        type="button"
                        onClick={() => setPanelZoomBoost((z) => Math.max(0.85, +(z - 0.15).toFixed(2)))}
                        aria-label="Zoom out panel"
                        className="h-7 w-7 flex items-center justify-center text-[#a0e7ff] hover:text-white cursor-pointer"
                      >
                        <ZoomOut className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPanelZoomBoost((z) => Math.min(1.6, +(z + 0.15).toFixed(2)))}
                        aria-label="Zoom in panel"
                        className="h-7 w-7 flex items-center justify-center text-[#a0e7ff] hover:text-white cursor-pointer"
                      >
                        <ZoomIn className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setMode('flip')}
                      className="shrink-0 h-7 px-2.5 rounded-sm bg-[#002f47] border border-[#a0e7ff]/60 text-[10px] font-black uppercase tracking-wider text-[#a0e7ff] hover:bg-[#a0e7ff] hover:text-[#00101b] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Full page
                    </button>
                  </div>
                </div>

                {activePanel.caption && (
                  <p className="mt-1.5 text-xs sm:text-sm leading-snug text-[#F1FAEE]">
                    {activePanel.speaker ? (
                      <span className="font-bold text-[#FFB703] mr-1.5">
                        {activePanel.speaker}:
                      </span>
                    ) : null}
                    {activePanel.caption}
                  </p>
                )}

                {/* Clickable panel stepper bar */}
                <div className="mt-2 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleLeftAction}
                    className="min-h-[34px] px-2.5 inline-flex items-center gap-1 rounded-sm text-xs font-bold uppercase text-[#cee9ff] hover:bg-[#002f47] transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    <span>Prev</span>
                  </button>

                  <div className="flex items-center gap-1.5 overflow-x-auto max-w-[55%] py-0.5">
                    {currentPanels.map((p, idx) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setPanelIndex(idx)}
                        aria-label={`Jump to panel ${idx + 1}`}
                        className={`h-2 shrink-0 rounded-full transition-all duration-200 cursor-pointer ${
                          idx === panelIndex
                            ? 'w-6 bg-[#FFB703]'
                            : 'w-2 bg-[#557a94]/60 hover:bg-[#a0e7ff]'
                        }`}
                      />
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={handleRightAction}
                    className="min-h-[34px] px-3 inline-flex items-center gap-1 rounded-sm text-xs font-black italic uppercase text-[#00101b] bg-[#FFB703] border-2 border-black hover:bg-[#ffcf40] transition-colors cursor-pointer"
                  >
                    <span>Next</span>
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* PHYSICAL 3D BOOK PAGE-FLIP MODE */
          <div
            ref={flipStageRef}
            onPointerDown={handleStagePointerDown}
            onPointerMove={handleStagePointerMove}
            onPointerUp={finishPointerDrag}
            onPointerCancel={finishPointerDrag}
            onClick={handleStageClick}
            className="flip-stage relative flex h-full w-full items-center justify-center px-2 sm:px-8 py-3 cursor-grab active:cursor-grabbing select-none"
          >
            {/* Book Frame */}
            <div
              style={{
                transform:
                  zoom > 1.01
                    ? `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`
                    : rubberBandX !== 0
                      ? `translateX(${rubberBandX}px)`
                      : undefined,
                transition:
                  rubberBandX !== 0
                    ? 'none'
                    : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
              className={`flip-book-frame relative flex items-center justify-center max-h-full will-change-transform bg-[#F1FAEE] p-1.5 sm:p-2.5 border-[6px] sm:border-[10px] border-black comic-shadow-lg ${
                useSpread
                  ? 'w-full max-w-[1160px]'
                  : 'reader-book-width w-full'
              }`}
            >
              {useSpread ? (
                /* TWO-PAGE DESKTOP SPREAD WITH REAL DOUBLE-SIDED TURNING LEAF */
                (() => {
                  const activeSpreadFlip = flipState && flipState.isSpread ? flipState : null;
                  const peelRightToLeft = activeSpreadFlip
                    ? isRtl
                      ? activeSpreadFlip.direction === 'backward'
                      : activeSpreadFlip.direction === 'forward'
                    : false;
                  const p = activeSpreadFlip ? activeSpreadFlip.progress : 0;

                  const originPair = activeSpreadFlip
                    ? getSpreadPair(activeSpreadFlip.originPage)
                    : spreadPair;
                  const targetPair = activeSpreadFlip
                    ? getSpreadPair(activeSpreadFlip.targetPage)
                    : spreadPair;

                  const baseLeftNum = activeSpreadFlip
                    ? peelRightToLeft
                      ? originPair.left
                      : targetPair.left
                    : spreadPair.left;
                  const baseRightNum = activeSpreadFlip
                    ? peelRightToLeft
                      ? targetPair.right
                      : originPair.right
                    : spreadPair.right;

                  const leafFrontNum = activeSpreadFlip
                    ? peelRightToLeft
                      ? originPair.right
                      : originPair.left
                    : null;
                  const leafBackNum = activeSpreadFlip
                    ? peelRightToLeft
                      ? targetPair.left
                      : targetPair.right
                    : null;

                  const renderSlot = (num: number | null, side: 'left' | 'right') => (
                    <div
                      className={`relative flex-1 bg-[#f0e8d5] border-y-4 border-black overflow-hidden ${
                        side === 'left' ? 'border-l-4 border-r-2' : 'border-r-4 border-l-2'
                      }`}
                    >
                      {num ? (
                        <>
                          {renderPageCanvas(num, false)}
                          <div
                            className={`absolute bottom-2 bg-white border-2 border-black px-2 py-0.5 font-headline font-black text-[11px] text-black ${
                              side === 'left' ? 'left-2' : 'right-2'
                            }`}
                          >
                            {num}
                          </div>
                        </>
                      ) : (
                        <div className="flip-paper-back flex aspect-[3/4] w-full items-center justify-center p-6 text-center">
                          <span className="font-headline font-black italic uppercase tracking-widest text-xs text-[#00101b]/25">
                            End of Issue
                          </span>
                        </div>
                      )}
                      {/* Natural spine gutter shadow */}
                      <div
                        aria-hidden="true"
                        className={`pointer-events-none absolute inset-y-0 w-10 ${
                          side === 'left' ? 'right-0 flip-shadow-left' : 'left-0 flip-shadow-right'
                        }`}
                      />
                    </div>
                  );

                  return (
                    <div className="relative flex w-full">
                      {renderSlot(baseLeftNum, 'left')}
                      {renderSlot(baseRightNum, 'right')}

                      {/* Dynamic cast shadows on stationary halves during spread flip */}
                      {activeSpreadFlip && (
                        <>
                          <div
                            aria-hidden="true"
                            style={{
                              opacity: peelRightToLeft
                                ? Math.max(0, (p - 0.5) * 1.15)
                                : (1 - p) * 0.9,
                            }}
                            className="pointer-events-none absolute inset-y-0 left-0 w-1/2 flip-under-cast-right z-[12]"
                          />
                          <div
                            aria-hidden="true"
                            style={{
                              opacity: peelRightToLeft
                                ? (1 - p) * 0.9
                                : Math.max(0, (p - 0.5) * 1.15),
                            }}
                            className="pointer-events-none absolute inset-y-0 right-0 w-1/2 flip-under-cast-left z-[12]"
                          />

                          {/* Spine-hinged curvy 10-strip turning leaf */}
                          <div
                            className={`pointer-events-none absolute inset-y-0 w-1/2 z-20 ${
                              peelRightToLeft ? 'left-1/2' : 'left-0'
                            }`}
                            style={{ transformStyle: 'preserve-3d' }}
                          >
                            <CurvedPageLeaf
                              frontImgUrl={leafFrontNum ? getPageImageUrl(leafFrontNum) : undefined}
                              backImgUrl={leafBackNum ? getPageImageUrl(leafBackNum) : undefined}
                              frontPageNum={leafFrontNum}
                              backPageNum={leafBackNum}
                              isSingleMode={false}
                              issueTitle={issue.title}
                              hingeSide={peelRightToLeft ? 'left' : 'right'}
                              progress={p}
                              grabYNorm={activeSpreadFlip.grabYNorm ?? 0.5}
                            />
                          </div>
                        </>
                      )}
                    </div>
                  );
                })()
              ) : (
                /* SINGLE-PAGE MODE (MOBILE & NARROW DESKTOP) WITH DOUBLE-SIDED CURL */
                (() => {
                  const activeSingleFlip = flipState && !flipState.isSpread ? flipState : null;
                  const p = activeSingleFlip ? activeSingleFlip.progress : 0;
                  const isForward = activeSingleFlip ? activeSingleFlip.direction === 'forward' : true;
                  const hingeLeft = !isRtl;

                  const basePageNum = activeSingleFlip
                    ? isForward
                      ? activeSingleFlip.targetPage
                      : activeSingleFlip.originPage
                    : currentPage;

                  const leafPageNum = activeSingleFlip
                    ? isForward
                      ? activeSingleFlip.originPage
                      : activeSingleFlip.targetPage
                    : currentPage;

                  const underShadowOpacity = activeSingleFlip
                    ? isForward
                      ? Math.max(0, (1 - p) * 0.92)
                      : Math.max(0, p * 0.88)
                    : 0;

                  return (
                    <div className="relative w-full">
                      {/* Stationary underneath page */}
                      <div className="relative w-full border-4 border-black overflow-hidden bg-[#F1FAEE]">
                        {renderPageCanvas(basePageNum, false)}
                        <div className="absolute bottom-2 right-2 bg-white border-2 border-black px-2 py-0.5 font-headline font-black text-[11px] text-black">
                          {basePageNum}
                        </div>

                        {/* Soft cast shadow cast onto revealed page by the curling sheet */}
                        {activeSingleFlip && (
                          <div
                            aria-hidden="true"
                            style={{ opacity: underShadowOpacity }}
                            className={`pointer-events-none absolute inset-0 ${
                              hingeLeft ? 'flip-under-cast-left' : 'flip-under-cast-right'
                            }`}
                          />
                        )}
                      </div>

                      {/* Curvy 10-strip flexible comic sheet */}
                      {activeSingleFlip && (
                        <CurvedPageLeaf
                          frontImgUrl={getPageImageUrl(leafPageNum)}
                          frontPageNum={leafPageNum}
                          isSingleMode={true}
                          issueTitle={issue.title}
                          hingeSide={hingeLeft ? 'left' : 'right'}
                          progress={isForward ? p : 1 - p}
                          grabYNorm={activeSingleFlip.grabYNorm ?? 0.5}
                        />
                      )}
                    </div>
                  );
                })()
              )}
            </div>

            {/* Subtle desktop prev/next arrows */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleLeftAction();
              }}
              disabled={isRtl ? currentPage >= totalPages : currentPage <= 1}
              aria-label="Previous page"
              className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 h-12 w-12 items-center justify-center rounded-full bg-black/50 border border-white/12 text-white hover:bg-black/78 disabled:opacity-20 disabled:cursor-not-allowed transition-all"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleRightAction();
              }}
              disabled={isRtl ? currentPage <= 1 : currentPage >= totalPages}
              aria-label="Next page"
              className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 h-12 w-12 items-center justify-center rounded-full bg-black/50 border border-white/12 text-white hover:bg-black/78 disabled:opacity-20 disabled:cursor-not-allowed transition-all"
            >
              <ChevronRight className="h-6 w-6" />
            </button>

            {/* Quick zoom reset chip when zoomed in */}
            {zoom > 1.05 && (
              <div className="absolute bottom-4 right-4 flex items-center gap-1 rounded-full bg-black/75 border border-white/15 p-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setZoom((z) => {
                      const next = Math.max(1, z - 0.5);
                      if (next <= 1.02) setPan({ x: 0, y: 0 });
                      return next;
                    });
                  }}
                  aria-label="Zoom out"
                  className="h-9 w-9 flex items-center justify-center rounded-full text-white hover:bg-white/15"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>
                <span className="px-1.5 text-xs font-mono tabular-nums text-white">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setZoom((z) => Math.min(2.6, z + 0.5));
                  }}
                  aria-label="Zoom in"
                  className="h-9 w-9 flex items-center justify-center rounded-full text-white hover:bg-white/15"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Bottom Scrubber & Thumb Action Bar */}
      <footer
        className={`relative z-30 shrink-0 bg-[#001c2c]/95 backdrop-blur-sm sm:backdrop-blur-md border-t-4 border-[#002f47] px-3 sm:px-6 pt-2 pb-safe transition-all duration-200 ${
          showChrome ? 'translate-y-0 opacity-100' : 'translate-y-full opacity-0 pointer-events-none'
        }`}
      >
        <div className="mx-auto max-w-4xl space-y-1.5">
          {/* Page scrubber */}
          <div className="flex items-center gap-3">
            <span className="w-14 text-right font-headline font-black italic text-xs tabular-nums text-[#FFB703]">
              {currentPage} / {totalPages}
            </span>
            <input
              type="range"
              min={1}
              max={totalPages}
              value={currentPage}
              onChange={(e) => turnToPage(Number(e.target.value), false)}
              aria-label="Scrub comic pages"
              className="reader-scrubber flex-1"
            />
            <span className="w-10 text-xs font-mono font-bold tabular-nums text-[#a0e7ff]">
              {progressPct}%
            </span>
          </div>

          {/* Mobile Thumb-Zone Action Row */}
          <div className="flex items-center justify-between gap-1 md:hidden">
            {(
              [
                { id: 'flip', label: 'Flip', icon: BookOpen },
                { id: 'panel', label: 'Panels', icon: LayoutPanelTop },
                { id: 'scroll', label: 'Scroll', icon: ScrollText },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setMode(id);
                  if (id === 'panel') setPanelIndex(0);
                }}
                className={`min-h-[44px] flex-1 flex flex-col items-center justify-center gap-0.5 rounded text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer ${
                  mode === id
                    ? 'text-[#FFB703] bg-[#002f47] border-b-4 border-[#FFB703]'
                    : 'text-[#a0e7ff] opacity-75 hover:opacity-100'
                }`}
              >
                <Icon className="h-4.5 w-4.5" />
                <span>{label}</span>
              </button>
            ))}

            <button
              type="button"
              onClick={() => setActiveSheet((s) => (s === 'pages' ? null : 'pages'))}
              className={`min-h-[44px] flex-1 flex flex-col items-center justify-center gap-0.5 rounded text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer ${
                activeSheet === 'pages'
                  ? 'text-[#FFB703] bg-[#002f47] border-b-4 border-[#FFB703]'
                  : 'text-[#a0e7ff] opacity-75 hover:opacity-100'
              }`}
            >
              <Grid2x2 className="h-4.5 w-4.5" />
              <span>Pages</span>
            </button>
          </div>

          {/* Desktop subtle footer row */}
          <div className="hidden md:flex items-center justify-between text-[11px] text-[#9C9991] pb-1">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => setActiveSheet('pages')}
                className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
              >
                <Grid2x2 className="h-3.5 w-3.5" />
                <span>Pages</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveSheet('bookmarks')}
                className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
              >
                <Bookmark className="h-3.5 w-3.5" />
                <span>Bookmarks ({issueBookmarks.length})</span>
              </button>
              {isWideDesktop && mode === 'flip' && totalPages > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdatePreferences({ spreadOnDesktop: !preferences.spreadOnDesktop })
                  }
                  className={`inline-flex items-center gap-1.5 transition-colors ${
                    preferences.spreadOnDesktop ? 'text-[#E87A6B]' : 'hover:text-white'
                  }`}
                >
                  <Columns2 className="h-3.5 w-3.5" />
                  <span>{preferences.spreadOnDesktop ? 'Single page' : 'Two-page spread'}</span>
                </button>
              )}
            </div>

            <span className="font-mono text-[10px] text-[#7D7A73]">
              Arrows to flip · P for panels · Space for next · Esc to exit
            </span>
          </div>
        </div>
      </footer>

      {/* Bottom Sheet Drawer: Pages / Bookmarks / Settings */}
      {activeSheet && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveSheet(null);
          }}
        >
          <div className="w-full max-w-2xl rounded-t-3xl bg-[#1A1C21] border-t border-x border-white/12 max-h-[80vh] flex flex-col overflow-hidden animate-sheet-in pb-safe">
            <div className="flex justify-center pt-3">
              <div className="h-1.5 w-10 rounded-full bg-white/20" />
            </div>

            <div className="flex items-center justify-between px-5 pt-3 pb-3 border-b-2 border-[#002f47] bg-[#001523]">
              <div className="flex items-center gap-1 p-1 rounded bg-[#00101b] border-2 border-[#002f47]">
                {(
                  [
                    { id: 'pages', label: 'PAGES' },
                    { id: 'bookmarks', label: `BOOKMARKS (${issueBookmarks.length})` },
                    { id: 'settings', label: 'SETTINGS' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveSheet(tab.id)}
                    className={`h-8 px-3 rounded-sm text-xs font-black italic tracking-wider transition-colors whitespace-nowrap cursor-pointer ${
                      activeSheet === tab.id
                        ? 'bg-[#FFB703] text-[#00101b]'
                        : 'text-[#8bafcc] hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setActiveSheet(null)}
                aria-label="Close panel"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-[#A7A49C] hover:text-white hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto scrollbar-subtle p-5">
              {activeSheet === 'pages' && (
                <div className="space-y-5">
                  {issue.chapters && issue.chapters.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-[11px] font-black uppercase tracking-widest text-[#FFB703]">
                        Jump To Story
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {issue.chapters.map((ch) => {
                          const isCurrent = activeChapter?.pageNumber === ch.pageNumber;
                          return (
                            <button
                              key={ch.pageNumber}
                              type="button"
                              onClick={() => {
                                turnToPage(ch.pageNumber, false, 0);
                                setActiveSheet(null);
                              }}
                              className={`min-h-[36px] px-3 rounded border-2 border-black text-xs font-bold transition-colors cursor-pointer ${
                                isCurrent
                                  ? 'bg-[#FFB703] text-[#00101b]'
                                  : 'bg-[#002f47] text-[#cee9ff] hover:bg-[#E63946] hover:text-white'
                              }`}
                            >
                              <span>{ch.title}</span>
                              <span className="ml-1.5 font-mono text-[10px] opacity-80">
                                p.{ch.pageNumber}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3">
                    {Array.from({ length: totalPages }, (_, idx) => {
                      const pNum = idx + 1;
                      const thumb = getPageImageUrl(pNum);
                      const isActive = pNum === currentPage;
                      const hasMark = issueBookmarks.some((b) => b.pageNumber === pNum);
                      return (
                        <button
                          key={pNum}
                          type="button"
                          onClick={() => {
                            turnToPage(pNum, false, 0);
                            setActiveSheet(null);
                          }}
                          className={`group text-left rounded overflow-hidden border-2 transition-all cursor-pointer ${
                            isActive
                              ? 'border-[#FFB703] ring-2 ring-[#FFB703]/40'
                              : 'border-[#557a94]/60 hover:border-[#a0e7ff]'
                          }`}
                        >
                          <div className="relative">
                            <LazyPageThumb
                              pageNum={pNum}
                              thumbUrl={thumb}
                              onVisible={handleThumbVisible}
                            />
                            {hasMark && (
                              <span className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#E63946] text-white border border-black">
                                <Bookmark className="h-3 w-3 fill-current" />
                              </span>
                            )}
                          </div>
                          <div className="px-2 py-1 text-[11px] font-mono font-bold tabular-nums text-[#cee9ff] bg-[#001523]">
                            p.{pNum}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {activeSheet === 'bookmarks' && (
                <div className="space-y-4">
                  <form onSubmit={handleAddBookmarkNote} className="flex gap-2">
                    <input
                      type="text"
                      value={bookmarkDraft}
                      onChange={(e) => setBookmarkDraft(e.target.value)}
                      placeholder={`Add a note for page ${currentPage}...`}
                      className="flex-1 h-11 rounded-lg bg-[#121316] border border-white/15 px-3.5 text-sm text-white placeholder:text-[#7D7A73] focus:border-[#C83E2B] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="min-h-[44px] px-4 rounded-lg bg-[#C83E2B] text-white text-xs font-semibold hover:bg-[#B23523] whitespace-nowrap"
                    >
                      Save page {currentPage}
                    </button>
                  </form>

                  {issueBookmarks.length === 0 ? (
                    <p className="py-8 text-center text-sm text-[#9C9991]">
                      No bookmarks saved for this comic yet.
                    </p>
                  ) : (
                    <ul className="divide-y divide-white/8">
                      {issueBookmarks.map((b) => (
                        <li
                          key={b.id}
                          className="flex items-center justify-between gap-3 py-3"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              turnToPage(b.pageNumber, false);
                              setActiveSheet(null);
                            }}
                            className="flex-1 text-left min-w-0"
                          >
                            <p className="text-sm font-semibold text-white font-mono tabular-nums">
                              Page {b.pageNumber}
                            </p>
                            <p className="text-xs text-[#A7A49C] truncate">
                              {b.note || 'Saved reading spot'}
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleBookmark(b.pageNumber)}
                            className="min-h-[40px] px-3 rounded-lg text-xs text-[#E87A6B] hover:bg-white/8 transition-colors"
                          >
                            Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {activeSheet === 'settings' && (
                <div className="space-y-5">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-white">Reading direction</p>
                      <p className="text-xs text-[#9C9991]">
                        Choose standard Western (LTR) or Manga (RTL) page order.
                      </p>
                    </div>
                    <div className="flex gap-1 p-1 rounded-lg bg-white/8 shrink-0">
                      {(['ltr', 'rtl'] as ReadingDirection[]).map((dir) => (
                        <button
                          key={dir}
                          type="button"
                          onClick={() => onDirectionChange(issue.id, dir)}
                          className={`h-9 px-3 rounded-md text-xs font-mono uppercase transition-colors ${
                            issue.readingDirection === dir
                              ? 'bg-[#C83E2B] text-white'
                              : 'text-[#BDB9B0] hover:text-white'
                          }`}
                        >
                          {dir}
                        </button>
                      ))}
                    </div>
                  </div>

                  {issue.source === 'illustrated' && (
                    <div className="flex items-center justify-between gap-4 pt-4 border-t border-white/8">
                      <div>
                        <p className="text-sm font-semibold text-white">Speech bubbles & lettering</p>
                        <p className="text-xs text-[#9C9991]">
                          Toggle crisp dialogue balloons over the ink artwork.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdatePreferences({ showLettering: !preferences.showLettering })
                        }
                        className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold transition-colors ${
                          preferences.showLettering
                            ? 'bg-[#C83E2B] text-white'
                            : 'bg-white/10 text-[#CFCBC2]'
                        }`}
                      >
                        {preferences.showLettering ? 'Visible' : 'Hidden'}
                      </button>
                    </div>
                  )}

                  {issue.source === 'pdf' && (
                    <div className="pt-4 border-t border-white/8 space-y-2.5">
                      <div>
                        <p className="text-sm font-semibold text-white">PDF panel grid</p>
                        <p className="text-xs text-[#9C9991]">
                          Defines how Panel View zooms across imported PDF pages.
                        </p>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5 p-1 rounded-lg bg-white/8">
                        {(['2x2', '2x3', '3x2', '1x1'] as PanelGridPreset[]).map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => {
                              setPdfGrid(preset);
                              setPanelModeGrid(preset);
                              setPanelIndex(0);
                              setPanelZoomBoost(1);
                              onUpdatePreferences({ pdfPanelGrid: preset });
                            }}
                            className={`h-9 rounded-md text-xs font-mono font-medium transition-colors ${
                              pdfGrid === preset
                                ? 'bg-[#C83E2B] text-white'
                                : 'text-[#BDB9B0] hover:text-white'
                            }`}
                          >
                            {preset === '1x1' ? 'Full' : preset}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-4 pt-4 border-t border-white/8">
                    <div>
                      <p className="text-sm font-semibold text-white">App appearance</p>
                      <p className="text-xs text-[#9C9991]">
                        Switch the library shelf between Paper Light and Midnight Dark.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdatePreferences({
                          theme: preferences.theme === 'dark' ? 'light' : 'dark',
                        })
                      }
                      className="min-h-[40px] inline-flex items-center gap-2 px-4 rounded-lg bg-white/10 text-xs font-semibold text-white hover:bg-white/18 transition-colors"
                    >
                      {preferences.theme === 'dark' ? (
                        <>
                          <Sun className="h-4 w-4" />
                          <span>Paper Light</span>
                        </>
                      ) : (
                        <>
                          <Moon className="h-4 w-4" />
                          <span>Midnight</span>
                        </>
                      )}
                    </button>
                  </div>

                  {issue.source === 'illustrated' && (
                    <div className="flex items-center justify-between gap-4 pt-4 border-t border-white/8">
                      <div>
                        <p className="text-sm font-semibold text-white">Export issue as PDF</p>
                        <p className="text-xs text-[#9C9991]">
                          Download a real multi-page PDF copy to read offline or re-import.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleExportPdf}
                        disabled={exportingPdf}
                        className="min-h-[40px] inline-flex items-center gap-2 px-4 rounded-lg bg-white text-[#1A1917] text-xs font-semibold hover:bg-[#ECE8DF] disabled:opacity-60 transition-colors whitespace-nowrap"
                      >
                        {exportingPdf ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Download className="h-4 w-4" />
                        )}
                        <span>Download PDF</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
