export type ReaderMode = 'flip' | 'panel' | 'scroll';
export type ReadingDirection = 'ltr' | 'rtl';
export type PanelGridPreset = '2x2' | '2x3' | '3x2' | '1x1';
export type ComicSourceType = 'illustrated' | 'pdf';
export type ComicGenre = 'Mythology' | 'Thriller' | 'Comedy' | 'Horror' | 'Action';

export interface ComicBalloon {
  id: string;
  x: number;
  y: number;
  maxWidth?: number;
  kind: 'dialogue' | 'narration' | 'sfx';
  speaker?: string;
  text: string;
  tailSide?: 'left' | 'right' | 'bottom' | 'none';
}

export interface ComicPanel {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  speaker?: string;
  caption?: string;
  sfx?: string;
}

export interface ComicPage {
  pageNumber: number;
  imageUrl?: string;
  title?: string;
  panels?: ComicPanel[];
  balloons?: ComicBalloon[];
}

export interface ComicChapter {
  title: string;
  pageNumber: number;
}

export interface ComicIssue {
  id: string;
  title: string;
  series: string;
  issueNumber: number;
  writer: string;
  artist: string;
  year: number;
  genre: ComicGenre;
  rating: number;
  badge?: 'HOT' | 'NEW' | 'PDF' | 'SPEC';
  synopsis: string;
  pageCount: number;
  coverUrl: string;
  accentHex: string;
  source: ComicSourceType;
  readingDirection: ReadingDirection;
  defaultPanelGrid?: PanelGridPreset;
  pages?: ComicPage[];
  importedAt?: number;
  fileSizeBytes?: number;
  /** Optional bundled public PDF URL (e.g. attached comic PDF) */
  bundledPdfUrl?: string;
  /** Optional pre-extracted high-res per-page image URLs (instant load, bypasses proxy body size limits) */
  pageImageUrls?: string[];
  /** Optional story/chapter bookmarks inside a multi-story comic PDF */
  chapters?: ComicChapter[];
}

export interface ReadingProgress {
  issueId: string;
  currentPage: number;
  totalPages: number;
  lastReadAt: number;
  preferredMode: ReaderMode;
}

export interface BookmarkItem {
  id: string;
  issueId: string;
  issueTitle: string;
  coverUrl: string;
  pageNumber: number;
  note: string;
  createdAt: number;
}

export type ActivityKind = 'read' | 'bookmark' | 'interest' | 'reminder' | 'upload';

export interface ReaderActivity {
  id: string;
  kind: ActivityKind;
  title: string;
  detail: string;
  genre: string;
  issueId: string;
  createdAt: number;
}

export interface ReaderProfile {
  uid?: string;
  displayName: string;
  email?: string;
  photoURL?: string;
  handle: string;
  favoriteGenre: ComicGenre;
  interests: ComicGenre[];
  signedIn: boolean;
}

export interface UserPreferences {
  theme: 'light' | 'dark';
  showLettering: boolean;
  spreadOnDesktop: boolean;
  defaultMode: ReaderMode;
  pdfPanelGrid: PanelGridPreset;
}

export interface UpcomingComic {
  id: string;
  title: string;
  hindiTitle: string;
  series: string;
  genre: ComicGenre;
  releaseLabel: string;
  releaseDaysOffset: number;
  /** Exact scheduled release timestamp (epoch ms) for live countdown */
  releaseAt?: number;
  synopsis: string;
  statusTag:
    | 'NEXT DROP'
    | 'FINALE'
    | 'COMING SOON'
    | 'IN PRODUCTION'
    | 'ORIGIN SPECIAL'
    | 'SCHEDULED'
    | 'LIVE NOW';
  teaserPdfUrl?: string;
  teaserPageNumber?: number;
  sourceIssueId?: string;
  fallbackCoverUrl: string;
  accentHex: string;
  baseHype: number;
  /** True for user-uploaded upcoming comic posters */
  isCustom?: boolean;
  /** Optional ID of an imported ComicIssue PDF linked to this scheduled release */
  linkedIssueId?: string;
}

