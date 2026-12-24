import { useEffect, useState } from 'react';
import {
  Bell,
  Bookmark,
  BookOpen,
  Check,
  FileUp,
  LogIn,
  LogOut,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { ComicGenre, ReaderActivity, ReaderProfile } from '../types/comic';
import { formatRelativeTime } from '../lib/storage';

interface ProfileModalProps {
  open: boolean;
  profile: ReaderProfile;
  activities: ReaderActivity[];
  totalComics: number;
  totalBookmarks: number;
  totalPagesRead: number;
  onClose: () => void;
  onSaveProfile: (next: ReaderProfile) => void;
  onRequestSignIn: () => void;
  onSignOut: () => void;
}

const GENRES: ComicGenre[] = ['Mythology', 'Thriller', 'Comedy', 'Horror', 'Action'];

function activityIcon(kind: ReaderActivity['kind']) {
  switch (kind) {
    case 'bookmark':
      return Bookmark;
    case 'interest':
      return Sparkles;
    case 'reminder':
      return Bell;
    case 'upload':
      return FileUp;
    default:
      return BookOpen;
  }
}

export function ProfileModal({
  open,
  profile,
  activities,
  totalComics,
  totalBookmarks,
  totalPagesRead,
  onClose,
  onSaveProfile,
  onRequestSignIn,
  onSignOut,
}: ProfileModalProps) {
  const [name, setName] = useState(
    profile.displayName === 'Guest Reader' ? '' : profile.displayName,
  );
  const [interests, setInterests] = useState<ComicGenre[]>(
    profile.interests.length > 0 ? profile.interests : [profile.favoriteGenre],
  );

  useEffect(() => {
    if (open) {
      setName(profile.displayName === 'Guest Reader' ? '' : profile.displayName);
      setInterests(
        profile.interests.length > 0 ? profile.interests : [profile.favoriteGenre],
      );
    }
  }, [open, profile]);

  if (!open) return null;

  const toggleInterest = (g: ComicGenre) => {
    setInterests((prev) => {
      if (prev.includes(g)) {
        return prev.length === 1 ? prev : prev.filter((item) => item !== g);
      }
      return [...prev, g].slice(0, 5);
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = name.trim() || profile.displayName || 'Comic Fan';
    const handle =
      '@' +
      cleaned
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '')
        .slice(0, 16);
    onSaveProfile({
      ...profile,
      displayName: cleaned,
      handle: handle === '@' ? '@reader' : handle,
      favoriteGenre: interests[0] ?? 'Mythology',
      interests,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#00101b]/88 backdrop-blur-none sm:backdrop-blur-sm p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dynamic-modal-height w-full max-w-md rounded-t-xl sm:rounded-md bg-[#001c2c] border-4 border-black comic-shadow-lg overflow-hidden animate-sheet-in pb-safe flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-4 pb-4 bg-[#002234] border-b-4 border-black shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {profile.photoURL ? (
              <img
                src={profile.photoURL}
                alt={profile.displayName}
                referrerPolicy="no-referrer"
                className="h-11 w-11 rounded border-2 border-black object-cover shrink-0"
              />
            ) : (
              <div className="flex h-11 w-11 items-center justify-center rounded bg-[#FFB703] border-2 border-black text-[#00101b] shrink-0">
                <User className="h-5 w-5" />
              </div>
            )}
            <div className="min-w-0">
              <h2
                id="profile-modal-title"
                className="font-headline text-lg sm:text-xl font-black italic uppercase text-white leading-none truncate"
              >
                {profile.signedIn ? profile.displayName : 'Guest Reader'}
              </h2>
              <p className="text-[11px] font-mono text-[#a0e7ff] mt-0.5 truncate">
                {profile.signedIn && profile.email ? profile.email : profile.handle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile dialog"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded bg-[#E63946] border-2 border-black text-white comic-shadow-sm cursor-pointer shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto scrollbar-subtle p-5 space-y-5">
          {/* Quick Account Stats */}
          <div className="grid grid-cols-3 gap-2">
            {[
              { label: 'Issues', val: totalComics },
              { label: 'Pages', val: totalPagesRead },
              { label: 'Saved', val: totalBookmarks },
            ].map((s) => (
              <div
                key={s.label}
                className="rounded bg-[#001523] border-2 border-[#002f47] p-2.5 text-center"
              >
                <p className="font-headline text-2xl font-black italic text-[#FFB703] tabular-nums leading-none">
                  {s.val}
                </p>
                <p className="mt-1 text-[10px] font-bold uppercase tracking-widest text-[#8bafcc]">
                  {s.label}
                </p>
              </div>
            ))}
          </div>

          {!profile.signedIn && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onRequestSignIn();
              }}
              className="w-full min-h-[46px] flex items-center justify-center gap-2 rounded-sm bg-[#FFB703] border-2 border-black text-xs font-headline font-black italic uppercase tracking-wider text-[#00101b] comic-shadow-sm cursor-pointer"
            >
              <LogIn className="h-4 w-4" />
              <span>Sign In with Google to Sync Account</span>
            </button>
          )}

          {/* Profile & Multi-Select Interests Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-[11px] font-black uppercase tracking-wider text-[#a0e7ff]">
                Display Name
              </span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter your comic alias"
                className="w-full h-11 rounded bg-[#001523] border-2 border-[#002f47] px-3.5 text-sm font-bold text-white placeholder:text-[#557a94] focus:border-[#FFB703] focus:outline-none"
              />
            </label>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-wider text-[#a0e7ff]">
                  Your Interests
                </span>
                <span className="font-mono text-[10px] text-[#FFB703]">
                  {interests.length} / 5 selected
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {GENRES.map((g) => {
                  const active = interests.includes(g);
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() => toggleInterest(g)}
                      className={`h-9 inline-flex items-center gap-1.5 px-3 rounded border-2 border-black text-xs font-black uppercase transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#FFB703] text-[#00101b]'
                          : 'bg-[#002f47] text-[#cee9ff] hover:bg-[#003b59]'
                      }`}
                    >
                      {active && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                      <span>{g}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-3 border-t-2 border-[#002f47]">
              {profile.signedIn ? (
                <button
                  type="button"
                  onClick={() => {
                    onSignOut();
                    onClose();
                  }}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-3 text-xs font-bold uppercase text-[#ff8d8c] hover:text-white cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Sign out</span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[11px] text-[#8bafcc]">
                  <BookOpen className="h-3.5 w-3.5" />
                  Local guest mode
                </span>
              )}

              <button
                type="submit"
                className="min-h-[44px] px-5 rounded bg-[#FFB703] border-2 border-black text-[#00101b] text-xs font-black italic uppercase tracking-wider comic-shadow-sm comic-shadow-hover cursor-pointer"
              >
                Save Preferences
              </button>
            </div>
          </form>

          {/* Recent Account Activity Timeline */}
          <div className="border-t-2 border-[#002f47] pt-4 space-y-3">
            <h3 className="text-[11px] font-black uppercase tracking-widest text-[#FFB703]">
              Recent Activity ({activities.length})
            </h3>

            {activities.length === 0 ? (
              <p className="text-xs text-[#8bafcc] bg-[#001523] border border-[#002f47] rounded p-3 text-center">
                Open a comic, save a bookmark, or pick genres to build your reading history.
              </p>
            ) : (
              <ul className="space-y-2 max-h-48 overflow-y-auto scrollbar-subtle pr-1">
                {activities.slice(0, 12).map((act) => {
                  const Icon = activityIcon(act.kind);
                  return (
                    <li
                      key={act.id}
                      className="flex items-start gap-2.5 bg-[#001523] border border-[#002f47] rounded-sm px-3 py-2"
                    >
                      <span className="mt-0.5 flex h-6 w-6 items-center justify-center rounded-sm bg-[#002f47] text-[#FFB703] shrink-0">
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-white truncate">{act.title}</p>
                        <p className="text-[10px] text-[#8bafcc] truncate">
                          {act.detail}
                          {act.genre ? ` · ${act.genre}` : ''}
                        </p>
                      </div>
                      <span className="text-[9px] font-mono text-[#557a94] shrink-0 mt-0.5">
                        {formatRelativeTime(act.createdAt)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
