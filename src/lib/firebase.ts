import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  BookmarkItem,
  ComicGenre,
  ReaderActivity,
  ReaderMode,
  ReadingProgress,
} from '../types/comic';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

function getAuthErrorCode(error: unknown): string {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
  ) {
    return error.code;
  }
  return '';
}

function isMobileBrowser(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))
  );
}

export function getGoogleSignInErrorMessage(error: unknown): string {
  switch (getAuthErrorCode(error)) {
    case 'auth/unauthorized-domain': {
      const hostname =
        typeof window === 'undefined' ? 'this domain' : window.location.hostname;
      return `Google sign-in is not authorized for ${hostname}. Add it in Firebase Authentication settings.`;
    }
    case 'auth/operation-not-allowed':
      return 'Google sign-in is disabled for this Firebase project. Enable the Google provider in Firebase Authentication.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in popup. Allow popups or retry; the app will use a redirect when possible.';
    case 'auth/popup-closed-by-user':
      return 'The Google sign-in window was closed before sign-in completed.';
    case 'auth/cancelled-popup-request':
    case 'auth/redirect-operation-pending':
      return 'A Google sign-in request is already in progress. Wait for it to finish, then try again.';
    case 'auth/network-request-failed':
      return 'Could not reach Firebase Authentication. Check your connection and try again.';
    case 'auth/invalid-api-key':
    case 'auth/app-not-authorized':
      return 'Firebase sign-in configuration is invalid for this app. Check the Firebase web app settings.';
    case 'auth/web-storage-unsupported':
    case 'auth/cookie-or-storage-unavailable':
      return 'Your browser is blocking the storage needed to keep you signed in. Enable cookies and site storage, then retry.';
    default:
      return 'Google sign-in failed. Check Firebase Authentication settings and try again.';
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}


const VALID_GENRES: ComicGenre[] = ['Mythology', 'Thriller', 'Comedy', 'Horror', 'Action'];

function sanitizeGenres(list: ComicGenre[]): ComicGenre[] {
  const unique = Array.from(new Set(list.filter((g) => VALID_GENRES.includes(g))));
  return unique.slice(0, 5);
}

function makeSafeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 100);
  return cleaned || `id-${Date.now()}`;
}

export function makeHandleFromName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 20);
  return slug ? `@${slug}` : '@reader';
}

export interface RemoteUserSnapshot {
  displayName: string;
  email: string;
  photoURL: string;
  handle: string;
  favoriteGenre: ComicGenre;
  interests: ComicGenre[];
  reminders: string[];
  hypeVotes: string[];
  progressMap: Record<string, ReadingProgress>;
  bookmarks: BookmarkItem[];
  activities: ReaderActivity[];
}

export async function signInWithGoogleAccount(): Promise<User | null> {
  await setPersistence(auth, browserLocalPersistence);

  if (isMobileBrowser()) {
    await signInWithRedirect(auth, googleProvider);
    return null;
  }

  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return cred.user;
  } catch (error) {
    if (getAuthErrorCode(error) === 'auth/popup-blocked') {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw error;
  }
}

export async function completeGoogleSignInRedirect(): Promise<void> {
  await getRedirectResult(auth);
}

export async function signOutAccount(): Promise<void> {
  await firebaseSignOut(auth);
}

function tsToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

export async function ensureAndLoadUserData(
  user: User,
  seedInterests?: ComicGenre[],
): Promise<RemoteUserSnapshot> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  let data: Record<string, unknown> | null = null;
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      data = snap.data() as Record<string, unknown>;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  if (!data) {
    const displayName = (user.displayName || user.email?.split('@')[0] || 'Comic Fan').slice(0, 80);
    const chosen = sanitizeGenres(seedInterests && seedInterests.length > 0 ? seedInterests : ['Mythology', 'Action']);
    const payload = {
      uid,
      displayName,
      email: (user.email || '').slice(0, 160),
      photoURL: (user.photoURL || '').slice(0, 500),
      handle: makeHandleFromName(displayName).slice(0, 40),
      favoriteGenre: chosen[0] ?? 'Mythology',
      interests: chosen,
      reminders: [] as string[],
      hypeVotes: [] as string[],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(userRef, payload);
      data = { ...payload, createdAt: Date.now(), updatedAt: Date.now() };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }
  }

  // Load subcollections in parallel with strict owner filter & bounded limit
  const progressMap: Record<string, ReadingProgress> = {};
  const bookmarks: BookmarkItem[] = [];
  const activities: ReaderActivity[] = [];

  try {
    const pq = query(
      collection(db, 'users', uid, 'progress'),
      where('ownerId', '==', uid),
      limit(50),
    );
    const pSnap = await getDocs(pq);
    pSnap.forEach((docSnap) => {
      const d = docSnap.data();
      const issueId = String(d.issueId || docSnap.id);
      progressMap[issueId] = {
        issueId,
        currentPage: Number(d.currentPage) || 1,
        totalPages: Number(d.totalPages) || 1,
        preferredMode: (d.preferredMode as ReaderMode) || 'flip',
        lastReadAt: tsToMs(d.lastReadAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}/progress`);
  }

  try {
    const bq = query(
      collection(db, 'users', uid, 'bookmarks'),
      where('ownerId', '==', uid),
      limit(60),
    );
    const bSnap = await getDocs(bq);
    bSnap.forEach((docSnap) => {
      const d = docSnap.data();
      bookmarks.push({
        id: docSnap.id,
        issueId: String(d.issueId || ''),
        issueTitle: String(d.issueTitle || ''),
        coverUrl: String(d.coverUrl || ''),
        pageNumber: Number(d.pageNumber) || 1,
        note: String(d.note || ''),
        createdAt: tsToMs(d.createdAt),
      });
    });
    bookmarks.sort((a, b) => b.createdAt - a.createdAt);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}/bookmarks`);
  }

  try {
    const aq = query(
      collection(db, 'users', uid, 'activity'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(25),
    );
    const aSnap = await getDocs(aq);
    aSnap.forEach((docSnap) => {
      const d = docSnap.data();
      activities.push({
        id: docSnap.id,
        kind: (d.kind as ReaderActivity['kind']) || 'read',
        title: String(d.title || ''),
        detail: String(d.detail || ''),
        genre: String(d.genre || ''),
        issueId: String(d.issueId || ''),
        createdAt: tsToMs(d.createdAt),
      });
    });
  } catch {
    // Fallback without orderBy index if composite index isn't warm yet
    try {
      const fallbackQ = query(
        collection(db, 'users', uid, 'activity'),
        where('ownerId', '==', uid),
        limit(25),
      );
      const aSnap = await getDocs(fallbackQ);
      aSnap.forEach((docSnap) => {
        const d = docSnap.data();
        activities.push({
          id: docSnap.id,
          kind: (d.kind as ReaderActivity['kind']) || 'read',
          title: String(d.title || ''),
          detail: String(d.detail || ''),
          genre: String(d.genre || ''),
          issueId: String(d.issueId || ''),
          createdAt: tsToMs(d.createdAt),
        });
      });
      activities.sort((a, b) => b.createdAt - a.createdAt);
    } catch (innerErr) {
      handleFirestoreError(innerErr, OperationType.LIST, `users/${uid}/activity`);
    }
  }

  const rawInterests = Array.isArray(data?.interests)
    ? (data.interests as ComicGenre[])
    : [];
  const safeInterests = sanitizeGenres(rawInterests);

  return {
    displayName: String(data?.displayName || user.displayName || 'Comic Fan'),
    email: String(data?.email || user.email || ''),
    photoURL: String(data?.photoURL || user.photoURL || ''),
    handle: String(data?.handle || makeHandleFromName(String(data?.displayName || 'reader'))),
    favoriteGenre: VALID_GENRES.includes(data?.favoriteGenre as ComicGenre)
      ? (data?.favoriteGenre as ComicGenre)
      : safeInterests[0] ?? 'Mythology',
    interests: safeInterests.length > 0 ? safeInterests : ['Mythology'],
    reminders: Array.isArray(data?.reminders)
      ? (data.reminders as string[]).slice(0, 50)
      : [],
    hypeVotes: Array.isArray(data?.hypeVotes)
      ? (data.hypeVotes as string[]).slice(0, 50)
      : [],
    progressMap,
    bookmarks,
    activities,
  };
}

export async function syncUserProfileAndInterests(
  uid: string,
  profile: {
    displayName: string;
    photoURL?: string;
    handle: string;
    favoriteGenre: ComicGenre;
    interests: ComicGenre[];
  },
): Promise<void> {
  const path = `users/${uid}`;
  const cleanInterests = sanitizeGenres(profile.interests);
  const fav = cleanInterests.includes(profile.favoriteGenre)
    ? profile.favoriteGenre
    : cleanInterests[0] ?? 'Mythology';
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: (profile.displayName.trim() || 'Comic Fan').slice(0, 80),
      photoURL: (profile.photoURL || '').slice(0, 500),
      handle: (profile.handle.trim() || '@reader').slice(0, 40),
      favoriteGenre: fav,
      interests: cleanInterests.length > 0 ? cleanInterests : [fav],
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function syncUserReminders(uid: string, reminders: string[]): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      reminders: reminders.slice(0, 50).map((r) => String(r).slice(0, 100)),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function syncUserHypeVotes(uid: string, hypeVotes: string[]): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      hypeVotes: hypeVotes.slice(0, 50).map((r) => String(r).slice(0, 100)),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function syncReadingProgress(
  uid: string,
  entry: ReadingProgress,
): Promise<void> {
  const safeIssueId = makeSafeId(entry.issueId);
  const path = `users/${uid}/progress/${safeIssueId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'progress', safeIssueId), {
      ownerId: uid,
      issueId: safeIssueId,
      currentPage: Math.max(1, Math.min(5000, Math.round(entry.currentPage))),
      totalPages: Math.max(1, Math.min(5000, Math.round(entry.totalPages))),
      preferredMode: entry.preferredMode,
      lastReadAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncSaveBookmark(uid: string, bm: BookmarkItem): Promise<void> {
  const safeId = makeSafeId(bm.id);
  const safeIssueId = makeSafeId(bm.issueId);
  const path = `users/${uid}/bookmarks/${safeId}`;
  // Never store huge base64 cover strings in Firestore (1MB limit)
  const safeCover = bm.coverUrl.startsWith('data:') ? '' : bm.coverUrl.slice(0, 600);
  try {
    const ref = doc(db, 'users', uid, 'bookmarks', safeId);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        note: bm.note.slice(0, 300),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        issueId: safeIssueId,
        issueTitle: bm.issueTitle.slice(0, 120),
        coverUrl: safeCover,
        pageNumber: Math.max(1, Math.min(5000, Math.round(bm.pageNumber))),
        note: bm.note.slice(0, 300),
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncDeleteBookmark(uid: string, bookmarkId: string): Promise<void> {
  const safeId = makeSafeId(bookmarkId);
  const path = `users/${uid}/bookmarks/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'bookmarks', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function logUserActivity(
  uid: string,
  event: Omit<ReaderActivity, 'id' | 'createdAt'>,
): Promise<ReaderActivity> {
  const id = `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const path = `users/${uid}/activity/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'activity', id), {
      ownerId: uid,
      kind: event.kind,
      title: event.title.slice(0, 140),
      detail: event.detail.slice(0, 200),
      genre: event.genre.slice(0, 40),
      issueId: event.issueId.slice(0, 100),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
  return {
    ...event,
    id,
    createdAt: Date.now(),
  };
}
