import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Zap } from 'lucide-react';
import { CHACHA_PDF_URL, SAMPLE_COMICS, UPCOMING_COMICS } from './data/sampleComics';
import {
  BookmarkItem,
  ComicGenre,
  ComicIssue,
  ReaderActivity,
  ReaderMode,
  ReaderProfile,
  ReadingDirection,
  ReadingProgress,
  UpcomingComic,
  UserPreferences,
} from './types/comic';
import {
  deletePdfBlob,
  loadBookmarks,
  loadCustomUpcoming,
  loadGuestEntered,
  loadHypeVotes,
  loadImportedComicMeta,
  loadLocalActivities,
  loadPreferences,
  loadProfile,
  loadProgressMap,
  loadUpcomingReminders,
  saveBookmarks,
  saveCustomUpcoming,
  saveGuestEntered,
  saveHypeVotes,
  saveImportedComicMeta,
  saveLocalActivities,
  savePreferences,
  saveProfile,
  saveProgress,
  saveUpcomingReminders,
} from './lib/storage';
import { LibraryHome } from './components/LibraryHome';
import { LoginScreen } from './components/LoginScreen';

const loadFirebase = () => import('./lib/firebase');

const PageFlipReader = lazy(() =>
  import('./components/PageFlipReader').then((m) => ({ default: m.PageFlipReader })),
);
const PdfUploadModal = lazy(() =>
  import('./components/PdfUploadModal').then((m) => ({ default: m.PdfUploadModal })),
);
const ProfileModal = lazy(() =>
  import('./components/ProfileModal').then((m) => ({ default: m.ProfileModal })),
);
const ScheduleComicModal = lazy(() =>
  import('./components/ScheduleComicModal').then((m) => ({ default: m.ScheduleComicModal })),
);

interface ActiveSession {
  issueId: string;
  initialPage: number;
  initialMode: ReaderMode;
}

export default function App() {
  const [guestEntered, setGuestEntered] = useState<boolean>(() => loadGuestEntered());
  const [showLoginScreen, setShowLoginScreen] = useState<boolean>(false);
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [preferences, setPreferences] = useState<UserPreferences>(() => loadPreferences());
  const [profile, setProfile] = useState<ReaderProfile>(() => loadProfile());
  const [activities, setActivities] = useState<ReaderActivity[]>(() => loadLocalActivities());
  const [importedComics, setImportedComics] = useState<ComicIssue[]>(() =>
    loadImportedComicMeta(),
  );
  const [directionOverrides, setDirectionOverrides] = useState<Record<string, ReadingDirection>>(
    {},
  );
  const [progressMap, setProgressMap] = useState<Record<string, ReadingProgress>>(() =>
    loadProgressMap(),
  );
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>(() => loadBookmarks());
  const [reminders, setReminders] = useState<string[]>(() => loadUpcomingReminders());
  const [hypeVotes, setHypeVotes] = useState<string[]>(() => loadHypeVotes());
  const [customUpcoming, setCustomUpcoming] = useState<UpcomingComic[]>(() => loadCustomUpcoming());
  const [activeSession, setActiveSession] = useState<ActiveSession | null>(null);
  const [importOpen, setImportOpen] = useState<boolean>(false);
  const [importTargetUpcoming, setImportTargetUpcoming] = useState<UpcomingComic | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState<boolean>(false);
  const [editingUpcoming, setEditingUpcoming] = useState<UpcomingComic | null>(null);
  const [profileOpen, setProfileOpen] = useState<boolean>(false);

  const pendingInterestsRef = useRef<ComicGenre[] | undefined>(undefined);
  const progressSyncTimerRef = useRef<number | null>(null);
  const authBusyRef = useRef(false);

  // Clean up debounced progress sync timer on unmount
  useEffect(() => {
    return () => {
      if (progressSyncTimerRef.current !== null) {
        window.clearTimeout(progressSyncTimerRef.current);
      }
    };
  }, []);

  // Auth Readiness Gate — hydrate remote Firestore profile, interests, progress, bookmarks & activity
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    void Promise.all([import('firebase/auth'), loadFirebase()])
      .then(([{ onAuthStateChanged }, firebase]) => {
        if (!active) return;

        void firebase.completeGoogleSignInRedirect().catch((error: unknown) => {
          if (active) {
            setAuthError(firebase.getGoogleSignInErrorMessage(error));
            setShowLoginScreen(true);
          }
        });

        unsubscribe = onAuthStateChanged(firebase.auth, async (user) => {
          if (user) {
            try {
              const remote = await firebase.ensureAndLoadUserData(
                user,
                pendingInterestsRef.current,
              );
              pendingInterestsRef.current = undefined;

              const nextProfile: ReaderProfile = {
                uid: user.uid,
                displayName: remote.displayName,
                email: remote.email,
                photoURL: remote.photoURL,
                handle: remote.handle,
                favoriteGenre: remote.favoriteGenre,
                interests: remote.interests,
                signedIn: true,
              };
              setProfile(nextProfile);
              saveProfile(nextProfile);

              if (Object.keys(remote.progressMap).length > 0) {
                setProgressMap((prev) => ({ ...prev, ...remote.progressMap }));
              }
              if (remote.bookmarks.length > 0) {
                setBookmarks(remote.bookmarks);
                saveBookmarks(remote.bookmarks);
              }
              if (remote.reminders.length > 0) {
                setReminders(remote.reminders);
                saveUpcomingReminders(remote.reminders);
              }
              if (remote.hypeVotes.length > 0) {
                setHypeVotes(remote.hypeVotes);
                saveHypeVotes(remote.hypeVotes);
              }
              setActivities(remote.activities);
              saveLocalActivities(remote.activities);
              setShowLoginScreen(false);
              setAuthError(null);
            } catch (err) {
              console.error('Failed to sync signed-in user profile:', err);
              const fallbackProfile: ReaderProfile = {
                uid: user.uid,
                displayName: user.displayName || 'Comic Fan',
                email: user.email || '',
                photoURL: user.photoURL || '',
                handle: firebase.makeHandleFromName(user.displayName || 'reader'),
                favoriteGenre: profile.favoriteGenre,
                interests: profile.interests,
                signedIn: true,
              };
              setProfile(fallbackProfile);
              saveProfile(fallbackProfile);
              setShowLoginScreen(false);
            }
          } else {
            setProfile((prev) => {
              if (!prev.signedIn) return prev;
              const reset: ReaderProfile = {
                displayName: 'Guest Reader',
                handle: '@desicomics',
                favoriteGenre: prev.favoriteGenre,
                interests: prev.interests,
                signedIn: false,
              };
              saveProfile(reset);
              return reset;
            });
          }
        });
      })
      .catch((error: unknown) => {
        if (active) {
          console.error('Failed to initialize Firebase authentication:', error);
          setAuthError('Firebase sign-in could not be initialized. Check your connection and try again.');
          setShowLoginScreen(true);
        }
      });

    return () => {
      active = false;
      unsubscribe?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep dark mode class synced
  useEffect(() => {
    const root = document.documentElement;
    if (preferences.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [preferences.theme]);

  const recordActivity = useCallback(
    (event: Omit<ReaderActivity, 'id' | 'createdAt'>) => {
      const localEntry: ReaderActivity = {
        ...event,
        id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: Date.now(),
      };
      setActivities((prev) => {
        const next = [localEntry, ...prev].slice(0, 30);
        saveLocalActivities(next);
        return next;
      });
      if (profile.signedIn && profile.uid) {
        const uid = profile.uid;
        void loadFirebase()
          .then(({ logUserActivity }) => logUserActivity(uid, event))
          .catch((err) => console.error('Activity sync skipped:', err));
      }
    },
    [profile.signedIn, profile.uid],
  );

  const allComics = useMemo(() => {
    return [...importedComics, ...SAMPLE_COMICS].map((c) =>
      directionOverrides[c.id] ? { ...c, readingDirection: directionOverrides[c.id] } : c,
    );
  }, [directionOverrides, importedComics]);

  const allUpcoming = useMemo(() => {
    return [...customUpcoming, ...UPCOMING_COMICS];
  }, [customUpcoming]);

  const activeIssue = useMemo(
    () => (activeSession ? allComics.find((c) => c.id === activeSession.issueId) ?? null : null),
    [activeSession, allComics],
  );

  const totalPagesRead = useMemo(
    () => Object.values(progressMap).reduce((sum, p) => sum + p.currentPage, 0),
    [progressMap],
  );

  const handleGoogleSignIn = useCallback(async (selectedInterests: ComicGenre[]) => {
    if (authBusyRef.current) return;
    authBusyRef.current = true;
    setAuthBusy(true);
    setAuthError(null);
    pendingInterestsRef.current = selectedInterests;
    let getErrorMessage: ((error: unknown) => string) | undefined;
    try {
      const firebase = await loadFirebase();
      getErrorMessage = firebase.getGoogleSignInErrorMessage;
      await firebase.signInWithGoogleAccount();
      setGuestEntered(true);
      saveGuestEntered(true);
    } catch (err) {
      if (getErrorMessage) {
        setAuthError(getErrorMessage(err));
      } else {
        console.error('Failed to load Google sign-in services:', err);
        setAuthError('Could not load Google sign-in. Check your connection and try again.');
      }
    } finally {
      authBusyRef.current = false;
      setAuthBusy(false);
    }
  }, []);

  const handleContinueAsGuest = useCallback((selectedInterests: ComicGenre[]) => {
    setProfile((prev) => {
      const next: ReaderProfile = {
        ...prev,
        interests: selectedInterests.length > 0 ? selectedInterests : prev.interests,
        favoriteGenre: selectedInterests[0] ?? prev.favoriteGenre,
        signedIn: false,
      };
      saveProfile(next);
      return next;
    });
    setGuestEntered(true);
    saveGuestEntered(true);
    setShowLoginScreen(false);
    setAuthError(null);
  }, []);

  const handleSignOut = useCallback(async () => {
    try {
      const firebase = await loadFirebase();
      await firebase.signOutAccount();
    } catch (err) {
      console.error('Sign-out request failed:', err);
    }
    const reset: ReaderProfile = {
      displayName: 'Guest Reader',
      handle: '@desicomics',
      favoriteGenre: profile.favoriteGenre,
      interests: profile.interests,
      signedIn: false,
    };
    setProfile(reset);
    saveProfile(reset);
    setGuestEntered(false);
    saveGuestEntered(false);
    setShowLoginScreen(true);
  }, [profile.favoriteGenre, profile.interests]);

  const handleUpdatePreferences = useCallback((patch: Partial<UserPreferences>) => {
    setPreferences((prev) => {
      const next = { ...prev, ...patch };
      savePreferences(next);
      return next;
    });
  }, []);

  const handleSaveProfile = useCallback(
    (next: ReaderProfile) => {
      setProfile(next);
      saveProfile(next);
      if (next.signedIn && next.uid) {
        const uid = next.uid;
        void loadFirebase()
          .then(({ syncUserProfileAndInterests }) =>
            syncUserProfileAndInterests(uid, {
              displayName: next.displayName,
              photoURL: next.photoURL,
              handle: next.handle,
              favoriteGenre: next.favoriteGenre,
              interests: next.interests,
            }),
          )
          .catch((err) => console.error('Profile sync error:', err));
      }
      recordActivity({
        kind: 'interest',
        title: 'Updated genre interests',
        detail: next.interests.join(', '),
        genre: next.favoriteGenre,
        issueId: '',
      });
    },
    [recordActivity],
  );

  const handleOpenComic = useCallback(
    (issue: ComicIssue, page = 1, mode?: ReaderMode) => {
      setActiveSession({
        issueId: issue.id,
        initialPage: page,
        initialMode: mode ?? preferences.defaultMode,
      });
      recordActivity({
        kind: 'read',
        title: issue.title,
        detail: `Opened page ${page} (${mode ?? preferences.defaultMode})`,
        genre: issue.genre,
        issueId: issue.id,
      });
    },
    [preferences.defaultMode, recordActivity],
  );

  const handleOpenTeaserInReader = useCallback((sourceIssueId: string, pageNumber: number) => {
    setActiveSession({
      issueId: sourceIssueId,
      initialPage: pageNumber,
      initialMode: 'flip',
    });
  }, []);

  const handleToggleReminder = useCallback(
    (id: string) => {
      setReminders((prev) => {
        const adding = !prev.includes(id);
        const next = adding ? [...prev, id] : prev.filter((item) => item !== id);
        saveUpcomingReminders(next);
        if (profile.signedIn && profile.uid) {
          const uid = profile.uid;
          void loadFirebase()
            .then(({ syncUserReminders }) => syncUserReminders(uid, next))
            .catch((err) => console.error('Reminders sync error:', err));
        }
        if (adding) {
          const item = allUpcoming.find((u) => u.id === id);
          if (item) {
            recordActivity({
              kind: 'reminder',
              title: item.title,
              detail: 'Saved release reminder',
              genre: item.genre,
              issueId: item.id,
            });
          }
        }
        return next;
      });
    },
    [allUpcoming, profile.signedIn, profile.uid, recordActivity],
  );

  const handleToggleHype = useCallback(
    (id: string) => {
      setHypeVotes((prev) => {
        const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
        saveHypeVotes(next);
        if (profile.signedIn && profile.uid) {
          const uid = profile.uid;
          void loadFirebase()
            .then(({ syncUserHypeVotes }) => syncUserHypeVotes(uid, next))
            .catch((err) => console.error('Hype sync error:', err));
        }
        return next;
      });
    },
    [profile.signedIn, profile.uid],
  );

  const handleOpenLinkedIssue = useCallback((issueId: string) => {
    setActiveSession({
      issueId,
      initialPage: 1,
      initialMode: 'flip',
    });
  }, []);

  const handleOpenScheduleModal = useCallback((editing?: UpcomingComic) => {
    setEditingUpcoming(editing ?? null);
    setScheduleOpen(true);
  }, []);

  const handleSaveUpcoming = useCallback(
    (item: UpcomingComic, attachedIssue?: ComicIssue) => {
      setCustomUpcoming((prev) => {
        const exists = prev.some((u) => u.id === item.id);
        const next = exists ? prev.map((u) => (u.id === item.id ? item : u)) : [item, ...prev];
        saveCustomUpcoming(next);
        return next;
      });
      if (attachedIssue) {
        setImportedComics((prev) => {
          const next = [attachedIssue, ...prev.filter((c) => c.id !== attachedIssue.id)];
          saveImportedComicMeta(next);
          return next;
        });
      }
      recordActivity({
        kind: 'reminder',
        title: item.title,
        detail: 'Scheduled upcoming poster countdown',
        genre: item.genre,
        issueId: item.id,
      });
    },
    [recordActivity],
  );

  const handleDeleteCustomUpcoming = useCallback((id: string) => {
    setCustomUpcoming((prev) => {
      const next = prev.filter((u) => u.id !== id);
      saveCustomUpcoming(next);
      return next;
    });
  }, []);

  const handleUploadPdfForUpcoming = useCallback((item: UpcomingComic) => {
    setImportTargetUpcoming(item);
    setImportOpen(true);
  }, []);

  const handleProgressChange = useCallback(
    (page: number, mode: ReaderMode) => {
      if (!activeIssue) return;
      const entry: ReadingProgress = {
        issueId: activeIssue.id,
        currentPage: page,
        totalPages: activeIssue.pageCount,
        lastReadAt: Date.now(),
        preferredMode: mode,
      };
      const next = saveProgress(entry);
      setProgressMap(next);

      // Debounce remote Firestore progress writes (>= 1s) to stay quota-friendly
      if (profile.signedIn && profile.uid) {
        const uid = profile.uid;
        if (progressSyncTimerRef.current !== null) {
          window.clearTimeout(progressSyncTimerRef.current);
        }
        progressSyncTimerRef.current = window.setTimeout(() => {
          void loadFirebase()
            .then(({ syncReadingProgress }) => syncReadingProgress(uid, entry))
            .catch((err) => console.error('Progress sync error:', err));
        }, 1200);
      }
    },
    [activeIssue, profile.signedIn, profile.uid],
  );

  const handleToggleBookmark = useCallback(
    (pageNumber: number, note?: string) => {
      if (!activeIssue) return;
      const bookmarkId = `${activeIssue.id}-p${pageNumber}`;
      setBookmarks((prev) => {
        const existingIndex = prev.findIndex(
          (b) => b.issueId === activeIssue.id && b.pageNumber === pageNumber,
        );
        let next: BookmarkItem[];
        if (existingIndex >= 0 && !note) {
          next = prev.filter((_, i) => i !== existingIndex);
          if (profile.signedIn && profile.uid) {
            const uid = profile.uid;
            void loadFirebase()
              .then(({ syncDeleteBookmark }) => syncDeleteBookmark(uid, bookmarkId))
              .catch((err) => console.error('Bookmark delete error:', err));
          }
        } else if (existingIndex >= 0 && note) {
          const updated = { ...prev[existingIndex], note };
          next = prev.map((b, i) => (i === existingIndex ? updated : b));
          if (profile.signedIn && profile.uid) {
            const uid = profile.uid;
            void loadFirebase()
              .then(({ syncSaveBookmark }) => syncSaveBookmark(uid, updated))
              .catch((err) => console.error('Bookmark update error:', err));
          }
        } else {
          const created: BookmarkItem = {
            id: bookmarkId,
            issueId: activeIssue.id,
            issueTitle: activeIssue.title,
            coverUrl: activeIssue.coverUrl,
            pageNumber,
            note: note ?? '',
            createdAt: Date.now(),
          };
          next = [created, ...prev];
          if (profile.signedIn && profile.uid) {
            const uid = profile.uid;
            void loadFirebase()
              .then(({ syncSaveBookmark }) => syncSaveBookmark(uid, created))
              .catch((err) => console.error('Bookmark save error:', err));
          }
          recordActivity({
            kind: 'bookmark',
            title: activeIssue.title,
            detail: `Bookmarked page ${pageNumber}`,
            genre: activeIssue.genre,
            issueId: activeIssue.id,
          });
        }
        saveBookmarks(next);
        return next;
      });
    },
    [activeIssue, profile.signedIn, profile.uid, recordActivity],
  );

  const handleRemoveBookmark = useCallback(
    (issueId: string, pageNumber: number) => {
      const bmId = `${issueId}-p${pageNumber}`;
      setBookmarks((prev) => {
        const next = prev.filter((b) => !(b.issueId === issueId && b.pageNumber === pageNumber));
        saveBookmarks(next);
        return next;
      });
      if (profile.signedIn && profile.uid) {
        const uid = profile.uid;
        void loadFirebase()
          .then(({ syncDeleteBookmark }) => syncDeleteBookmark(uid, bmId))
          .catch((err) => console.error('Bookmark remove error:', err));
      }
    },
    [profile.signedIn, profile.uid],
  );

  const handleImported = useCallback(
    (issue: ComicIssue, linkedUpcomingId?: string) => {
      setImportedComics((prev) => {
        const next = [issue, ...prev];
        saveImportedComicMeta(next);
        return next;
      });
      if (linkedUpcomingId) {
        setCustomUpcoming((prev) => {
          const next = prev.map((u) =>
            u.id === linkedUpcomingId ? { ...u, linkedIssueId: issue.id } : u,
          );
          saveCustomUpcoming(next);
          return next;
        });
      }
      recordActivity({
        kind: 'upload',
        title: issue.title,
        detail: `Uploaded PDF (${issue.pageCount} pages)`,
        genre: issue.genre,
        issueId: issue.id,
      });
      setActiveSession({
        issueId: issue.id,
        initialPage: 1,
        initialMode: 'flip',
      });
    },
    [recordActivity],
  );

  const handleDeleteImported = useCallback(
    (issueId: string) => {
      setImportedComics((prev) => {
        const next = prev.filter((c) => c.id !== issueId);
        saveImportedComicMeta(next);
        return next;
      });
      setBookmarks((prev) => {
        const next = prev.filter((b) => b.issueId !== issueId);
        saveBookmarks(next);
        return next;
      });
      deletePdfBlob(issueId);
      if (activeSession?.issueId === issueId) {
        setActiveSession(null);
      }
    },
    [activeSession?.issueId],
  );

  const handleDirectionChange = useCallback((issueId: string, direction: ReadingDirection) => {
    setDirectionOverrides((prev) => ({ ...prev, [issueId]: direction }));
    setImportedComics((prev) => {
      const found = prev.some((c) => c.id === issueId);
      if (!found) return prev;
      const next = prev.map((c) => (c.id === issueId ? { ...c, readingDirection: direction } : c));
      saveImportedComicMeta(next);
      return next;
    });
  }, []);

  const handleDownloadSamplePdf = useCallback(async () => {
    const a = document.createElement('a');
    a.href = CHACHA_PDF_URL;
    a.download = 'CHACHA_CHAUDHARY_BIG_HEAD.pdf';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }, []);

  // First-visit Comic-Style Login & Interests Gate (instant first paint from local cache)
  if (showLoginScreen || (!profile.signedIn && !guestEntered)) {
    return (
      <LoginScreen
        initialInterests={profile.interests}
        busy={authBusy}
        error={authError}
        onGoogleSignIn={handleGoogleSignIn}
        onContinueAsGuest={handleContinueAsGuest}
      />
    );
  }

  return (
    <>
      <LibraryHome
        comics={allComics}
        upcoming={allUpcoming}
        reminders={reminders}
        hypeVotes={hypeVotes}
        progressMap={progressMap}
        bookmarks={bookmarks}
        profile={profile}
        onOpenComic={handleOpenComic}
        onOpenTeaserInReader={handleOpenTeaserInReader}
        onOpenLinkedIssue={handleOpenLinkedIssue}
        onOpenScheduleModal={handleOpenScheduleModal}
        onUploadPdfForUpcoming={handleUploadPdfForUpcoming}
        onDeleteCustomUpcoming={handleDeleteCustomUpcoming}
        onToggleReminder={handleToggleReminder}
        onToggleHype={handleToggleHype}
        onOpenImport={() => {
          setImportTargetUpcoming(null);
          setImportOpen(true);
        }}
        onOpenProfile={() => setProfileOpen(true)}
        onDeleteImported={handleDeleteImported}
        onRemoveBookmark={handleRemoveBookmark}
      />

      {activeIssue && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-[#00101b] text-[#FFB703]">
              <div className="flex h-12 w-12 items-center justify-center rounded-sm bg-[#E63946] border-4 border-black text-white comic-shadow -rotate-3">
                <Zap className="h-6 w-6 fill-current" />
              </div>
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-[#a0e7ff]">
                <Loader2 className="h-4 w-4 animate-spin text-[#FFB703]" />
                <span>Opening Reader...</span>
              </div>
            </div>
          }
        >
          <PageFlipReader
            issue={activeIssue}
            initialPage={activeSession?.initialPage ?? 1}
            initialMode={activeSession?.initialMode ?? preferences.defaultMode}
            preferences={preferences}
            bookmarks={bookmarks}
            onClose={() => setActiveSession(null)}
            onProgressChange={handleProgressChange}
            onToggleBookmark={handleToggleBookmark}
            onUpdatePreferences={handleUpdatePreferences}
            onDirectionChange={handleDirectionChange}
          />
        </Suspense>
      )}

      {importOpen && (
        <Suspense fallback={null}>
          <PdfUploadModal
            open={importOpen}
            prefillUpcoming={importTargetUpcoming}
            onClose={() => {
              setImportOpen(false);
              setImportTargetUpcoming(null);
            }}
            onImported={handleImported}
            onDownloadSamplePdf={handleDownloadSamplePdf}
          />
        </Suspense>
      )}

      {scheduleOpen && (
        <Suspense fallback={null}>
          <ScheduleComicModal
            open={scheduleOpen}
            editingItem={editingUpcoming}
            onClose={() => {
              setScheduleOpen(false);
              setEditingUpcoming(null);
            }}
            onSaveUpcoming={handleSaveUpcoming}
          />
        </Suspense>
      )}

      {profileOpen && (
        <Suspense fallback={null}>
          <ProfileModal
            open={profileOpen}
            profile={profile}
            activities={activities}
            totalComics={allComics.length}
            totalBookmarks={bookmarks.length}
            totalPagesRead={totalPagesRead}
            onClose={() => setProfileOpen(false)}
            onSaveProfile={handleSaveProfile}
            onRequestSignIn={() => setShowLoginScreen(true)}
            onSignOut={handleSignOut}
          />
        </Suspense>
      )}
    </>
  );
}
