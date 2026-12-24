import { useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  Check,
  Flame,
  Ghost,
  Laugh,
  Loader2,
  ShieldAlert,
  Sparkles,
  Swords,
  Zap,
} from 'lucide-react';
import { ComicGenre } from '../types/comic';
import { HERO_BACKDROP_URL, SAMPLE_COMICS } from '../data/sampleComics';

interface LoginScreenProps {
  initialInterests: ComicGenre[];
  busy: boolean;
  error: string | null;
  onGoogleSignIn: (selectedInterests: ComicGenre[]) => Promise<void>;
  onContinueAsGuest: (selectedInterests: ComicGenre[]) => void;
}

const INTEREST_OPTIONS: {
  id: ComicGenre;
  label: string;
  tagline: string;
  icon: typeof Laugh;
  accent: string;
}[] = [
  { id: 'Mythology', label: 'Mythology', tagline: 'Epics & Heroes', icon: Sparkles, accent: '#219EBC' },
  { id: 'Action', label: 'Action', tagline: 'Power & Swag', icon: Swords, accent: '#FFB703' },
  { id: 'Comedy', label: 'Comedy', tagline: 'Classic Laughs', icon: Laugh, accent: '#E63946' },
  { id: 'Thriller', label: 'Thriller', tagline: 'Noir & Mystery', icon: ShieldAlert, accent: '#a0e7ff' },
  { id: 'Horror', label: 'Horror', tagline: 'Dark Tales', icon: Ghost, accent: '#ff7351' },
];

export function LoginScreen({
  initialInterests,
  busy,
  error,
  onGoogleSignIn,
  onContinueAsGuest,
}: LoginScreenProps) {
  const [selected, setSelected] = useState<ComicGenre[]>(
    initialInterests.length > 0 ? initialInterests : ['Mythology', 'Comedy'],
  );

  const toggleInterest = (genre: ComicGenre) => {
    setSelected((prev) => {
      if (prev.includes(genre)) {
        return prev.length === 1 ? prev : prev.filter((g) => g !== genre);
      }
      return [...prev, genre].slice(0, 5);
    });
  };

  const fanCovers = SAMPLE_COMICS.slice(0, 3);

  return (
    <div className="relative min-h-[100dvh] w-full overflow-x-clip bg-[#00101b] text-[#cee9ff] flex flex-col pt-safe pb-safe">
      {/* Layered Comic Atmosphere */}
      <div className="pointer-events-none fixed inset-0 z-0">
        <img
          src={HERO_BACKDROP_URL}
          alt="Comic superhero over Mumbai skyline"
          referrerPolicy="no-referrer"
          fetchPriority="high"
          decoding="async"
          className="h-full w-full object-cover object-center grayscale contrast-125 opacity-30"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-[#00101b]/95 via-[#001523]/80 to-[#002234]/95" />
        <div className="absolute inset-0 halftone opacity-[0.14] text-[#a0e7ff]" />
        <div className="absolute inset-0 action-lines opacity-75" />
      </div>

      {/* Minimal Top Masthead */}
      <header className="relative z-10 flex items-center justify-between px-4 sm:px-8 pt-4 pb-2">
        <div className="inline-flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-sm bg-[#E63946] border-2 border-black text-white comic-shadow-sm -rotate-3">
            <Zap className="h-5 w-5 fill-current" />
          </span>
          <span className="font-headline font-black italic uppercase tracking-tighter text-base sm:text-xl text-[#FFB703] drop-shadow-[2px_2px_0_#000]">
            Indian Comic Library
          </span>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => onContinueAsGuest(selected)}
          className="min-h-[40px] px-3.5 rounded-sm bg-[#001c2c]/90 border-2 border-[#557a94] text-[11px] font-black uppercase tracking-widest text-[#a0e7ff] hover:border-[#FFB703] hover:text-white transition-colors cursor-pointer disabled:opacity-50"
        >
          Skip
        </button>
      </header>

      {/* Main Split Stage (Single-column mobile, 12-col kinetic split desktop) */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 sm:px-8 py-6 sm:py-10">
        <div className="w-full max-w-[1160px] grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* LEFT: Comic Hero Pitch & Real Fanned Issue Deck */}
          <div className="lg:col-span-6 space-y-5 sm:space-y-7 text-center lg:text-left">
            <div className="inline-flex items-center gap-1.5 bg-[#E63946] border-2 border-black px-3.5 py-1 text-[11px] font-black italic uppercase tracking-widest text-white -rotate-2 comic-shadow-sm">
              <Flame className="h-3.5 w-3.5 fill-current" />
              <span>Your Personal Desi Comic Vault</span>
            </div>

            <h1 className="font-headline font-black italic uppercase tracking-tighter leading-[0.92] text-[clamp(2.4rem,7vw,4.6rem)] text-white drop-shadow-[5px_5px_0_#E63946]">
              Read, Collect &amp;
              <br />
              <span className="text-[#FFB703] drop-shadow-[5px_5px_0_#000]">
                Flip Every Saga
              </span>
            </h1>

            {/* Speech Bubble Callout */}
            <div className="relative inline-block max-w-md bg-[#F1FAEE] text-[#00101b] px-5 py-3.5 rounded-lg border-4 border-black comic-shadow -rotate-1 text-left">
              <div
                aria-hidden="true"
                className="speech-bubble-tail hidden lg:block absolute -bottom-4 left-8 h-4 w-5 bg-[#F1FAEE] border-l-4 border-black"
              />
              <p className="font-headline font-extrabold uppercase italic text-sm sm:text-base leading-snug">
                Sign in to unlock <span className="text-[#E63946]">synced progress</span>,{' '}
                bookmarks &amp; picks tailored to your genres!
              </p>
            </div>

            {/* Real Fanned Comic Covers (Compact on mobile, bold on desktop) */}
            <div className="relative mx-auto lg:mx-0 flex items-end justify-center lg:justify-start pt-2 pb-3 h-[190px] sm:h-[250px] max-w-[380px]">
              {fanCovers.map((comic, idx) => {
                const posClass =
                  idx === 0
                    ? '-rotate-12 -translate-x-12 sm:-translate-x-16 z-10'
                    : idx === 1
                      ? 'rotate-0 -translate-y-3 z-20 scale-105'
                      : 'rotate-12 translate-x-12 sm:translate-x-16 z-10';
                return (
                  <div
                    key={comic.id}
                    className={`absolute w-[112px] sm:w-[144px] aspect-[3/4] border-4 border-black bg-[#001c2c] comic-shadow-lg overflow-hidden transition-transform duration-300 hover:-translate-y-4 hover:z-30 ${posClass}`}
                  >
                    <img
                      src={comic.coverUrl}
                      alt={comic.title}
                      decoding="async"
                      fetchPriority={idx === 1 ? 'high' : 'auto'}
                      className="h-full w-full object-cover object-top"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent px-1.5 py-1">
                      <p className="truncate font-headline text-[9px] font-black uppercase text-[#FFB703]">
                        {comic.title}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* RIGHT: Comic-Styled Account Sign-In & Interests Panel */}
          <section className="lg:col-span-6 w-full max-w-lg mx-auto">
            <div className="relative bg-[#001c2c] border-4 border-black comic-shadow-lg p-5 sm:p-7 space-y-5">
              {/* Top-Right Rotated Sticker Badge */}
              <div className="pointer-events-none absolute -top-4 -right-2 sm:-right-3 bg-[#FFB703] border-2 border-black px-3 py-1 font-headline font-black italic uppercase text-[11px] text-[#00101b] rotate-6 comic-shadow-sm">
                Free Forever!
              </div>

              <div className="space-y-1">
                <h2 className="font-headline font-black italic uppercase tracking-tight text-2xl sm:text-3xl text-white leading-none">
                  Start Your Adventure
                </h2>
                <p className="text-xs sm:text-sm text-[#8bafcc]">
                  Pick the genres you love, then sign in to save your library activity.
                </p>
              </div>

              {/* Multi-Select Genre Interests Picker */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-black uppercase tracking-widest text-[#a0e7ff]">
                    Your Comic Interests
                  </span>
                  <span className="font-mono text-[11px] font-bold text-[#FFB703]">
                    {selected.length} selected
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {INTEREST_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = selected.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleInterest(opt.id)}
                        className={`relative min-h-[54px] flex items-center gap-2 px-3 py-2 rounded-sm border-2 text-left transition-all cursor-pointer active:scale-[0.98] ${
                          active
                            ? 'bg-[#FFB703] border-black text-[#00101b] comic-shadow-sm'
                            : 'bg-[#00101b] border-[#557a94] text-[#cee9ff] hover:border-[#a0e7ff]'
                        }`}
                      >
                        <Icon
                          className="h-4.5 w-4.5 shrink-0"
                          style={{ color: active ? '#00101b' : opt.accent }}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-headline font-black uppercase text-xs leading-none truncate">
                            {opt.label}
                          </p>
                          <p
                            className={`text-[9px] font-bold mt-0.5 truncate ${
                              active ? 'text-[#00101b]/75' : 'text-[#8bafcc]'
                            }`}
                          >
                            {opt.tagline}
                          </p>
                        </div>
                        {active && (
                          <span className="absolute -top-1.5 -right-1.5 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-[#E63946] border border-black text-white">
                            <Check className="h-2.5 w-2.5 stroke-[3]" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {error && (
                <div className="rounded-sm bg-[#E63946]/20 border-2 border-[#E63946] px-3.5 py-2.5 text-xs font-bold text-[#ffd2c8]">
                  {error}
                </div>
              )}

              {/* Primary Google Sign-In Button */}
              <div className="space-y-3 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onGoogleSignIn(selected)}
                  className="w-full min-h-[54px] flex items-center justify-center gap-3 px-5 rounded-sm bg-[#FFB703] border-4 border-black text-[#00101b] font-headline font-black italic uppercase tracking-wide text-sm sm:text-base comic-shadow comic-shadow-hover cursor-pointer disabled:opacity-70"
                >
                  {busy ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" />
                      <span>Signing You In...</span>
                    </>
                  ) : (
                    <>
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white border-2 border-black shrink-0">
                        <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
                          <path
                            fill="#EA4335"
                            d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3.1 14.7 2 12 2 6.5 2 2 6.5 2 12s4.5 10 10 10c5.8 0 9.6-4.1 9.6-9.8 0-.7-.1-1.2-.2-2H12z"
                          />
                        </svg>
                      </span>
                      <span>Continue with Google</span>
                      <ArrowRight className="h-4.5 w-4.5" />
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onContinueAsGuest(selected)}
                  className="w-full min-h-[48px] flex items-center justify-center gap-2 px-4 rounded-sm bg-[#00101b] border-2 border-[#a0e7ff] text-[#a0e7ff] hover:bg-[#a0e7ff] hover:text-[#00101b] font-headline font-black italic uppercase tracking-wider text-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  <span>Browse as Guest (On This Device)</span>
                </button>
              </div>

              {/* Compact What's Saved Row */}
              <div className="grid grid-cols-3 gap-2 pt-3 border-t-2 border-[#002f47] text-center">
                {[
                  { icon: Bookmark, label: 'Bookmarks' },
                  { icon: Zap, label: 'Progress Sync' },
                  { icon: Sparkles, label: 'Your Genres' },
                ].map(({ icon: Icon, label }) => (
                  <div key={label} className="flex flex-col items-center gap-1 py-1">
                    <Icon className="h-4 w-4 text-[#FFB703]" />
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#8bafcc]">
                      {label}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
