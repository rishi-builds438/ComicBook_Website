import { useEffect, useRef, useState } from 'react';
import { CalendarClock, FileUp, ImagePlus, Loader2, X } from 'lucide-react';
import { ComicGenre, ComicIssue, UpcomingComic } from '../types/comic';
import { extractPdfMetadata } from '../lib/pdfService';
import { compressPosterToDataUrl, storePdfBlob } from '../lib/storage';

interface ScheduleComicModalProps {
  open: boolean;
  editingItem?: UpcomingComic | null;
  onClose: () => void;
  onSaveUpcoming: (item: UpcomingComic, attachedIssue?: ComicIssue) => void;
}

const GENRES: ComicGenre[] = ['Action', 'Mythology', 'Thriller', 'Comedy', 'Horror'];

const ACCENT_BY_GENRE: Record<ComicGenre, string> = {
  Action: '#FFB703',
  Mythology: '#219EBC',
  Thriller: '#a0e7ff',
  Comedy: '#FFB703',
  Horror: '#E63946',
};

function toDateTimeLocalValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function defaultReleaseMs(): number {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(18, 0, 0, 0);
  return d.getTime();
}

function formatPreviewCountdown(targetMs: number, nowMs: number): string {
  const diff = targetMs - nowMs;
  if (diff <= 0) return 'Drops immediately (LIVE NOW)';
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff / 3600000) % 24);
  const mins = Math.floor((diff / 60000) % 60);
  const secs = Math.floor((diff / 1000) % 60);
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  parts.push(`${String(hours).padStart(2, '0')}h`);
  parts.push(`${String(mins).padStart(2, '0')}m`);
  parts.push(`${String(secs).padStart(2, '0')}s`);
  return `Countdown: ${parts.join(' ')}`;
}

export function ScheduleComicModal({
  open,
  editingItem,
  onClose,
  onSaveUpcoming,
}: ScheduleComicModalProps) {
  const posterInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  const [posterFile, setPosterFile] = useState<File | null>(null);
  const [posterPreview, setPosterPreview] = useState<string>('');
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [hindiTitle, setHindiTitle] = useState('');
  const [series, setSeries] = useState('');
  const [genre, setGenre] = useState<ComicGenre>('Action');
  const [synopsis, setSynopsis] = useState('');
  const [releaseLocal, setReleaseLocal] = useState(() => toDateTimeLocalValue(defaultReleaseMs()));
  const [dragActive, setDragActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (editingItem) {
      setPosterFile(null);
      setPosterPreview(editingItem.fallbackCoverUrl);
      setPdfFile(null);
      setTitle(editingItem.title);
      setHindiTitle(editingItem.hindiTitle);
      setSeries(editingItem.series);
      setGenre(editingItem.genre);
      setSynopsis(editingItem.synopsis);
      setReleaseLocal(toDateTimeLocalValue(editingItem.releaseAt ?? defaultReleaseMs()));
    } else {
      setPosterFile(null);
      setPosterPreview('');
      setPdfFile(null);
      setTitle('');
      setHindiTitle('');
      setSeries('');
      setGenre('Action');
      setSynopsis('');
      setReleaseLocal(toDateTimeLocalValue(defaultReleaseMs()));
    }
    setError(null);
    setBusy(false);
    setBusyLabel('');
    setDragActive(false);
  }, [editingItem, open]);

  useEffect(() => {
    return () => {
      if (posterPreview && posterPreview.startsWith('blob:')) {
        URL.revokeObjectURL(posterPreview);
      }
    };
  }, [posterPreview]);

  if (!open) return null;

  const parsedTargetMs = releaseLocal ? new Date(releaseLocal).getTime() : NaN;
  const isValidDate = Number.isFinite(parsedTargetMs);

  const handlePosterPick = (file: File | null) => {
    setError(null);
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please upload a valid image poster (JPG, PNG, or WebP).');
      return;
    }
    if (posterPreview && posterPreview.startsWith('blob:')) {
      URL.revokeObjectURL(posterPreview);
    }
    setPosterFile(file);
    setPosterPreview(URL.createObjectURL(file));
    if (!title.trim()) {
      setTitle(
        file.name
          .replace(/\.[^/.]+$/, '')
          .replace(/[_-]+/g, ' ')
          .trim()
          .toUpperCase(),
      );
    }
  };

  const handlePdfPick = (file: File | null) => {
    setError(null);
    if (!file) return;
    const isPdf =
      file.type === 'application/pdf' ||
      file.type === 'application/x-pdf' ||
      file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      setError('Please attach a valid PDF comic file.');
      return;
    }
    setPdfFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!posterPreview && !posterFile) {
      setError('Upload a comic poster image first.');
      return;
    }
    if (!title.trim()) {
      setError('Enter the upcoming comic title.');
      return;
    }
    if (!isValidDate) {
      setError('Choose a valid release date and time.');
      return;
    }

    setBusy(true);
    try {
      let coverDataUrl = editingItem?.fallbackCoverUrl ?? '';
      if (posterFile) {
        setBusyLabel('Optimizing poster image...');
        coverDataUrl = await compressPosterToDataUrl(posterFile, 640, 0.82);
      }

      let linkedIssueId = editingItem?.linkedIssueId;
      let attachedIssue: ComicIssue | undefined;

      if (pdfFile) {
        setBusyLabel('Reading attached comic PDF...');
        const { pageCount, coverUrl: pdfCover } = await extractPdfMetadata(pdfFile);
        const newIssueId = `sched-pdf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        setBusyLabel('Saving PDF locally...');
        const { persisted } = await storePdfBlob(newIssueId, pdfFile);
        linkedIssueId = newIssueId;
        attachedIssue = {
          id: newIssueId,
          title: title.trim().toUpperCase(),
          series: series.trim() || 'Scheduled Release',
          issueNumber: 1,
          writer: 'Upcoming Drop',
          artist: 'Comic Edition',
          year: new Date(parsedTargetMs).getFullYear(),
          genre,
          rating: 5.0,
          badge: 'NEW',
          synopsis:
            synopsis.trim() ||
            `Scheduled release attached from ${pdfFile.name} (${pageCount} pages).`,
          pageCount,
          coverUrl: coverDataUrl || pdfCover,
          accentHex: ACCENT_BY_GENRE[genre],
          source: 'pdf',
          readingDirection: 'ltr',
          defaultPanelGrid: '2x2',
          importedAt: Date.now(),
          fileSizeBytes: pdfFile.size,
          ...(persisted ? {} : {}),
        };
      }

      const id =
        editingItem?.id ?? `upcoming-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const isLive = parsedTargetMs <= Date.now();
      const daysOffset = Math.max(0, Math.ceil((parsedTargetMs - Date.now()) / 86400000));

      const item: UpcomingComic = {
        id,
        title: title.trim().toUpperCase(),
        hindiTitle: hindiTitle.trim(),
        series: series.trim() || 'Scheduled Drop',
        genre,
        releaseLabel: new Date(parsedTargetMs).toLocaleString(undefined, {
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        }),
        releaseDaysOffset: daysOffset,
        releaseAt: parsedTargetMs,
        synopsis:
          synopsis.trim() ||
          `Scheduled for release on ${new Date(parsedTargetMs).toLocaleString()}. Countdown active until launch!`,
        statusTag: isLive ? 'LIVE NOW' : 'SCHEDULED',
        fallbackCoverUrl: coverDataUrl,
        accentHex: ACCENT_BY_GENRE[genre],
        baseHype: editingItem?.baseHype ?? 1,
        isCustom: true,
        linkedIssueId,
      };

      onSaveUpcoming(item, attachedIssue);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not save this upcoming release. Please try again.',
      );
    } finally {
      setBusy(false);
      setBusyLabel('');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#00101b]/88 backdrop-blur-none sm:backdrop-blur-sm p-0 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="schedule-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="dynamic-modal-height w-full max-w-xl rounded-md bg-[#001c2c] border-4 border-black comic-shadow-lg overflow-hidden animate-sheet-in flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 bg-[#002234] border-b-4 border-black shrink-0">
          <div>
            <h2
              id="schedule-modal-title"
              className="font-headline text-xl sm:text-2xl font-black italic uppercase tracking-tight text-[#FFB703]"
            >
              {editingItem ? 'Edit Scheduled Drop' : 'Upload Upcoming Poster'}
            </h2>
            <p className="text-xs text-[#8bafcc]">
              Set the exact release date &amp; time — the live countdown starts immediately.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded bg-[#E63946] border-2 border-black text-white shrink-0 cursor-pointer disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto scrollbar-subtle p-5 space-y-4">
          {error && (
            <div className="rounded-sm bg-[#E63946]/20 border-2 border-[#E63946] px-3 py-2 text-xs font-bold text-[#ffd2c8]">
              {error}
            </div>
          )}

          {/* Poster Dropzone + Preview */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                handlePosterPick(e.dataTransfer.files?.[0] ?? null);
              }}
              onClick={() => posterInputRef.current?.click()}
              className={`sm:col-span-5 relative aspect-[3/4] max-h-[240px] w-full mx-auto overflow-hidden border-4 border-dashed flex flex-col items-center justify-center text-center cursor-pointer transition-colors ${
                dragActive
                  ? 'border-[#FFB703] bg-[#FFB703]/15'
                  : 'border-[#557a94] bg-[#00101b] hover:border-[#FFB703]'
              }`}
            >
              <input
                ref={posterInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => handlePosterPick(e.target.files?.[0] ?? null)}
              />
              {posterPreview ? (
                <>
                  <img
                    src={posterPreview}
                    alt="Upcoming comic poster preview"
                    className="h-full w-full object-cover object-top"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-black/80 py-1.5 text-[10px] font-black uppercase tracking-wider text-[#FFB703]">
                    Tap to change poster
                  </div>
                </>
              ) : (
                <div className="p-4 flex flex-col items-center gap-2 text-[#a0e7ff]">
                  <ImagePlus className="h-8 w-8 text-[#FFB703]" />
                  <p className="font-headline font-black uppercase text-xs text-white">
                    Upload Poster
                  </p>
                  <p className="text-[10px] text-[#8bafcc]">JPG, PNG or WebP</p>
                </div>
              )}
            </div>

            <div className="sm:col-span-7 space-y-3">
              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-[#a0e7ff] mb-1">
                  Comic Title *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. NAGAYAN: SAMAR KAND"
                  className="w-full h-10 rounded-sm bg-[#00101b] border-2 border-[#557a94] px-3 text-sm font-bold text-white placeholder:text-[#557a94] focus:border-[#FFB703] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-[#a0e7ff] mb-1">
                  Subtitle / Hindi Name (Optional)
                </label>
                <input
                  type="text"
                  value={hindiTitle}
                  onChange={(e) => setHindiTitle(e.target.value)}
                  placeholder="e.g. महायुद्ध का आरंभ"
                  className="w-full h-10 rounded-sm bg-[#00101b] border-2 border-[#557a94] px-3 text-sm text-white placeholder:text-[#557a94] focus:border-[#FFB703] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-[#a0e7ff] mb-1">
                    Series / Part
                  </label>
                  <input
                    type="text"
                    value={series}
                    onChange={(e) => setSeries(e.target.value)}
                    placeholder="Part 7"
                    className="w-full h-10 rounded-sm bg-[#00101b] border-2 border-[#557a94] px-3 text-xs font-bold text-white placeholder:text-[#557a94] focus:border-[#FFB703] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-[#a0e7ff] mb-1">
                    Genre
                  </label>
                  <select
                    value={genre}
                    onChange={(e) => setGenre(e.target.value as ComicGenre)}
                    className="w-full h-10 rounded-sm bg-[#00101b] border-2 border-[#557a94] px-2.5 text-xs font-bold text-white focus:border-[#FFB703] focus:outline-none"
                  >
                    {GENRES.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* Exact Release Date & Time with Live Countdown Preview */}
          <div className="rounded-sm bg-[#001523] border-2 border-[#FFB703]/80 p-3.5 space-y-2">
            <label className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-[#FFB703]">
              <CalendarClock className="h-4 w-4" />
              <span>Release Date &amp; Time *</span>
            </label>
            <input
              type="datetime-local"
              required
              value={releaseLocal}
              onChange={(e) => setReleaseLocal(e.target.value)}
              className="w-full h-11 rounded-sm bg-[#00101b] border-2 border-[#557a94] px-3 font-mono text-sm font-bold text-white focus:border-[#FFB703] focus:outline-none [color-scheme:dark]"
            />
            {isValidDate && (
              <p className="font-mono text-xs font-bold text-[#a0e7ff] tabular-nums">
                {formatPreviewCountdown(parsedTargetMs, nowMs)}
              </p>
            )}
          </div>

          {/* Synopsis */}
          <div>
            <label className="block text-[10px] font-black uppercase tracking-widest text-[#a0e7ff] mb-1">
              Short Teaser Description
            </label>
            <textarea
              rows={2}
              value={synopsis}
              onChange={(e) => setSynopsis(e.target.value)}
              placeholder="Write a hook for readers waiting for this drop..."
              className="w-full rounded-sm bg-[#00101b] border-2 border-[#557a94] px-3 py-2 text-xs sm:text-sm text-white placeholder:text-[#557a94] focus:border-[#FFB703] focus:outline-none resize-none"
            />
          </div>

          {/* Optional Attached Comic PDF */}
          <div className="rounded-sm bg-[#001523] border-2 border-dashed border-[#557a94] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="min-w-0">
              <p className="text-xs font-black uppercase tracking-wider text-white">
                Optional: Attach Full Comic PDF
              </p>
              <p className="text-[11px] text-[#8bafcc] truncate">
                {pdfFile
                  ? `Attached: ${pdfFile.name}`
                  : editingItem?.linkedIssueId
                    ? 'A comic PDF is already linked — upload a new one to replace it.'
                    : 'Auto-unlocks for reading when the countdown hits zero.'}
              </p>
            </div>
            <input
              ref={pdfInputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => handlePdfPick(e.target.files?.[0] ?? null)}
            />
            <button
              type="button"
              onClick={() => pdfInputRef.current?.click()}
              className="shrink-0 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 rounded-sm bg-[#002f47] border-2 border-[#a0e7ff] text-[11px] font-black uppercase tracking-wider text-[#a0e7ff] hover:bg-[#a0e7ff] hover:text-[#00101b] transition-colors cursor-pointer"
            >
              <FileUp className="h-3.5 w-3.5" />
              <span>{pdfFile ? 'Change PDF' : 'Choose PDF'}</span>
            </button>
          </div>

          {/* Submit */}
          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-sm bg-[#002f47] border-2 border-black text-xs font-black uppercase tracking-wider text-[#cee9ff] hover:text-white cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] inline-flex items-center gap-2 px-6 rounded-sm bg-[#FFB703] border-2 border-black text-xs font-headline font-black italic uppercase tracking-wider text-[#00101b] comic-shadow-sm comic-shadow-hover cursor-pointer disabled:opacity-70"
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{busyLabel || 'Saving...'}</span>
                </>
              ) : (
                <span>{editingItem ? 'Save Schedule' : 'Start Countdown'}</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
