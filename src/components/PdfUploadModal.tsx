import { useEffect, useRef, useState } from 'react';
import { Download, FileUp, Loader2, X } from 'lucide-react';
import {
  ComicGenre,
  ComicIssue,
  PanelGridPreset,
  ReadingDirection,
  UpcomingComic,
} from '../types/comic';
import { extractPdfMetadata } from '../lib/pdfService';
import { storePdfBlob } from '../lib/storage';

interface PdfUploadModalProps {
  open: boolean;
  prefillUpcoming?: UpcomingComic | null;
  onClose: () => void;
  onImported: (issue: ComicIssue, linkedUpcomingId?: string) => void;
  onDownloadSamplePdf: () => Promise<void>;
}

const GENRES: ComicGenre[] = ['Action', 'Mythology', 'Thriller', 'Comedy', 'Horror'];

export function PdfUploadModal({
  open,
  prefillUpcoming,
  onClose,
  onImported,
  onDownloadSamplePdf,
}: PdfUploadModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [writer, setWriter] = useState('');
  const [genre, setGenre] = useState<ComicGenre>('Action');
  const [direction, setDirection] = useState<ReadingDirection>('ltr');
  const [panelGrid, setPanelGrid] = useState<PanelGridPreset>('2x2');
  const [busy, setBusy] = useState(false);
  const [busyStage, setBusyStage] = useState<string>('');
  const [downloadingSample, setDownloadingSample] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open && prefillUpcoming) {
      setTitle(prefillUpcoming.title);
      setGenre(prefillUpcoming.genre);
    }
  }, [open, prefillUpcoming]);

  if (!open) return null;

  const cleanFileName = (name: string) =>
    name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();

  const handleFilePick = (file: File | null) => {
    setError(null);
    if (!file) return;
    const isPdf =
      file.type === 'application/pdf' ||
      file.type === 'application/x-pdf' ||
      file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      setError('Please select a valid PDF comic book file.');
      return;
    }
    setSelectedFile(file);
    if (!title.trim()) {
      setTitle(cleanFileName(file.name));
    }
  };

  const resetAndClose = () => {
    setSelectedFile(null);
    setTitle('');
    setWriter('');
    setGenre('Action');
    setError(null);
    setBusy(false);
    setBusyStage('');
    setDragActive(false);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Choose a PDF file from your device first.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setBusyStage('Reading PDF pages...');
      const { pageCount, coverUrl } = await extractPdfMetadata(selectedFile);

      const id = `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setBusyStage('Saving for smooth reading...');
      const { persisted } = await storePdfBlob(id, selectedFile);

      const issue: ComicIssue = {
        id,
        title: (title.trim() || cleanFileName(selectedFile.name) || 'Untitled Comic').toUpperCase(),
        series: persisted ? 'Uploaded PDF' : 'Session PDF',
        issueNumber: 1,
        writer: writer.trim() || 'Local PDF',
        artist: 'PDF Edition',
        year: new Date().getFullYear(),
        genre,
        rating: 4.8,
        badge: 'PDF',
        synopsis: persisted
          ? `Imported from ${selectedFile.name} (${pageCount} pages). Stored locally on this device for offline reading with curved 3D page-flip and panel zoom.`
          : `Opened from ${selectedFile.name} (${pageCount} pages). Ready in session memory with curved 3D page-flip and panel zoom (browser storage quota was full for persistent offline save).`,
        pageCount,
        coverUrl: prefillUpcoming?.fallbackCoverUrl || coverUrl,
        accentHex: '#FFB703',
        source: 'pdf',
        readingDirection: direction,
        defaultPanelGrid: panelGrid,
        importedAt: Date.now(),
        fileSizeBytes: selectedFile.size,
      };

      setBusyStage('Opening reader...');
      onImported(issue, prefillUpcoming?.id);
      resetAndClose();
    } catch (err) {
      const detail = err instanceof Error ? err.message : '';
      if (/password/i.test(detail)) {
        setError('This PDF is password-protected. Please unlock it first and try again.');
      } else {
        setError(
          detail ||
            'Could not read this PDF file. Please verify it is a valid, unencrypted comic PDF.',
        );
      }
    } finally {
      setBusy(false);
      setBusyStage('');
    }
  };

  const handleSampleDownload = async () => {
    setDownloadingSample(true);
    setError(null);
    try {
      await onDownloadSamplePdf();
    } catch {
      setError('Unable to download sample PDF right now.');
    } finally {
      setDownloadingSample(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#00101b]/85 backdrop-blur-none sm:backdrop-blur-sm p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) resetAndClose();
      }}
    >
      <div className="dynamic-modal-height w-full max-w-lg rounded-md bg-[#001c2c] border-4 border-[#000000] comic-shadow-lg overflow-hidden animate-sheet-in overflow-y-auto pb-safe relative">
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 pt-5 pb-4 bg-[#002234] border-b-4 border-[#000000]">
          <div className="min-w-0 flex-1">
            <h2
              id="import-modal-title"
              className="font-headline text-2xl font-black italic uppercase tracking-tight text-[#FFB703]"
            >
              Upload Comic PDF
            </h2>
            <p className="mt-0.5 text-xs font-medium text-[#8bafcc]">
              Works with large scanned issues (30MB–80MB+) · curved flip &amp; panel zoom.
            </p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            disabled={busy}
            aria-label="Close upload dialog"
            className="min-h-[44px] min-w-[44px] shrink-0 flex items-center justify-center rounded bg-[#E63946] border-2 border-black text-white comic-shadow-sm hover:opacity-90 transition-opacity cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 halftone-subtle">
          {/* Drop zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              handleFilePick(e.dataTransfer.files?.[0] ?? null);
            }}
            onClick={() => inputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                inputRef.current?.click();
              }
            }}
            className={`cursor-pointer rounded border-4 border-dashed p-6 text-center transition-colors ${
              dragActive
                ? 'border-[#FFB703] bg-[#FFB703]/10'
                : 'border-[#557a94] bg-[#001523] hover:border-[#FFB703]'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="sr-only"
              onChange={(e) => handleFilePick(e.target.files?.[0] ?? null)}
            />
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded bg-[#FFB703] border-2 border-black text-[#00101b] comic-shadow-sm">
              <FileUp className="h-6 w-6" />
            </div>
            {selectedFile ? (
              <div>
                <p className="text-sm font-extrabold uppercase text-white truncate">
                  {selectedFile.name}
                </p>
                <p className="mt-1 text-xs font-mono tabular-nums text-[#a0e7ff]">
                  {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB · Click to change file
                </p>
              </div>
            ) : (
              <div>
                <p className="text-sm font-extrabold uppercase tracking-wide text-white">
                  Drop a comic PDF here or tap to browse
                </p>
                <p className="mt-1 text-xs text-[#8bafcc]">
                  Supports graphic novels, Indian pulp scans, and large manga PDFs
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-bold uppercase tracking-wider text-[#a0e7ff]">
                Comic Title
              </span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. NAGAYAN: RAN KAND"
                className="w-full h-11 rounded bg-[#001523] border-2 border-[#002f47] px-3.5 text-sm font-bold text-white placeholder:text-[#557a94] focus:border-[#E63946] focus:outline-none"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-bold uppercase tracking-wider text-[#a0e7ff]">
                Genre
              </span>
              <select
                value={genre}
                onChange={(e) => setGenre(e.target.value as ComicGenre)}
                className="w-full h-11 rounded bg-[#001523] border-2 border-[#002f47] px-3 text-sm font-bold text-white focus:border-[#E63946] focus:outline-none"
              >
                {GENRES.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-bold uppercase tracking-wider text-[#a0e7ff]">
                Creator / Publisher
              </span>
              <input
                type="text"
                value={writer}
                onChange={(e) => setWriter(e.target.value)}
                placeholder="Optional"
                className="w-full h-11 rounded bg-[#001523] border-2 border-[#002f47] px-3.5 text-sm font-bold text-white placeholder:text-[#557a94] focus:border-[#E63946] focus:outline-none"
              />
            </label>

            <div className="space-y-1.5">
              <span className="text-xs font-bold uppercase tracking-wider text-[#a0e7ff]">
                Direction
              </span>
              <div className="grid grid-cols-2 gap-1 p-1 rounded bg-[#001523] border-2 border-[#002f47]">
                <button
                  type="button"
                  onClick={() => setDirection('ltr')}
                  className={`h-8 rounded-sm text-xs font-black uppercase transition-colors cursor-pointer ${
                    direction === 'ltr'
                      ? 'bg-[#FFB703] text-[#00101b]'
                      : 'text-[#8bafcc] hover:text-white'
                  }`}
                >
                  LTR
                </button>
                <button
                  type="button"
                  onClick={() => setDirection('rtl')}
                  className={`h-8 rounded-sm text-xs font-black uppercase transition-colors cursor-pointer ${
                    direction === 'rtl'
                      ? 'bg-[#FFB703] text-[#00101b]'
                      : 'text-[#8bafcc] hover:text-white'
                  }`}
                >
                  RTL
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-[#a0e7ff]">
              Default Panel Grid
            </span>
            <div className="grid grid-cols-4 gap-1.5 p-1 rounded bg-[#001523] border-2 border-[#002f47]">
              {(['2x2', '2x3', '3x2', '1x1'] as PanelGridPreset[]).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setPanelGrid(preset)}
                  className={`h-9 rounded-sm text-xs font-mono font-bold transition-colors cursor-pointer ${
                    panelGrid === preset
                      ? 'bg-[#E63946] text-white'
                      : 'text-[#8bafcc] hover:text-white'
                  }`}
                >
                  {preset === '1x1' ? 'FULL' : preset}
                </button>
              ))}
            </div>
          </div>

          {busy && busyStage && (
            <div className="flex items-center gap-2.5 rounded border-2 border-[#FFB703] bg-[#001523] px-3.5 py-2.5 text-xs font-bold uppercase tracking-wider text-[#FFB703]">
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
              <span>{busyStage}</span>
            </div>
          )}

          {error && (
            <p className="text-sm text-[#ff8d8c] font-bold" role="alert">
              {error}
            </p>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-4 border-t-2 border-[#002f47]">
            <button
              type="button"
              onClick={handleSampleDownload}
              disabled={downloadingSample || busy}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 text-xs font-black uppercase tracking-wider text-[#a0e7ff] hover:text-[#FFB703] transition-colors cursor-pointer"
            >
              {downloadingSample ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              <span>Sample PDF</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={resetAndClose}
                disabled={busy}
                className="min-h-[44px] px-4 rounded bg-[#002f47] border-2 border-black text-xs font-black uppercase text-white hover:bg-[#003b59] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || !selectedFile}
                className="min-h-[44px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-5 rounded bg-[#FFB703] border-2 border-black text-[#00101b] text-xs font-black italic uppercase tracking-wider comic-shadow-sm comic-shadow-hover disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {busy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Importing...</span>
                  </>
                ) : (
                  <span>Add To Shelf</span>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
