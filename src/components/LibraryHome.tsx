import { useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  CalendarClock,
  FileUp,
  Flame,
  Ghost,
  Home,
  Laugh,
  LayoutGrid,
  Menu,
  PlusSquare,
  Search,
  ShieldAlert,
  Sparkles,
  Star,
  Swords,
  Trash2,
  User,
  X,
  Zap,
} from 'lucide-react';
import {
  BookmarkItem,
  ComicGenre,
  ComicIssue,
  ReaderMode,
  ReaderProfile,
  ReadingProgress,
  UpcomingComic,
} from '../types/comic';
import { HERO_BACKDROP_URL } from '../data/sampleComics';
import { formatBytes } from '../lib/format';
import { formatRelativeTime } from '../lib/storage';
import { PdfCoverImg } from './PdfCoverImg';
import { UpcomingComicsSection } from './UpcomingComicsSection';

interface LibraryHomeProps {
  comics: ComicIssue[];
  upcoming: UpcomingComic[];
  progressMap: Record<string, ReadingProgress>;
  bookmarks: BookmarkItem[];
  reminders: string[];
  hypeVotes: string[];
  profile: ReaderProfile;
  onOpenComic: (issue: ComicIssue, page?: number, mode?: ReaderMode) => void;
  onOpenTeaserInReader: (sourceIssueId: string, pageNumber: number) => void;
  onOpenLinkedIssue: (issueId: string) => void;
  onOpenScheduleModal: (editing?: UpcomingComic) => void;
  onUploadPdfForUpcoming: (item: UpcomingComic) => void;
  onDeleteCustomUpcoming: (id: string) => void;
  onToggleReminder: (upcomingId: string) => void;
  onToggleHype: (upcomingId: string) => void;
  onOpenImport: () => void;
  onOpenProfile: () => void;
  onDeleteImported: (issueId: string) => void;
  onRemoveBookmark: (issueId: string, pageNumber: number) => void;
}

type ActiveNav = 'home' | 'library' | 'upcoming' | 'genres' | 'shelf';

const GENRE_TILES: {
  id: ComicGenre;
  label: string;
  hoverBg: string;
  hoverText: string;
  icon: typeof Laugh;
}[] = [
  { id: 'Comedy', label: 'Comedy', hoverBg: 'hover:bg-[#E63946]', hoverText: 'group-hover:text-white', icon: Laugh },
  { id: 'Horror', label: 'Horror', hoverBg: 'hover:bg-[#FFB703]', hoverText: 'group-hover:text-[#00101b]', icon: Ghost },
  { id: 'Thriller', label: 'Thriller', hoverBg: 'hover:bg-[#ff7351]', hoverText: 'group-hover:text-[#00101b]', icon: ShieldAlert },
  { id: 'Action', label: 'Action', hoverBg: 'hover:bg-[#a0e7ff]', hoverText: 'group-hover:text-[#00101b]', icon: Swords },
  { id: 'Mythology', label: 'Mythology', hoverBg: 'hover:bg-[#219EBC]', hoverText: 'group-hover:text-white', icon: Sparkles },
];

export function LibraryHome({
  comics,
  upcoming,
  progressMap,
  bookmarks,
  reminders,
  hypeVotes,
  profile,
  onOpenComic,
  onOpenTeaserInReader,
  onOpenLinkedIssue,
  onOpenScheduleModal,
  onUploadPdfForUpcoming,
  onDeleteCustomUpcoming,
  onToggleReminder,
  onToggleHype,
  onOpenImport,
  onOpenProfile,
  onDeleteImported,
  onRemoveBookmark,
}: LibraryHomeProps) {
  const [activeNav, setActiveNav] = useState<ActiveNav>('home');
  const [selectedGenre, setSelectedGenre] = useState<ComicGenre | 'ALL'>('ALL');
  const [exploreGenre, setExploreGenre] = useState<ComicGenre | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);

  const topRef = useRef<HTMLDivElement | null>(null);
  const libraryRef = useRef<HTMLElement | null>(null);
  const upcomingRef = useRef<HTMLDivElement | null>(null);
  const genresRef = useRef<HTMLElement | null>(null);
  const shelfRef = useRef<HTMLElement | null>(null);

  const scrollToSection = (nav: ActiveNav) => {
    setActiveNav(nav);
    setDrawerOpen(false);
    const target =
      nav === 'home'
        ? topRef.current
        : nav === 'library'
          ? libraryRef.current
          : nav === 'upcoming'
            ? upcomingRef.current
            : nav === 'genres'
              ? genresRef.current
              : shelfRef.current;
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const filteredComics = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return comics.filter((c) => {
      if (selectedGenre !== 'ALL' && c.genre !== selectedGenre) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.series.toLowerCase().includes(q) ||
        c.writer.toLowerCase().includes(q) ||
        c.genre.toLowerCase().includes(q)
      );
    });
  }, [comics, searchQuery, selectedGenre]);

  const readingShelf = useMemo(() => {
    return comics
      .filter((c) => Boolean(progressMap[c.id]))
      .sort((a, b) => (progressMap[b.id]?.lastReadAt ?? 0) - (progressMap[a.id]?.lastReadAt ?? 0))
      .slice(0, 6);
  }, [comics, progressMap]);

  const nagayanPdfIssue = useMemo(
    () => comics.find((c) => c.id === 'nagayan-ran-kand-pdf'),
    [comics],
  );

  const chachaPdfIssue = useMemo(
    () => comics.find((c) => c.id === 'chacha-big-head-pdf'),
    [comics],
  );

  const pinkiPdfIssue = useMemo(
    () => comics.find((c) => c.id === 'pinki-digest-pdf'),
    [comics],
  );

  const genreStats = useMemo(() => {
    const map: Record<ComicGenre, { comics: number; upcoming: number }> = {
      Comedy: { comics: 0, upcoming: 0 },
      Horror: { comics: 0, upcoming: 0 },
      Thriller: { comics: 0, upcoming: 0 },
      Action: { comics: 0, upcoming: 0 },
      Mythology: { comics: 0, upcoming: 0 },
    };
    comics.forEach((c) => {
      if (map[c.genre]) map[c.genre].comics += 1;
    });
    upcoming.forEach((u) => {
      if (map[u.genre]) map[u.genre].upcoming += 1;
    });
    return map;
  }, [comics, upcoming]);

  const exploreComics = useMemo(
    () => (exploreGenre === 'ALL' ? comics : comics.filter((c) => c.genre === exploreGenre)),
    [comics, exploreGenre],
  );

  const exploreUpcoming = useMemo(
    () => (exploreGenre === 'ALL' ? upcoming : upcoming.filter((u) => u.genre === exploreGenre)),
    [upcoming, exploreGenre],
  );

  const handleGenrePick = (genre: ComicGenre | 'ALL') => {
    setExploreGenre(genre);
    setSelectedGenre(genre);
  };

  const handleHeroSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    scrollToSection('library');
  };

  return (
    <div
      ref={topRef}
      className="min-h-screen flex flex-col bg-[#00101b] text-[#cee9ff] overflow-x-clip"
    >
      {/* TopAppBar — Glassmorphism + Ink Stroke + Halftone */}
      <header className="fixed top-0 inset-x-0 z-40 h-16 bg-[#001c2c]/90 backdrop-blur-sm md:backdrop-blur-md border-b-4 border-[#002f47] shadow-[0_4px_0_0_rgba(0,0,0,1)]">
        <div className="pointer-events-none absolute inset-0 halftone opacity-[0.06] text-[#a0e7ff]" />
        <div className="relative mx-auto flex h-full max-w-[1360px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded text-[#ff8d8c] hover:text-[#FFB703] hover:bg-[#002f47] transition-colors shrink-0 cursor-pointer"
            >
              <Menu className="h-6 w-6" />
            </button>

            <button
              type="button"
              onClick={() => scrollToSection('home')}
              className="font-headline italic font-black uppercase tracking-tighter text-base sm:text-xl text-[#E63946] -rotate-2 drop-shadow-[2px_2px_0_#000] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Indian Comic Library
            </button>
          </div>

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-7 text-xs font-bold uppercase tracking-widest"
          >
            {(
              [
                { id: 'home', label: 'Home' },
                { id: 'library', label: 'Library' },
                { id: 'upcoming', label: 'Upcoming' },
                { id: 'genres', label: 'Genres' },
                { id: 'shelf', label: 'My Shelf' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToSection(item.id)}
                className={`whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  activeNav === item.id
                    ? 'text-[#FFB703] scale-105'
                    : 'text-[#a0e7ff] hover:text-[#E63946]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenImport}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded bg-[#FFB703] border-2 border-black px-3.5 text-xs font-black italic uppercase tracking-wider text-[#00101b] comic-shadow-sm comic-shadow-hover whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileUp className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Upload PDF</span>
              <span className="sm:hidden">PDF</span>
            </button>

            <button
              type="button"
              onClick={onOpenProfile}
              aria-label="Open reader profile"
              className="hidden sm:flex min-h-[40px] min-w-[40px] items-center justify-center rounded bg-[#002f47] border-2 border-black text-[#a0e7ff] hover:bg-[#E63946] hover:text-white transition-colors cursor-pointer overflow-hidden"
            >
              {profile.photoURL ? (
                <img
                  src={profile.photoURL}
                  alt={profile.displayName}
                  referrerPolicy="no-referrer"
                  className="h-9 w-9 object-cover"
                />
              ) : (
                <User className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 pt-16 pb-24 md:pb-12">
        {/* HERO SECTION */}
        <section className="relative min-h-[580px] sm:min-h-[680px] flex items-center justify-center overflow-hidden bg-[#00101b] border-b-4 border-[#002f47]">
          {/* Halftone & Action Lines */}
          <div className="pointer-events-none absolute inset-0 halftone opacity-[0.18] text-[#8bafcc] z-[1]" />
          <div className="pointer-events-none absolute inset-0 action-lines z-[1]" />

          {/* Mumbai Superhero Backdrop */}
          <div className="absolute inset-0 z-0">
            <img
              src={HERO_BACKDROP_URL}
              alt="Indian superhero overlooking Mumbai skyline in monsoon rain"
              referrerPolicy="no-referrer"
              fetchPriority="high"
              decoding="async"
              className="h-full w-full object-cover object-center grayscale contrast-125 opacity-45"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#00101b] via-[#00101b]/55 to-[#00101b]/45" />
            <div className="absolute inset-0 bg-gradient-to-r from-[#00101b]/88 via-[#00101b]/55 to-transparent" />
          </div>

          {/* Hero Content */}
          <div className="relative z-10 w-full max-w-[1200px] px-5 sm:px-8 py-14 sm:py-20">
            <div className="max-w-3xl space-y-6 sm:space-y-8">
              <div className="inline-block bg-[#E63946] border-2 border-black text-white px-4 py-1.5 font-headline font-black italic uppercase tracking-wider text-xs sm:text-sm -rotate-1 comic-shadow-sm">
                Action · Mythology · Swag
              </div>

              <h1 className="font-headline font-black italic uppercase tracking-tighter leading-[0.92] text-[clamp(2.8rem,8.5vw,5.5rem)] text-white drop-shadow-[6px_6px_0px_#E63946]">
                Indian Comics
                <br />
                <span className="text-[#FFB703] drop-shadow-[6px_6px_0px_#000]">
                  Reimagined
                </span>
              </h1>

              {/* Classic Speech Bubble */}
              <div className="relative inline-block max-w-xl bg-[#F1FAEE] text-[#00101b] px-5 sm:px-6 py-4 rounded-lg border-4 border-black comic-shadow -rotate-1">
                <div
                  aria-hidden="true"
                  className="speech-bubble-tail absolute -bottom-5 left-8 h-5 w-6 bg-[#F1FAEE] border-l-4 border-black"
                />
                <p className="font-headline font-extrabold uppercase italic tracking-tight text-lg sm:text-2xl leading-tight">
                  Comedy · Horror · Thriller · Mythology · Action ·{' '}
                  <span className="text-[#E63946]">Pure Desi Swag!</span>
                </p>
              </div>

              {/* Search & Browse CTA */}
              <form
                onSubmit={handleHeroSearchSubmit}
                className="flex flex-col sm:flex-row gap-3.5 pt-2 max-w-2xl"
              >
                <div className="relative flex-1">
                  <label htmlFor="hero-search" className="sr-only">
                    Search characters or sagas
                  </label>
                  <input
                    id="hero-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search characters or sagas..."
                    className="w-full h-14 rounded bg-[#001523]/95 border-4 border-[#002f47] pl-4 pr-12 text-base font-bold text-white placeholder:text-[#8bafcc]/70 comic-shadow-sm focus:border-[#E63946] focus:outline-none"
                  />
                  <Search className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 h-5 w-5 text-[#a0e7ff]" />
                </div>

                <button
                  type="submit"
                  className="h-14 px-8 rounded bg-[#FFB703] border-4 border-black text-[#00101b] font-headline font-black italic uppercase tracking-tight text-lg comic-shadow comic-shadow-hover whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Browse Library
                </button>
              </form>

              {/* Quick direct links to featured real PDF comics */}
              <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-bold uppercase tracking-wider text-[#a0e7ff]">
                {nagayanPdfIssue && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenComic(
                        nagayanPdfIssue,
                        progressMap[nagayanPdfIssue.id]?.currentPage ?? 1,
                        'flip',
                      )
                    }
                    className="inline-flex items-center gap-1.5 text-[#FFB703] hover:text-white transition-colors cursor-pointer"
                  >
                    <Zap className="h-4 w-4" />
                    <span>Nagayan: Ran Kand (84p)</span>
                  </button>
                )}
                {chachaPdfIssue && (
                  <>
                    <span aria-hidden="true" className="text-[#557a94]">·</span>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenComic(
                          chachaPdfIssue,
                          progressMap[chachaPdfIssue.id]?.currentPage ?? 1,
                          'flip',
                        )
                      }
                      className="inline-flex items-center gap-1.5 text-[#a0e7ff] hover:text-white transition-colors cursor-pointer"
                    >
                      <Zap className="h-4 w-4" />
                      <span>Chacha Chaudhary: Big Head (47p)</span>
                    </button>
                  </>
                )}
                {pinkiPdfIssue && (
                  <>
                    <span aria-hidden="true" className="text-[#557a94]">·</span>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenComic(
                          pinkiPdfIssue,
                          progressMap[pinkiPdfIssue.id]?.currentPage ?? 1,
                          'flip',
                        )
                      }
                      className="inline-flex items-center gap-1.5 text-[#ff8d8c] hover:text-white transition-colors cursor-pointer"
                    >
                      <Zap className="h-4 w-4" />
                      <span>Pinki Digest 1 (50p)</span>
                    </button>
                  </>
                )}
                {comics[0] && (
                  <>
                    <span aria-hidden="true" className="text-[#557a94]">·</span>
                    <button
                      type="button"
                      onClick={() => scrollToSection('upcoming')}
                      className="inline-flex items-center gap-1.5 hover:text-[#FFB703] transition-colors cursor-pointer"
                    >
                      <CalendarClock className="h-4 w-4" />
                      <span>Upcoming Releases</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* TRENDING THIS WEEK IN INDIA — 4-Column Kinetic Poster Grid */}
        <section
          ref={libraryRef}
          className="scroll-mt-20 mx-auto max-w-[1360px] px-4 sm:px-6 py-14 sm:py-20"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-10">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="inline-flex items-center gap-2.5 font-headline font-black italic uppercase tracking-tighter text-2xl sm:text-4xl text-[#00101b] bg-[#FFB703] border-4 border-black px-5 py-2 -rotate-1 comic-shadow-sm">
                <Flame className="h-6 w-6 fill-current shrink-0" />
                <span>Trending This Week In India</span>
              </h2>

              {selectedGenre !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setSelectedGenre('ALL')}
                  className="inline-flex items-center gap-1.5 h-10 px-3 rounded bg-[#E63946] border-2 border-black text-xs font-black uppercase text-white comic-shadow-sm cursor-pointer"
                >
                  <span>{selectedGenre}</span>
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-widest text-[#8bafcc]">
              <span className="font-mono tabular-nums">{filteredComics.length} issues</span>
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-[#FFB703] hover:text-white cursor-pointer"
                >
                  Clear search
                </button>
              )}
            </div>
          </div>

          {/* Mobile-friendly horizontal quick category pills */}
          <div className="mb-7 flex items-center gap-2 overflow-x-auto pb-2 scrollbar-subtle">
            {(['ALL', 'Mythology', 'Comedy', 'Action', 'Thriller', 'Horror'] as const).map((g) => {
              const active = selectedGenre === g;
              const count = g === 'ALL' ? comics.length : genreStats[g].comics;
              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => {
                    setSelectedGenre(g);
                    setExploreGenre(g);
                  }}
                  className={`shrink-0 min-h-[38px] inline-flex items-center gap-1.5 px-3.5 rounded-sm border-2 text-xs font-black uppercase tracking-wider transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#FFB703] border-black text-[#00101b] comic-shadow-sm'
                      : 'bg-[#001c2c] border-[#557a94] text-[#cee9ff] hover:border-[#a0e7ff]'
                  }`}
                >
                  <span>{g === 'ALL' ? 'All' : g}</span>
                  <span
                    className={`font-mono text-[10px] px-1.5 py-0.5 rounded-sm ${
                      active ? 'bg-[#00101b] text-[#FFB703]' : 'bg-[#00101b] text-[#a0e7ff]'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {filteredComics.length === 0 ? (
            <div className="rounded border-4 border-dashed border-[#557a94] bg-[#001c2c] p-12 text-center space-y-4">
              <p className="font-headline text-2xl font-black italic uppercase text-white">
                No comics matched that search
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedGenre('ALL');
                }}
                className="h-11 px-6 rounded bg-[#FFB703] border-2 border-black text-[#00101b] font-headline font-black italic uppercase text-sm comic-shadow-sm cursor-pointer"
              >
                Show All Issues
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-7">
              {filteredComics.map((comic) => {
                const prog = progressMap[comic.id];
                const badgeBg =
                  comic.badge === 'HOT'
                    ? 'bg-[#E63946] text-white'
                    : comic.badge === 'NEW'
                      ? 'bg-[#FFB703] text-[#00101b]'
                      : comic.badge === 'PDF'
                        ? 'bg-[#a0e7ff] text-[#00101b]'
                        : 'bg-[#219EBC] text-white';

                return (
                  <article
                    key={comic.id}
                    className="group relative flex flex-col bg-[#001c2c] border-4 border-[#557a94] p-2.5 comic-shadow transition-transform duration-200 hover:-translate-y-2 hover:border-[#FFB703]"
                  >
                    {comic.badge && (
                      <div
                        className={`pointer-events-none absolute -top-3.5 -right-3 z-20 border-2 border-black px-3 py-0.5 font-headline font-black italic uppercase text-xs rotate-12 comic-shadow-sm ${badgeBg}`}
                      >
                        {comic.badge}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        onOpenComic(comic, prog?.currentPage ?? 1, prog?.preferredMode ?? 'flip')
                      }
                      className="relative aspect-[3/4] w-full overflow-hidden border-2 border-black bg-[#001523] mb-3.5 cursor-pointer"
                    >
                      <PdfCoverImg
                        bundledPdfUrl={comic.bundledPdfUrl}
                        fallbackUrl={comic.coverUrl}
                        alt={comic.title}
                        className="h-full w-full object-cover object-top transition-transform duration-500 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent" />
                      <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
                        <span className="bg-[#219EBC] border border-black text-white px-2 py-0.5 text-[10px] font-black uppercase tracking-widest">
                          {comic.genre}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[#FFB703] font-mono text-xs font-bold drop-shadow-[1px_1px_0_#000]">
                          <Star className="h-3.5 w-3.5 fill-current" />
                          {comic.rating.toFixed(1)}
                        </span>
                      </div>
                    </button>

                    <div className="flex items-start justify-between gap-2 mb-3 px-0.5">
                      <div className="min-w-0">
                        <h3 className="font-headline font-black uppercase tracking-tight text-lg text-white leading-tight truncate">
                          {comic.title}
                        </h3>
                        <p className="mt-0.5 text-[11px] font-mono text-[#8bafcc] truncate">
                          {comic.pageCount} PAGES
                          {comic.fileSizeBytes ? ` · ${formatBytes(comic.fileSizeBytes)}` : ''}
                          {comic.source === 'pdf' ? ' · PDF' : ''}
                        </p>
                      </div>

                      {comic.source === 'pdf' &&
                        !comic.bundledPdfUrl &&
                        !(comic.pageImageUrls && comic.pageImageUrls.length > 0) && (
                        <button
                          type="button"
                          onClick={() => onDeleteImported(comic.id)}
                          aria-label={`Delete ${comic.title}`}
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded bg-[#002f47] border border-black text-[#ff8d8c] hover:bg-[#E63946] hover:text-white transition-colors shrink-0 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    <div className="mt-auto flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onOpenComic(comic, prog?.currentPage ?? 1, prog?.preferredMode ?? 'flip')
                        }
                        className="flex-1 h-11 rounded-sm bg-[#002f47] border-2 border-[#a0e7ff] text-[#a0e7ff] font-headline font-black italic uppercase tracking-wider text-xs hover:bg-[#FFB703] hover:text-[#00101b] hover:border-black transition-colors cursor-pointer"
                      >
                        {prog && prog.currentPage > 1 ? `Resume p.${prog.currentPage}` : 'Read Now'}
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenComic(comic, prog?.currentPage ?? 1, 'panel')}
                        title="Open Guided Panel View"
                        aria-label={`Panel view for ${comic.title}`}
                        className="h-11 w-11 flex items-center justify-center rounded-sm bg-[#001523] border-2 border-[#557a94] text-[#FFB703] hover:bg-[#E63946] hover:text-white hover:border-black transition-colors shrink-0 cursor-pointer"
                      >
                        <LayoutGrid className="h-4 w-4" />
                      </button>
                    </div>
                  </article>
                );
              })}

              {/* Quick Upload Comic PDF Tile */}
              <button
                type="button"
                onClick={onOpenImport}
                className="group flex flex-col items-center justify-center gap-4 min-h-[360px] rounded-sm bg-[#001523] border-4 border-dashed border-[#557a94] p-6 text-center hover:border-[#FFB703] hover:bg-[#001c2c] transition-colors cursor-pointer"
              >
                <div className="flex h-16 w-16 items-center justify-center rounded bg-[#FFB703] border-4 border-black text-[#00101b] comic-shadow-sm group-hover:scale-105 transition-transform">
                  <FileUp className="h-7 w-7" />
                </div>
                <div>
                  <p className="font-headline text-xl font-black italic uppercase text-white">
                    Upload Comic PDF
                  </p>
                  <p className="mt-1.5 text-xs font-medium text-[#8bafcc] max-w-[20ch] mx-auto">
                    Add any PDF issue with offline storage, 3D page flip, and panel zoom
                  </p>
                </div>
              </button>
            </div>
          )}
        </section>

        {/* UPCOMING COMICS SHOWCASE */}
        <div ref={upcomingRef} className="scroll-mt-20">
          <UpcomingComicsSection
            upcoming={upcoming}
            reminders={reminders}
            hypeVotes={hypeVotes}
            onToggleReminder={onToggleReminder}
            onToggleHype={onToggleHype}
            onOpenTeaserInReader={onOpenTeaserInReader}
            onOpenLinkedIssue={onOpenLinkedIssue}
            onOpenScheduleModal={onOpenScheduleModal}
            onUploadPdfForUpcoming={onUploadPdfForUpcoming}
            onDeleteCustomUpcoming={onDeleteCustomUpcoming}
          />
        </div>

        {/* GENRES GRID — Categorized Explorer showing readable issues + upcoming drops inline */}
        <section
          ref={genresRef}
          className="scroll-mt-20 py-14 sm:py-20 bg-[#002234] border-y-4 border-[#002f47] relative overflow-hidden"
        >
          <div className="pointer-events-none absolute inset-0 halftone opacity-[0.08] text-[#a0e7ff]" />
          <div className="relative mx-auto max-w-[1360px] px-4 sm:px-6 space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <h2 className="font-headline font-black italic uppercase tracking-tighter text-3xl sm:text-4xl text-white">
                  Explore By Genre
                </h2>
                <p className="mt-1 text-xs font-bold uppercase tracking-widest text-[#a0e7ff]">
                  Tap any category to filter readable comics &amp; upcoming drops right here
                </p>
              </div>
              {exploreGenre !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => handleGenrePick('ALL')}
                  className="self-start sm:self-auto min-h-[38px] px-4 rounded-sm bg-[#E63946] border-2 border-black text-xs font-black uppercase tracking-widest text-white comic-shadow-sm cursor-pointer"
                >
                  Show All Genres
                </button>
              )}
            </div>

            {/* Category Tiles with live counts & personalized "FOR YOU" interest badge */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
              <button
                type="button"
                onClick={() => handleGenrePick('ALL')}
                className={`group relative flex flex-col items-center justify-center gap-2 py-5 px-3 border-4 border-black comic-shadow comic-shadow-hover cursor-pointer transition-colors ${
                  exploreGenre === 'ALL'
                    ? 'bg-[#FFB703] text-[#00101b]'
                    : 'bg-[#002f47] text-white hover:bg-[#a0e7ff] hover:text-[#00101b]'
                }`}
              >
                <LayoutGrid className="h-8 w-8 transition-transform duration-200 group-hover:scale-110" />
                <span className="font-headline font-black uppercase tracking-tighter text-base sm:text-lg leading-none">
                  All
                </span>
                <span
                  className={`font-mono text-[10px] font-bold uppercase ${
                    exploreGenre === 'ALL' ? 'text-[#00101b]/80' : 'text-[#a0e7ff] group-hover:text-[#00101b]'
                  }`}
                >
                  {comics.length} Read · {upcoming.length} Soon
                </span>
              </button>

              {GENRE_TILES.map((g) => {
                const Icon = g.icon;
                const isActive = exploreGenre === g.id;
                const stat = genreStats[g.id];
                const isInterest = profile.interests.includes(g.id);
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => handleGenrePick(g.id)}
                    className={`group relative flex flex-col items-center justify-center gap-2 py-5 px-3 border-4 border-black comic-shadow comic-shadow-hover cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-[#FFB703] text-[#00101b]'
                        : `bg-[#002f47] text-white ${g.hoverBg}`
                    }`}
                  >
                    {isInterest && (
                      <span className="absolute -top-2.5 -right-2 bg-[#E63946] border-2 border-black px-1.5 py-0.5 text-[9px] font-black italic uppercase tracking-wider text-white rotate-6">
                        For You
                      </span>
                    )}
                    <Icon
                      className={`h-8 w-8 transition-transform duration-200 group-hover:scale-110 ${
                        isActive ? 'text-[#00101b]' : `text-[#FFB703] ${g.hoverText}`
                      }`}
                    />
                    <span
                      className={`font-headline font-black uppercase tracking-tighter text-base sm:text-lg leading-none ${
                        isActive ? 'text-[#00101b]' : g.hoverText
                      }`}
                    >
                      {g.label}
                    </span>
                    <span
                      className={`font-mono text-[10px] font-bold uppercase ${
                        isActive
                          ? 'text-[#00101b]/80'
                          : `text-[#a0e7ff] ${g.hoverText}`
                      }`}
                    >
                      {stat.comics} Read · {stat.upcoming} Soon
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Inline Categorized Results Panel */}
            <div className="bg-[#001523] border-4 border-black comic-shadow-lg p-4 sm:p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#002f47] pb-3">
                <h3 className="font-headline font-black italic uppercase tracking-tight text-xl sm:text-2xl text-[#FFB703]">
                  {exploreGenre === 'ALL' ? 'All Categories' : `${exploreGenre} Collection`}
                </h3>
                <span className="font-mono text-xs font-bold text-[#a0e7ff]">
                  {exploreComics.length} available · {exploreUpcoming.length} upcoming
                </span>
              </div>

              {/* Matching Readable Library Comics */}
              {exploreComics.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {exploreComics.map((comic) => {
                    const prog = progressMap[comic.id];
                    return (
                      <article
                        key={`genre-${comic.id}`}
                        className="flex gap-3.5 bg-[#001c2c] border-2 border-[#557a94] hover:border-[#FFB703] p-3 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            onOpenComic(comic, prog?.currentPage ?? 1, prog?.preferredMode ?? 'flip')
                          }
                          className="w-20 aspect-[3/4] shrink-0 overflow-hidden border-2 border-black bg-[#00101b] cursor-pointer"
                        >
                          <PdfCoverImg
                            bundledPdfUrl={comic.bundledPdfUrl}
                            fallbackUrl={comic.coverUrl}
                            alt={comic.title}
                            className="h-full w-full object-cover object-top"
                          />
                        </button>
                        <div className="flex-1 min-w-0 flex flex-col justify-between">
                          <div>
                            <span className="inline-block bg-[#219EBC] border border-black px-1.5 py-0.5 text-[9px] font-black uppercase text-white">
                              {comic.genre}
                            </span>
                            <h4 className="mt-1 font-headline font-black uppercase text-sm text-white leading-tight truncate">
                              {comic.title}
                            </h4>
                            <p className="text-[11px] font-mono text-[#8bafcc]">
                              {comic.pageCount} pages · ★ {comic.rating.toFixed(1)}
                            </p>
                          </div>
                          <div className="mt-2 flex gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                onOpenComic(comic, prog?.currentPage ?? 1, prog?.preferredMode ?? 'flip')
                              }
                              className="flex-1 min-h-[34px] rounded-sm bg-[#FFB703] border-2 border-black text-[10px] font-black italic uppercase text-[#00101b] cursor-pointer"
                            >
                              {prog && prog.currentPage > 1 ? `Resume p.${prog.currentPage}` : 'Read Now'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenComic(comic, prog?.currentPage ?? 1, 'panel')}
                              aria-label={`Open ${comic.title} in panel mode`}
                              className="min-h-[34px] w-[34px] flex items-center justify-center rounded-sm bg-[#002f47] border-2 border-black text-[#a0e7ff] hover:text-white cursor-pointer"
                            >
                              <LayoutGrid className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-sm border-2 border-dashed border-[#557a94] bg-[#001c2c] p-5">
                  <div>
                    <p className="font-headline font-black italic uppercase text-base text-white">
                      No readable {exploreGenre} PDFs in your shelf yet
                    </p>
                    <p className="mt-0.5 text-xs text-[#8bafcc]">
                      Upload your own {exploreGenre} comic PDF below, or set a reminder on upcoming drops.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenImport}
                    className="shrink-0 min-h-[42px] inline-flex items-center justify-center gap-2 px-4 rounded-sm bg-[#FFB703] border-2 border-black text-xs font-black italic uppercase text-[#00101b] comic-shadow-sm cursor-pointer"
                  >
                    <FileUp className="h-4 w-4" />
                    <span>Upload {exploreGenre} PDF</span>
                  </button>
                </div>
              )}

              {/* Matching Upcoming Drops in the selected category */}
              {exploreUpcoming.length > 0 && (
                <div className="pt-2 space-y-3">
                  <p className="text-[11px] font-black uppercase tracking-widest text-[#ff8d8c]">
                    Upcoming In {exploreGenre === 'ALL' ? 'All Genres' : exploreGenre} ({exploreUpcoming.length})
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {exploreUpcoming.map((up) => {
                      const reminded = reminders.includes(up.id);
                      return (
                        <div
                          key={`genre-up-${up.id}`}
                          className="flex items-center gap-3 bg-[#001c2c] border-2 border-[#002f47] hover:border-[#E63946] p-2.5 transition-colors"
                        >
                          <img
                            src={up.fallbackCoverUrl}
                            alt={up.title}
                            loading="lazy"
                            decoding="async"
                            className="h-16 w-12 object-cover object-top border border-black shrink-0"
                          />
                          <div className="flex-1 min-w-0">
                            <p className="font-headline font-black uppercase text-xs text-white truncate">
                              {up.title}
                            </p>
                            <p className="text-[10px] font-mono text-[#FFB703] truncate">
                              {up.genre} · {up.statusTag}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onToggleReminder(up.id)}
                            className={`shrink-0 min-h-[34px] px-2.5 rounded-sm border-2 border-black text-[10px] font-black uppercase cursor-pointer ${
                              reminded
                                ? 'bg-[#FFB703] text-[#00101b]'
                                : 'bg-[#002f47] text-[#a0e7ff] hover:bg-[#E63946] hover:text-white'
                            }`}
                          >
                            {reminded ? 'Saved' : 'Notify'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* MY READING SHELF — Exact 3-Column Progress Cards */}
        <section
          ref={shelfRef}
          className="scroll-mt-20 mx-auto max-w-[1360px] px-4 sm:px-6 py-14 sm:py-20 space-y-12"
        >
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded bg-[#E63946] border-2 border-black text-white comic-shadow-sm shrink-0">
              <Bookmark className="h-6 w-6 fill-current" />
            </div>
            <div>
              <h2 className="font-headline font-black italic uppercase tracking-tighter text-3xl sm:text-4xl text-white leading-none">
                My Reading Shelf
              </h2>
              <p className="mt-1 text-xs font-bold uppercase tracking-widest text-[#8bafcc]">
                Signed in as {profile.displayName} · Progress saved automatically
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {readingShelf.map((comic, idx) => {
              const prog = progressMap[comic.id];
              const pct = Math.min(
                100,
                Math.round((prog.currentPage / Math.max(1, comic.pageCount)) * 100),
              );
              const barColor =
                idx % 3 === 0
                  ? 'bg-[#E63946]'
                  : idx % 3 === 1
                    ? 'bg-[#FFB703]'
                    : 'bg-[#a0e7ff]';
              const textColor =
                idx % 3 === 0
                  ? 'text-[#ff8d8c]'
                  : idx % 3 === 1
                    ? 'text-[#FFB703]'
                    : 'text-[#a0e7ff]';

              return (
                <button
                  key={comic.id}
                  type="button"
                  onClick={() => onOpenComic(comic, prog.currentPage, prog.preferredMode)}
                  className="group flex items-center gap-5 bg-[#001c2c] p-4 border-2 border-[#557a94] comic-shadow-sm hover:border-[#FFB703] transition-all text-left cursor-pointer"
                >
                  <div className="h-28 w-20 sm:h-32 sm:w-24 shrink-0 overflow-hidden border-2 border-black bg-[#00101b]">
                    <PdfCoverImg
                      bundledPdfUrl={comic.bundledPdfUrl}
                      fallbackUrl={comic.coverUrl}
                      alt={comic.title}
                      className="h-full w-full object-cover object-top grayscale group-hover:grayscale-0 transition-all duration-300"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-headline font-black uppercase text-base text-white truncate">
                      {comic.title}
                    </h3>
                    <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wider text-[#8bafcc]">
                      Last read: {formatRelativeTime(prog.lastReadAt)}
                    </p>
                    <div className="mt-3 h-3 w-full bg-[#00101b] border-2 border-[#557a94] overflow-hidden">
                      <div style={{ width: `${pct}%` }} className={`h-full ${barColor}`} />
                    </div>
                    <p className={`mt-1.5 font-mono font-bold text-[11px] uppercase tabular-nums ${textColor}`}>
                      {pct}% complete · Page {prog.currentPage}/{comic.pageCount}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Saved Bookmarks strip (only rendered if bookmarks exist) */}
          {bookmarks.length > 0 && (
            <div className="border-t-2 border-[#002f47] pt-10 space-y-5">
              <h3 className="font-headline text-2xl font-black italic uppercase text-[#FFB703]">
                Pinned Bookmarks ({bookmarks.length})
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {bookmarks.map((bm) => {
                  const comic = comics.find((c) => c.id === bm.issueId);
                  return (
                    <div
                      key={bm.id}
                      className="flex items-center justify-between gap-3 bg-[#001c2c] border-2 border-[#557a94] p-3 comic-shadow-sm"
                    >
                      <button
                        type="button"
                        onClick={() => comic && onOpenComic(comic, bm.pageNumber)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <img
                          src={bm.coverUrl}
                          alt={bm.issueTitle}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          decoding="async"
                          className="h-14 w-10 object-cover border border-black shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-headline font-bold uppercase text-sm text-white truncate">
                            {bm.issueTitle}
                          </p>
                          <p className="text-[11px] font-mono text-[#FFB703]">
                            PAGE {bm.pageNumber}
                          </p>
                          {bm.note && (
                            <p className="text-xs text-[#8bafcc] truncate">{bm.note}</p>
                          )}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveBookmark(bm.issueId, bm.pageNumber)}
                        aria-label="Remove bookmark"
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center text-[#ff8d8c] hover:text-white cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </main>

      {/* Mobile Floating Action Button (Quick Read / Panel View) */}
      <button
        type="button"
        onClick={() => onOpenComic(comics[0], progressMap[comics[0]?.id]?.currentPage ?? 1, 'flip')}
        aria-label="Resume reading"
        className="md:hidden fixed bottom-[86px] right-4 z-30 h-14 w-14 flex items-center justify-center rounded-full bg-[#E63946] border-4 border-black text-white comic-shadow active:scale-95 transition-transform cursor-pointer"
      >
        <BookOpen className="h-6 w-6" />
      </button>

      {/* Bottom Navigation Bar (Mobile — matches handoff PDF 5 destinations) */}
      <footer className="md:hidden fixed bottom-0 inset-x-0 z-40 h-[72px] bg-[#00101b]/96 backdrop-blur-sm border-t-4 border-[#002f47] shadow-[0_-4px_0_0_rgba(0,0,0,0.6)] pb-safe">
        <div className="grid h-full grid-cols-5 items-stretch">
          <button
            type="button"
            onClick={() => scrollToSection('home')}
            className={`flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
              activeNav === 'home'
                ? 'text-[#FFB703] bg-[#002f47] border-b-4 border-[#FFB703]'
                : 'text-[#a0e7ff] opacity-75 hover:opacity-100'
            }`}
          >
            <Home className="h-5 w-5" />
            <span className="text-[10px] font-bold uppercase tracking-wider">Home</span>
          </button>

          <button
            type="button"
            onClick={() => scrollToSection('library')}
            className={`flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
              activeNav === 'library'
                ? 'text-[#FFB703] bg-[#002f47] border-b-4 border-[#FFB703]'
                : 'text-[#a0e7ff] opacity-75 hover:opacity-100'
            }`}
          >
            <BookOpen className="h-5 w-5" />
            <span className="text-[10px] font-bold uppercase tracking-wider">Library</span>
          </button>

          <button
            type="button"
            onClick={onOpenImport}
            className="flex flex-col items-center justify-center gap-0.5 text-[#ff8d8c] hover:text-[#FFB703] transition-colors cursor-pointer"
          >
            <PlusSquare className="h-5 w-5" />
            <span className="text-[10px] font-bold uppercase tracking-wider">Upload</span>
          </button>

          <button
            type="button"
            onClick={() => scrollToSection('genres')}
            className={`flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
              activeNav === 'genres'
                ? 'text-[#FFB703] bg-[#002f47] border-b-4 border-[#FFB703]'
                : 'text-[#a0e7ff] opacity-75 hover:opacity-100'
            }`}
          >
            <LayoutGrid className="h-5 w-5" />
            <span className="text-[10px] font-bold uppercase tracking-wider">Genres</span>
          </button>

          <button
            type="button"
            onClick={onOpenProfile}
            className="flex flex-col items-center justify-center gap-0.5 text-[#a0e7ff] opacity-75 hover:opacity-100 transition-colors cursor-pointer"
          >
            <User className="h-5 w-5" />
            <span className="text-[10px] font-bold uppercase tracking-wider">
              {profile.signedIn ? 'Profile' : 'Login'}
            </span>
          </button>
        </div>
      </footer>

      {/* Desktop Quiet Footer */}
      <div className="hidden md:block bg-[#001523] border-t-4 border-[#002f47] py-6">
        <div className="mx-auto max-w-[1360px] px-6 flex items-center justify-between text-xs font-bold uppercase tracking-widest text-[#8bafcc]">
          <span>Indian Comic Library · Kinetic Ink Edition</span>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => scrollToSection('upcoming')}
              className="hover:text-[#FFB703] transition-colors cursor-pointer"
            >
              Upcoming Releases
            </button>
            <button
              type="button"
              onClick={onOpenImport}
              className="hover:text-[#FFB703] transition-colors cursor-pointer"
            >
              Upload PDF
            </button>
            <button
              type="button"
              onClick={onOpenProfile}
              className="hover:text-[#FFB703] transition-colors cursor-pointer"
            >
              {profile.displayName}
            </button>
          </div>
        </div>
      </div>

      {/* Slide-out Navigation Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#00101b]/80 backdrop-blur-sm flex"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <aside className="w-72 max-w-[82vw] h-full bg-[#001c2c] border-r-4 border-black comic-shadow-lg flex flex-col animate-sheet-in">
            <div className="flex items-center justify-between px-5 py-4 border-b-4 border-[#002f47]">
              <span className="font-headline font-black italic uppercase text-lg text-[#E63946] -rotate-1">
                Indian Comics
              </span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close menu"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded bg-[#E63946] border-2 border-black text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="p-4 space-y-2 flex-1">
              {(
                [
                  { id: 'home', label: 'Home', icon: Home },
                  { id: 'library', label: 'Browse Library', icon: BookOpen },
                  { id: 'upcoming', label: 'Upcoming Releases', icon: CalendarClock },
                  { id: 'genres', label: 'Genres', icon: LayoutGrid },
                  { id: 'shelf', label: 'My Reading Shelf', icon: Bookmark },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => scrollToSection(id)}
                  className="w-full min-h-[48px] flex items-center gap-3 px-4 rounded bg-[#001523] border-2 border-[#002f47] text-sm font-black uppercase tracking-wider text-white hover:bg-[#FFB703] hover:text-[#00101b] hover:border-black transition-colors cursor-pointer"
                >
                  <Icon className="h-4.5 w-4.5" />
                  <span>{label}</span>
                </button>
              ))}

              <div className="pt-4 border-t-2 border-[#002f47] space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenImport();
                  }}
                  className="w-full min-h-[48px] flex items-center gap-3 px-4 rounded bg-[#FFB703] border-2 border-black text-sm font-black italic uppercase tracking-wider text-[#00101b] comic-shadow-sm cursor-pointer"
                >
                  <FileUp className="h-4.5 w-4.5" />
                  <span>Upload PDF Comic</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenProfile();
                  }}
                  className="w-full min-h-[48px] flex items-center gap-3 px-4 rounded bg-[#001523] border-2 border-[#557a94] text-xs font-bold uppercase tracking-wider text-[#cee9ff] hover:border-[#FFB703] transition-colors cursor-pointer"
                >
                  <User className="h-4 w-4" />
                  <span>{profile.signedIn ? profile.displayName : 'Sign In / Profile'}</span>
                </button>
              </div>
            </nav>
          </aside>
        </div>
      )}
    </div>
  );
}
