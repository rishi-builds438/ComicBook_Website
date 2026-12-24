import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellRing,
  BookOpen,
  CalendarClock,
  Clock,
  Eye,
  FileUp,
  Flame,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { UpcomingComic } from '../types/comic';
import { PdfCoverImg } from './PdfCoverImg';

interface UpcomingComicsSectionProps {
  upcoming: UpcomingComic[];
  reminders: string[];
  hypeVotes: string[];
  onToggleReminder: (id: string) => void;
  onToggleHype: (id: string) => void;
  onOpenTeaserInReader: (sourceIssueId: string, pageNumber: number) => void;
  onOpenLinkedIssue: (issueId: string) => void;
  onOpenScheduleModal: (editing?: UpcomingComic) => void;
  onUploadPdfForUpcoming: (item: UpcomingComic) => void;
  onDeleteCustomUpcoming: (id: string) => void;
}

const TARGET_BASE_MS = (() => {
  const now = new Date();
  now.setHours(18, 0, 0, 0);
  return now.getTime();
})();

function getItemTargetMs(item: UpcomingComic): number {
  if (typeof item.releaseAt === 'number' && Number.isFinite(item.releaseAt)) {
    return item.releaseAt;
  }
  return TARGET_BASE_MS + (item.releaseDaysOffset ?? 12) * 86400000;
}

function formatCountdownParts(targetMs: number, nowMs: number) {
  const diff = Math.max(0, targetMs - nowMs);
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff / 3600000) % 24);
  const mins = Math.floor((diff / 60000) % 60);
  const secs = Math.floor((diff / 1000) % 60);
  return {
    diff,
    isLive: targetMs <= nowMs,
    days: String(days).padStart(2, '0'),
    hours: String(hours).padStart(2, '0'),
    mins: String(mins).padStart(2, '0'),
    secs: String(secs).padStart(2, '0'),
  };
}

function formatScheduleDate(ms: number): string {
  return new Date(ms).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Lightweight ticking hook isolated to countdown leaf components so
 * the parent UpcomingComicsSection never re-renders every second.
 * Automatically pauses when the browser tab is hidden.
 */
function useLiveNow(active: boolean): number {
  const [now, setNow] = useState<number>(() => Date.now());
  useEffect(() => {
    if (!active) return;
    let id: number | null = null;
    const start = () => {
      if (id !== null) return;
      id = window.setInterval(() => {
        if (!document.hidden) setNow(Date.now());
      }, 1000);
    };
    const stop = () => {
      if (id !== null) {
        window.clearInterval(id);
        id = null;
      }
    };
    const onVis = () => {
      if (document.hidden) {
        stop();
      } else {
        setNow(Date.now());
        start();
      }
    };
    start();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [active]);
  return now;
}

function SpotlightCountdown({
  targetMs,
  onGoLive,
}: {
  targetMs: number;
  onGoLive: () => void;
}) {
  const isInitiallyLive = targetMs <= Date.now();
  const nowMs = useLiveNow(!isInitiallyLive);
  const countdown = formatCountdownParts(targetMs, nowMs);

  useEffect(() => {
    if (!isInitiallyLive && countdown.isLive) {
      onGoLive();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countdown.isLive, isInitiallyLive, targetMs]);

  if (countdown.isLive) {
    return (
      <div className="inline-flex items-center gap-2 bg-[#22c55e]/20 border-2 border-[#22c55e] px-4 py-2.5 rounded-sm">
        <span className="h-2.5 w-2.5 rounded-full bg-[#22c55e] animate-pulse" />
        <span className="font-headline font-black italic uppercase tracking-wider text-sm text-[#86efac]">
          Countdown Complete — Ready to Drop!
        </span>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-4 gap-2 sm:gap-3 max-w-md">
      {(
        [
          { label: 'Days', value: countdown.days },
          { label: 'Hrs', value: countdown.hours },
          { label: 'Min', value: countdown.mins },
          { label: 'Sec', value: countdown.secs },
        ] as const
      ).map((unit) => (
        <div
          key={unit.label}
          className="bg-[#00101b] border-2 border-[#557a94] px-2 py-2.5 text-center comic-shadow-sm"
        >
          <div className="font-mono text-xl sm:text-2xl font-black tabular-nums text-[#FFB703] leading-none">
            {unit.value}
          </div>
          <div className="mt-1 text-[10px] font-bold uppercase tracking-widest text-[#8bafcc]">
            {unit.label}
          </div>
        </div>
      ))}
    </div>
  );
}

function CardCountdownText({ targetMs }: { targetMs: number }) {
  const isInitiallyLive = targetMs <= Date.now();
  const nowMs = useLiveNow(!isInitiallyLive);
  const t = formatCountdownParts(targetMs, nowMs);
  return (
    <span className="truncate">
      {t.isLive ? 'Ready to read / upload' : `${t.days}d ${t.hours}h ${t.mins}m ${t.secs}s`}
    </span>
  );
}

export function UpcomingComicsSection({
  upcoming,
  reminders,
  hypeVotes,
  onToggleReminder,
  onToggleHype,
  onOpenTeaserInReader,
  onOpenLinkedIssue,
  onOpenScheduleModal,
  onUploadPdfForUpcoming,
  onDeleteCustomUpcoming,
}: UpcomingComicsSectionProps) {
  const [liveEpoch, setLiveEpoch] = useState<number>(0);
  const [previewComic, setPreviewComic] = useState<UpcomingComic | null>(null);
  const [selectedSpotlightId, setSelectedSpotlightId] = useState<string | null>(null);

  // Only re-check once every 30s at section level (individual clock digits tick smoothly on their own)
  const [sectionNowMs, setSectionNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) setSectionNowMs(Date.now());
    }, 30000);
    return () => window.clearInterval(id);
  }, []);

  const effectiveNowMs = Math.max(sectionNowMs, liveEpoch);

  // Sort custom scheduled drops first by soonest release timestamp, then curated upcoming drops
  const orderedUpcoming = useMemo(() => {
    return [...upcoming].sort((a, b) => {
      if (Boolean(a.isCustom) !== Boolean(b.isCustom)) {
        return a.isCustom ? -1 : 1;
      }
      return getItemTargetMs(a) - getItemTargetMs(b);
    });
  }, [upcoming]);

  const spotlight =
    orderedUpcoming.find((u) => u.id === selectedSpotlightId) ?? orderedUpcoming[0];

  const mostHypedId = useMemo(() => {
    let bestId = orderedUpcoming[0]?.id ?? '';
    let bestScore = -1;
    for (const item of orderedUpcoming) {
      const score = item.baseHype + (hypeVotes.includes(item.id) ? 1 : 0);
      if (score > bestScore) {
        bestScore = score;
        bestId = item.id;
      }
    }
    return bestId;
  }, [hypeVotes, orderedUpcoming]);

  if (!spotlight) return null;

  const spotlightTargetMs = getItemTargetMs(spotlight);
  const countdown = formatCountdownParts(spotlightTargetMs, effectiveNowMs);
  const isSpotlightReminded = reminders.includes(spotlight.id);
  const isSpotlightHyped = hypeVotes.includes(spotlight.id);
  const spotlightHypeCount = spotlight.baseHype + (isSpotlightHyped ? 1 : 0);
  const gridItems = orderedUpcoming.filter((item) => item.id !== spotlight.id);

  return (
    <section className="relative py-14 sm:py-20 bg-[#001523] border-y-4 border-[#002f47] overflow-hidden">
      <div className="pointer-events-none absolute inset-0 halftone opacity-[0.09] text-[#FFB703]" />
      <div className="pointer-events-none absolute inset-0 action-lines opacity-60" />

      <div className="relative mx-auto max-w-[1360px] px-4 sm:px-6 space-y-10">
        {/* Section Header + Upload Upcoming Poster CTA */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 bg-[#E63946] border-2 border-black px-3 py-1 text-[11px] font-black italic uppercase tracking-widest text-white -rotate-1 comic-shadow-sm">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Coming Soon · आगामी कॉमिक्स</span>
            </div>
            <h2 className="font-headline font-black italic uppercase tracking-tighter text-3xl sm:text-5xl text-white leading-none drop-shadow-[4px_4px_0_#000]">
              Upcoming Releases
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <p className="text-xs font-bold uppercase tracking-widest text-[#a0e7ff]">
              {reminders.length} {reminders.length === 1 ? 'reminder' : 'reminders'} saved
            </p>
            <button
              type="button"
              onClick={() => onOpenScheduleModal()}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 rounded-sm bg-[#FFB703] border-2 border-black text-xs font-headline font-black italic uppercase tracking-wider text-[#00101b] comic-shadow-sm comic-shadow-hover cursor-pointer"
            >
              <Plus className="h-4 w-4 stroke-[3]" />
              <span>Upload Poster &amp; Date</span>
            </button>
          </div>
        </div>

        {/* FEATURED NEXT DROP SPOTLIGHT WITH LIVE COUNTDOWN */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 bg-[#001c2c] border-4 border-black comic-shadow-lg p-4 sm:p-6">
          <button
            type="button"
            onClick={() => setPreviewComic(spotlight)}
            className="lg:col-span-4 relative aspect-[3/4] max-h-[420px] w-full mx-auto overflow-hidden border-4 border-black bg-[#00101b] group cursor-pointer"
          >
            <PdfCoverImg
              bundledPdfUrl={spotlight.teaserPdfUrl}
              pageNumber={spotlight.teaserPageNumber ?? 1}
              renderWidth={640}
              fallbackUrl={spotlight.fallbackCoverUrl}
              alt={spotlight.title}
              className="h-full w-full object-cover object-top transition-transform duration-500 group-hover:scale-105"
            />
            <div
              className={`absolute top-3 left-3 border-2 border-black px-3 py-1 font-headline font-black italic uppercase text-xs -rotate-3 comic-shadow-sm ${
                countdown.isLive
                  ? 'bg-[#22c55e] text-[#00101b]'
                  : 'bg-[#FFB703] text-[#00101b]'
              }`}
            >
              {countdown.isLive ? 'LIVE NOW' : spotlight.statusTag}
            </div>
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent p-3 flex items-center justify-center gap-1.5 text-xs font-black uppercase tracking-wider text-white opacity-95">
              <Eye className="h-4 w-4 text-[#FFB703]" />
              <span>Tap to Preview Poster</span>
            </div>
          </button>

          <div className="lg:col-span-8 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="bg-[#219EBC] border-2 border-black px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider text-white">
                  {spotlight.genre}
                </span>
                <span className="font-mono text-xs font-bold uppercase text-[#FFB703]">
                  {spotlight.series}
                </span>
                {spotlight.isCustom && (
                  <span className="bg-[#E63946] border-2 border-black px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-white">
                    Scheduled Poster
                  </span>
                )}
              </div>

              <div>
                <h3 className="font-headline font-black italic uppercase tracking-tighter text-3xl sm:text-5xl text-white leading-[0.95]">
                  {spotlight.title}
                </h3>
                {spotlight.hindiTitle && (
                  <p className="mt-1.5 font-headline font-bold text-lg text-[#FFB703]">
                    {spotlight.hindiTitle}
                  </p>
                )}
              </div>

              <p className="text-sm sm:text-base font-medium leading-relaxed text-[#cee9ff]/90 max-w-2xl">
                {spotlight.synopsis}
              </p>

              {/* Scheduled Date & Live Countdown Clock */}
              <div className="pt-1 space-y-2.5">
                <p className="flex flex-wrap items-center gap-2 text-[11px] font-black uppercase tracking-widest text-[#a0e7ff]">
                  <CalendarClock className="h-3.5 w-3.5 text-[#FFB703]" />
                  <span>
                    {countdown.isLive
                      ? `Dropped on ${formatScheduleDate(spotlightTargetMs)}`
                      : `Drops: ${formatScheduleDate(spotlightTargetMs)}`}
                  </span>
                </p>

                <SpotlightCountdown
                  targetMs={spotlightTargetMs}
                  onGoLive={() => setLiveEpoch(Date.now())}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              {spotlight.linkedIssueId ? (
                <button
                  type="button"
                  onClick={() => onOpenLinkedIssue(spotlight.linkedIssueId!)}
                  className="min-h-[46px] inline-flex items-center gap-2 px-5 rounded-sm border-2 border-black bg-[#22c55e] text-[#00101b] font-headline font-black italic uppercase tracking-wider text-xs sm:text-sm comic-shadow-sm comic-shadow-hover cursor-pointer"
                >
                  <BookOpen className="h-4 w-4" />
                  <span>{countdown.isLive ? 'Read Comic Now' : 'Preview Attached PDF'}</span>
                </button>
              ) : countdown.isLive ? (
                <button
                  type="button"
                  onClick={() => onUploadPdfForUpcoming(spotlight)}
                  className="min-h-[46px] inline-flex items-center gap-2 px-5 rounded-sm border-2 border-black bg-[#22c55e] text-[#00101b] font-headline font-black italic uppercase tracking-wider text-xs sm:text-sm comic-shadow-sm comic-shadow-hover cursor-pointer"
                >
                  <FileUp className="h-4 w-4" />
                  <span>Upload Comic PDF</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onToggleReminder(spotlight.id)}
                  className={`min-h-[46px] inline-flex items-center gap-2 px-5 rounded-sm border-2 border-black font-headline font-black italic uppercase tracking-wider text-xs sm:text-sm comic-shadow-sm comic-shadow-hover cursor-pointer transition-colors ${
                    isSpotlightReminded
                      ? 'bg-[#FFB703] text-[#00101b]'
                      : 'bg-[#E63946] text-white'
                  }`}
                >
                  {isSpotlightReminded ? (
                    <>
                      <BellRing className="h-4 w-4" />
                      <span>Reminder Set</span>
                    </>
                  ) : (
                    <>
                      <Bell className="h-4 w-4" />
                      <span>Notify Me On Drop</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => onToggleHype(spotlight.id)}
                className={`min-h-[46px] inline-flex items-center gap-2 px-4 rounded-sm border-2 border-black font-headline font-black italic uppercase tracking-wider text-xs sm:text-sm comic-shadow-sm comic-shadow-hover cursor-pointer transition-colors ${
                  isSpotlightHyped
                    ? 'bg-[#a0e7ff] text-[#00101b]'
                    : 'bg-[#002f47] text-[#a0e7ff] hover:bg-[#003b59]'
                }`}
              >
                <Flame className={`h-4 w-4 ${isSpotlightHyped ? 'fill-current text-[#E63946]' : ''}`} />
                <span className="font-mono tabular-nums">{spotlightHypeCount}</span>
                <span>Hype</span>
              </button>

              {spotlight.sourceIssueId && spotlight.teaserPageNumber ? (
                <button
                  type="button"
                  onClick={() =>
                    onOpenTeaserInReader(spotlight.sourceIssueId!, spotlight.teaserPageNumber!)
                  }
                  className="min-h-[46px] inline-flex items-center gap-2 px-4 rounded-sm bg-[#00101b] border-2 border-[#a0e7ff] text-[#a0e7ff] hover:bg-[#a0e7ff] hover:text-[#00101b] font-headline font-black italic uppercase tracking-wider text-xs transition-colors cursor-pointer"
                >
                  <BookOpen className="h-4 w-4" />
                  <span>Open Teaser p.{spotlight.teaserPageNumber}</span>
                </button>
              ) : (
                spotlight.isCustom && (
                  <>
                    <button
                      type="button"
                      onClick={() => onUploadPdfForUpcoming(spotlight)}
                      className="min-h-[46px] inline-flex items-center gap-2 px-4 rounded-sm bg-[#00101b] border-2 border-[#a0e7ff] text-[#a0e7ff] hover:bg-[#a0e7ff] hover:text-[#00101b] font-headline font-black italic uppercase tracking-wider text-xs transition-colors cursor-pointer"
                    >
                      <FileUp className="h-4 w-4" />
                      <span>{spotlight.linkedIssueId ? 'Replace PDF' : 'Attach Comic PDF'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenScheduleModal(spotlight)}
                      aria-label={`Edit schedule for ${spotlight.title}`}
                      className="min-h-[46px] w-[46px] flex items-center justify-center rounded-sm bg-[#002f47] border-2 border-black text-[#FFB703] hover:bg-[#FFB703] hover:text-[#00101b] transition-colors cursor-pointer"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCustomUpcoming(spotlight.id)}
                      aria-label={`Delete ${spotlight.title}`}
                      className="min-h-[46px] w-[46px] flex items-center justify-center rounded-sm bg-[#002f47] border-2 border-black text-[#ff8d8c] hover:bg-[#E63946] hover:text-white transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </>
                )
              )}
            </div>
          </div>
        </div>

        {/* FULL UPCOMING LINEUP GRID */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {gridItems.map((item) => {
            const targetMs = getItemTargetMs(item);
            const t = formatCountdownParts(targetMs, effectiveNowMs);
            const isReminded = reminders.includes(item.id);
            const isHyped = hypeVotes.includes(item.id);
            const hypeCount = item.baseHype + (isHyped ? 1 : 0);
            const isLeader = item.id === mostHypedId;

            return (
              <article
                key={item.id}
                className="group flex gap-4 bg-[#001c2c] border-4 border-[#557a94] hover:border-[#FFB703] p-3 comic-shadow transition-colors"
              >
                <button
                  type="button"
                  onClick={() => setSelectedSpotlightId(item.id)}
                  title="Feature in live countdown spotlight"
                  className="relative w-24 sm:w-28 aspect-[3/4] shrink-0 overflow-hidden border-2 border-black bg-[#00101b] cursor-pointer"
                >
                  <PdfCoverImg
                    bundledPdfUrl={item.teaserPdfUrl}
                    pageNumber={item.teaserPageNumber ?? 1}
                    renderWidth={420}
                    fallbackUrl={item.fallbackCoverUrl}
                    alt={item.title}
                    className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-105"
                  />
                  {item.teaserPageNumber ? (
                    <span className="absolute bottom-1 right-1 bg-black/80 border border-white/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#FFB703]">
                      p.{item.teaserPageNumber}
                    </span>
                  ) : (
                    <span
                      className={`absolute bottom-1 right-1 border border-black px-1.5 py-0.5 font-mono text-[9px] font-black ${
                        t.isLive ? 'bg-[#22c55e] text-[#00101b]' : 'bg-[#FFB703] text-[#00101b]'
                      }`}
                    >
                      {t.isLive ? 'LIVE' : 'TIMER'}
                    </span>
                  )}
                </button>

                <div className="flex-1 min-w-0 flex flex-col justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <span
                        className="px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-[#00101b] border border-black"
                        style={{ backgroundColor: t.isLive ? '#22c55e' : item.accentHex }}
                      >
                        {t.isLive ? 'LIVE NOW' : item.statusTag}
                      </span>
                      {isLeader && (
                        <span className="px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider bg-[#E63946] text-white border border-black">
                          Top Hype
                        </span>
                      )}
                    </div>
                    <h3
                      onClick={() => setPreviewComic(item)}
                      className="font-headline font-black uppercase text-base text-white leading-tight truncate cursor-pointer hover:text-[#FFB703] transition-colors"
                    >
                      {item.title}
                    </h3>
                    {item.hindiTitle && (
                      <p className="text-[11px] font-bold text-[#FFB703] truncate">
                        {item.hindiTitle}
                      </p>
                    )}

                    {/* Per-card live countdown pill */}
                    <p className="mt-1.5 flex items-center gap-1 font-mono text-[10px] font-bold tabular-nums text-[#a0e7ff]">
                      <Clock className="h-3 w-3 shrink-0 text-[#FFB703]" />
                      <CardCountdownText targetMs={targetMs} />
                    </p>
                    {item.isCustom && (
                      <p className="text-[10px] font-mono text-[#8bafcc] truncate">
                        {formatScheduleDate(targetMs)}
                      </p>
                    )}
                  </div>

                  <div className="mt-2.5 flex items-center gap-1.5">
                    {item.linkedIssueId ? (
                      <button
                        type="button"
                        onClick={() => onOpenLinkedIssue(item.linkedIssueId!)}
                        className="min-h-[34px] flex-1 inline-flex items-center justify-center gap-1 rounded-sm bg-[#22c55e] border-2 border-black text-[10px] font-black uppercase tracking-wider text-[#00101b] cursor-pointer"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        <span>Read</span>
                      </button>
                    ) : t.isLive ? (
                      <button
                        type="button"
                        onClick={() => onUploadPdfForUpcoming(item)}
                        className="min-h-[34px] flex-1 inline-flex items-center justify-center gap-1 rounded-sm bg-[#22c55e] border-2 border-black text-[10px] font-black uppercase tracking-wider text-[#00101b] cursor-pointer"
                      >
                        <FileUp className="h-3.5 w-3.5" />
                        <span>Upload</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onToggleReminder(item.id)}
                        aria-label={isReminded ? `Remove reminder for ${item.title}` : `Remind me for ${item.title}`}
                        className={`min-h-[34px] flex-1 inline-flex items-center justify-center gap-1 rounded-sm border-2 border-black text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer ${
                          isReminded
                            ? 'bg-[#FFB703] text-[#00101b]'
                            : 'bg-[#002f47] text-[#a0e7ff] hover:bg-[#E63946] hover:text-white'
                        }`}
                      >
                        {isReminded ? <BellRing className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
                        <span>{isReminded ? 'Saved' : 'Notify'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onToggleHype(item.id)}
                      aria-label={`Upvote ${item.title}`}
                      className={`min-h-[34px] inline-flex items-center gap-1 px-2 rounded-sm border-2 border-black text-[11px] font-mono font-bold tabular-nums transition-colors cursor-pointer ${
                        isHyped
                          ? 'bg-[#a0e7ff] text-[#00101b]'
                          : 'bg-[#001523] text-[#cee9ff] hover:border-[#FFB703]'
                      }`}
                    >
                      <Flame className={`h-3 w-3 ${isHyped ? 'fill-current text-[#E63946]' : 'text-[#FFB703]'}`} />
                      <span>{hypeCount}</span>
                    </button>

                    {item.isCustom && (
                      <button
                        type="button"
                        onClick={() => onOpenScheduleModal(item)}
                        aria-label={`Edit ${item.title}`}
                        className="min-h-[34px] w-[34px] flex items-center justify-center rounded-sm bg-[#001523] border-2 border-black text-[#FFB703] hover:bg-[#FFB703] hover:text-[#00101b] cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* Full-Size Teaser Poster Preview Modal */}
      {previewComic && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#00101b]/90 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewComic(null);
          }}
        >
          <div className="relative w-full max-w-lg bg-[#001c2c] border-4 border-black comic-shadow-lg overflow-hidden animate-sheet-in max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between px-4 py-3 bg-[#002234] border-b-4 border-black">
              <div className="min-w-0">
                <p className="font-headline font-black italic uppercase text-lg text-[#FFB703] truncate">
                  {previewComic.title}
                </p>
                <p className="text-[11px] font-bold text-[#a0e7ff] truncate">
                  {previewComic.hindiTitle ? `${previewComic.hindiTitle} · ` : ''}
                  {previewComic.series}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewComic(null)}
                aria-label="Close teaser preview"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded bg-[#E63946] border-2 border-black text-white shrink-0 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 bg-[#00101b] flex items-center justify-center">
              <PdfCoverImg
                bundledPdfUrl={previewComic.teaserPdfUrl}
                pageNumber={previewComic.teaserPageNumber ?? 1}
                renderWidth={900}
                fallbackUrl={previewComic.fallbackCoverUrl}
                alt={previewComic.title}
                className="max-h-[58vh] w-auto object-contain border-4 border-black comic-shadow"
              />
            </div>

            <div className="p-4 bg-[#002234] border-t-4 border-black space-y-3">
              <p className="flex items-center gap-1.5 font-mono text-[11px] font-bold text-[#FFB703]">
                <CalendarClock className="h-3.5 w-3.5" />
                <span>Release: {formatScheduleDate(getItemTargetMs(previewComic))}</span>
              </p>
              <p className="text-xs sm:text-sm text-[#cee9ff] leading-snug">
                {previewComic.synopsis}
              </p>
              <div className="flex flex-wrap gap-2">
                {previewComic.linkedIssueId ? (
                  <button
                    type="button"
                    onClick={() => {
                      const id = previewComic.linkedIssueId!;
                      setPreviewComic(null);
                      onOpenLinkedIssue(id);
                    }}
                    className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-2 rounded-sm border-2 border-black bg-[#22c55e] text-[#00101b] font-headline font-black italic uppercase text-xs cursor-pointer"
                  >
                    <BookOpen className="h-4 w-4" />
                    <span>Read Comic</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onToggleReminder(previewComic.id)}
                    className={`flex-1 min-h-[42px] inline-flex items-center justify-center gap-2 rounded-sm border-2 border-black font-headline font-black italic uppercase text-xs cursor-pointer ${
                      reminders.includes(previewComic.id)
                        ? 'bg-[#FFB703] text-[#00101b]'
                        : 'bg-[#E63946] text-white'
                    }`}
                  >
                    {reminders.includes(previewComic.id) ? (
                      <>
                        <BellRing className="h-4 w-4" />
                        <span>Reminder Set</span>
                      </>
                    ) : (
                      <>
                        <Bell className="h-4 w-4" />
                        <span>Notify Me</span>
                      </>
                    )}
                  </button>
                )}

                {previewComic.sourceIssueId && previewComic.teaserPageNumber ? (
                  <button
                    type="button"
                    onClick={() => {
                      const target = previewComic;
                      setPreviewComic(null);
                      onOpenTeaserInReader(target.sourceIssueId!, target.teaserPageNumber!);
                    }}
                    className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-2 rounded-sm bg-[#002f47] border-2 border-[#a0e7ff] text-[#a0e7ff] hover:bg-[#a0e7ff] hover:text-[#00101b] font-headline font-black italic uppercase text-xs transition-colors cursor-pointer"
                  >
                    <BookOpen className="h-4 w-4" />
                    <span>View In Reader</span>
                  </button>
                ) : (
                  previewComic.isCustom && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = previewComic;
                        setPreviewComic(null);
                        onUploadPdfForUpcoming(target);
                      }}
                      className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-2 rounded-sm bg-[#002f47] border-2 border-[#a0e7ff] text-[#a0e7ff] hover:bg-[#a0e7ff] hover:text-[#00101b] font-headline font-black italic uppercase text-xs transition-colors cursor-pointer"
                    >
                      <FileUp className="h-4 w-4" />
                      <span>Upload Comic PDF</span>
                    </button>
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
