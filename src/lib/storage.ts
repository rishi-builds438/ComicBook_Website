import {
  BookmarkItem,
  ComicIssue,
  ReaderActivity,
  ReaderProfile,
  ReadingProgress,
  UpcomingComic,
  UserPreferences,
} from '../types/comic';

const PROGRESS_KEY = 'indian-comic-lib:progress:v1';
const BOOKMARKS_KEY = 'indian-comic-lib:bookmarks:v1';
const PREFS_KEY = 'indian-comic-lib:prefs:v1';
const IMPORTED_META_KEY = 'indian-comic-lib:imported-meta:v1';
const PROFILE_KEY = 'indian-comic-lib:profile:v1';

const DB_NAME = 'indian-comic-lib-pdfs';
const DB_VERSION = 1;
const STORE_NAME = 'pdfs';

// In-memory session fallback so huge 38MB+ PDFs ALWAYS open & read smoothly
// even if IndexedDB is blocked or hits browser storage quota limits.
const memoryPdfStore = new Map<string, Blob | ArrayBuffer>();

export const DEFAULT_PREFS: UserPreferences = {
  theme: 'dark',
  showLettering: true,
  spreadOnDesktop: true,
  defaultMode: 'flip',
  pdfPanelGrid: '2x2',
};

export const DEFAULT_PROFILE: ReaderProfile = {
  displayName: 'Guest Reader',
  handle: '@desicomics',
  favoriteGenre: 'Mythology',
  interests: ['Mythology', 'Comedy'],
  signedIn: false,
};

const REMINDERS_KEY = 'indian-comic-lib:reminders:v1';
const HYPE_VOTES_KEY = 'indian-comic-lib:hype:v1';
const CUSTOM_UPCOMING_KEY = 'indian-comic-lib:upcoming-custom:v1';
const ACTIVITY_KEY = 'indian-comic-lib:activity:v1';
const GUEST_GATE_KEY = 'indian-comic-lib:guest-entered:v1';

const INITIAL_PROGRESS_SEED: Record<string, ReadingProgress> = {
  'nagayan-ran-kand-pdf': {
    issueId: 'nagayan-ran-kand-pdf',
    currentPage: 7,
    totalPages: 84,
    lastReadAt: Date.now() - 1000 * 60 * 3,
    preferredMode: 'flip',
  },
  'chacha-big-head-pdf': {
    issueId: 'chacha-big-head-pdf',
    currentPage: 3,
    totalPages: 47,
    lastReadAt: Date.now() - 1000 * 60 * 24,
    preferredMode: 'flip',
  },
  'pinki-digest-pdf': {
    issueId: 'pinki-digest-pdf',
    currentPage: 3,
    totalPages: 50,
    lastReadAt: Date.now() - 1000 * 60 * 52,
    preferredMode: 'flip',
  },
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadPreferences(): UserPreferences {
  const saved = readJson<Partial<UserPreferences>>(PREFS_KEY, {});
  return { ...DEFAULT_PREFS, ...saved };
}

export function savePreferences(prefs: UserPreferences): void {
  writeJson(PREFS_KEY, prefs);
}

export function loadProfile(): ReaderProfile {
  const saved = readJson<Partial<ReaderProfile>>(PROFILE_KEY, {});
  const interests =
    Array.isArray(saved.interests) && saved.interests.length > 0
      ? saved.interests
      : [saved.favoriteGenre ?? DEFAULT_PROFILE.favoriteGenre];
  return { ...DEFAULT_PROFILE, ...saved, interests };
}

export function saveProfile(profile: ReaderProfile): void {
  writeJson(PROFILE_KEY, profile);
}

export function loadProgressMap(): Record<string, ReadingProgress> {
  const raw = window.localStorage.getItem(PROGRESS_KEY);
  if (!raw) {
    return { ...INITIAL_PROGRESS_SEED };
  }
  return readJson<Record<string, ReadingProgress>>(PROGRESS_KEY, INITIAL_PROGRESS_SEED);
}

export function saveProgress(entry: ReadingProgress): Record<string, ReadingProgress> {
  const current = loadProgressMap();
  const next = { ...current, [entry.issueId]: entry };
  writeJson(PROGRESS_KEY, next);
  return next;
}

export function loadBookmarks(): BookmarkItem[] {
  return readJson<BookmarkItem[]>(BOOKMARKS_KEY, []);
}

export function saveBookmarks(items: BookmarkItem[]): void {
  writeJson(BOOKMARKS_KEY, items);
}

export function loadImportedComicMeta(): ComicIssue[] {
  return readJson<ComicIssue[]>(IMPORTED_META_KEY, []);
}

export function saveImportedComicMeta(items: ComicIssue[]): void {
  if (writeJson(IMPORTED_META_KEY, items)) return;
  // Quota fallback: strip large base64 covers while keeping every issue record safe
  const compact = items.map((item) =>
    item.coverUrl.startsWith('data:')
      ? { ...item, coverUrl: '/src/assets/images/comic_nagraj_1797835082467.jpg' }
      : item,
  );
  writeJson(IMPORTED_META_KEY, compact);
}

/* IndexedDB storage for imported PDF binary blobs (Blob-native + memory fallback) */
function openPdfDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open PDF storage'));
  });
}

export async function storePdfBlob(
  issueId: string,
  payload: Blob | ArrayBuffer,
): Promise<{ persisted: boolean }> {
  // Always cache immediately in session memory so reading NEVER fails on quota/private mode
  memoryPdfStore.set(issueId, payload);

  try {
    const db = await openPdfDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(payload, issueId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to store PDF'));
      tx.onabort = () => reject(tx.error ?? new Error('Storage transaction aborted'));
    });
    return { persisted: true };
  } catch {
    // Gracefully stay usable via in-memory session cache
    return { persisted: false };
  }
}

export async function getPdfBlob(issueId: string): Promise<Blob | ArrayBuffer | null> {
  const cached = memoryPdfStore.get(issueId);
  if (cached) return cached;

  try {
    const db = await openPdfDb();
    return await new Promise<Blob | ArrayBuffer | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(issueId);
      req.onsuccess = () => {
        const result = req.result;
        if (result instanceof Blob) {
          resolve(result);
        } else if (result instanceof ArrayBuffer) {
          resolve(result.slice(0));
        } else {
          resolve(null);
        }
      };
      req.onerror = () => reject(req.error ?? new Error('Failed to read PDF'));
    });
  } catch {
    return null;
  }
}

export async function deletePdfBlob(issueId: string): Promise<void> {
  memoryPdfStore.delete(issueId);
  try {
    const db = await openPdfDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(issueId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to delete PDF'));
    });
  } catch {
    // Ignore cleanup errors
  }
}

export function loadUpcomingReminders(): string[] {
  return readJson<string[]>(REMINDERS_KEY, ['upcoming-samar-kand']);
}

export function saveUpcomingReminders(ids: string[]): void {
  writeJson(REMINDERS_KEY, ids);
}

export function loadHypeVotes(): string[] {
  return readJson<string[]>(HYPE_VOTES_KEY, []);
}

export function saveHypeVotes(ids: string[]): void {
  writeJson(HYPE_VOTES_KEY, ids);
}

export function loadCustomUpcoming(): UpcomingComic[] {
  return readJson<UpcomingComic[]>(CUSTOM_UPCOMING_KEY, []);
}

export function loadLocalActivities(): ReaderActivity[] {
  return readJson<ReaderActivity[]>(ACTIVITY_KEY, []);
}

export function saveLocalActivities(items: ReaderActivity[]): void {
  writeJson(ACTIVITY_KEY, items.slice(0, 30));
}

export function loadGuestEntered(): boolean {
  return readJson<boolean>(GUEST_GATE_KEY, false);
}

export function saveGuestEntered(entered: boolean): void {
  writeJson(GUEST_GATE_KEY, entered);
}

export function saveCustomUpcoming(items: UpcomingComic[]): boolean {
  if (writeJson(CUSTOM_UPCOMING_KEY, items)) return true;
  // Quota safety fallback if multiple high-res posters are uploaded
  const trimmed = items.slice(0, 12);
  return writeJson(CUSTOM_UPCOMING_KEY, trimmed);
}

/**
 * Compresses an uploaded poster image into a crisp, localStorage-friendly JPEG data URL.
 */
export async function compressPosterToDataUrl(
  file: File,
  maxWidth = 600,
  quality = 0.8,
): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read this image file.'));
      el.src = objectUrl;
    });
    const scale = Math.min(1, maxWidth / Math.max(1, img.naturalWidth));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not prepare image canvas.');
    ctx.drawImage(img, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    canvas.width = 0;
    canvas.height = 0;
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function formatRelativeTime(timestamp: number): string {
  const diffMs = Date.now() - timestamp;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 2) return 'JUST NOW';
  if (mins < 60) return `${mins} MIN AGO`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? 'HOUR' : 'HOURS'} AGO`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'YESTERDAY';
  return `${days} DAYS AGO`;
}
