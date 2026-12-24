import { ComicIssue, UpcomingComic } from '../types/comic';

export const HERO_BACKDROP_URL = '/images/folio-hero.jpg';

export const NAGAYAN_PDF_URL =
  '/assets/aistudio/Nagraj_or_Dhruva_553c3bfd.pdf';

export const CHACHA_PDF_URL =
  '/assets/aistudio/CHACHA_CHAUDHARY_AND_THE_BIG_HEAD__f260347c.pdf';

export const PINKI_PDF_URL =
  '/assets/aistudio/PINKI_DIGEST__f7529091.pdf';

function buildPageUrls(folder: string, count: number): string[] {
  return Array.from(
    { length: count },
    (_, i) => `/assets/comics/${folder}/p-${String(i + 1).padStart(3, '0')}.jpg`,
  );
}

const NAGAYAN_PAGES = buildPageUrls('nagayan', 84);
const CHACHA_PAGES = buildPageUrls('chacha', 47);
const PINKI_PAGES = buildPageUrls('pinki', 50);
const NAGAYAN_COVER_URL = '/images/comic-cover-nagayan.jpg';
const CHACHA_COVER_URL = '/images/comic-cover-chacha.jpg';
const PINKI_COVER_URL = '/images/comic-cover-pinki.jpg';

export const SAMPLE_COMICS: ComicIssue[] = [
  {
    id: 'nagayan-ran-kand-pdf',
    title: 'NAGAYAN: RAN KAND',
    series: 'Nagayan Saga (Part 6)',
    issueNumber: 2335,
    writer: 'Anupam Sinha, Jolly Sinha',
    artist: 'Anupam Sinha',
    year: 2026,
    genre: 'Mythology',
    rating: 5.0,
    badge: 'HOT',
    synopsis:
      'Complete 84-page Nagraj & Super Commando Dhruva 2-in-1 epic from Raj Comics. Battle across Alanghya as Kaal Chhidra and Krurpasha unleash the ultimate war.',
    pageCount: 84,
    coverUrl: NAGAYAN_COVER_URL,
    accentHex: '#219EBC',
    source: 'pdf',
    readingDirection: 'ltr',
    defaultPanelGrid: '2x3',
    pageImageUrls: NAGAYAN_PAGES,
    chapters: [
      { title: 'Cover', pageNumber: 1 },
      { title: 'Recap (पिछली कथा)', pageNumber: 4 },
      { title: 'Ch 1: Agni Pariksha (अग्नि परीक्षा)', pageNumber: 7 },
      { title: 'Ch 2: Bhumika (भूमिका)', pageNumber: 14 },
      { title: 'Ch 3: Ghat-Pratighat (घात-प्रतिघात)', pageNumber: 22 },
      { title: 'Ch 4: Mummy (मम्मी)', pageNumber: 30 },
      { title: 'Ch 5: Dahan (दहन)', pageNumber: 51 },
      { title: 'Ch 6: Aayam Alanghya (आयाम अलंघ्या)', pageNumber: 62 },
      { title: 'Green Page #279', pageNumber: 76 },
      { title: 'Upcoming Teasers (आगामी कॉमिक्स)', pageNumber: 77 },
    ],
  },
  {
    id: 'chacha-big-head-pdf',
    title: 'CHACHA CHAUDHARY: BIG HEAD',
    series: "Pran's Classic Collection",
    issueNumber: 1,
    writer: 'Pran',
    artist: "Pran's Features",
    year: 2026,
    genre: 'Comedy',
    rating: 5.0,
    badge: 'HOT',
    synopsis:
      'Complete 47-page classic comic book featuring Big Head, Tourist, Biography, Diamond, What A Game, Azaar And Minister, Tit For Tat, and Unwell Chacha Chaudhary.',
    pageCount: 47,
    coverUrl: CHACHA_COVER_URL,
    accentHex: '#FFB703',
    source: 'pdf',
    readingDirection: 'ltr',
    defaultPanelGrid: '2x3',
    pageImageUrls: CHACHA_PAGES,
    chapters: [
      { title: 'Cover', pageNumber: 1 },
      { title: 'Big Head', pageNumber: 3 },
      { title: 'Tourist', pageNumber: 13 },
      { title: 'Biography', pageNumber: 18 },
      { title: 'Diamond', pageNumber: 24 },
      { title: 'What A Game', pageNumber: 29 },
      { title: 'Azaar And Minister', pageNumber: 34 },
      { title: 'Tit For Tat', pageNumber: 40 },
      { title: 'Unwell Chacha Chaudhary', pageNumber: 45 },
    ],
  },
  {
    id: 'pinki-digest-pdf',
    title: 'PINKI DIGEST 1',
    series: "Pran's Classic Collection",
    issueNumber: 1,
    writer: 'Pran',
    artist: "Pran's Features",
    year: 2026,
    genre: 'Comedy',
    rating: 4.9,
    badge: 'NEW',
    synopsis:
      'Complete 50-page Hindi comic digest starring Pinki, Kutkut, and friends — packed with 10 classic laugh-out-loud stories from School Bus to 100th Chor.',
    pageCount: 50,
    coverUrl: PINKI_COVER_URL,
    accentHex: '#E63946',
    source: 'pdf',
    readingDirection: 'ltr',
    defaultPanelGrid: '2x3',
    pageImageUrls: PINKI_PAGES,
    chapters: [
      { title: 'Cover', pageNumber: 1 },
      { title: 'School Bus (स्कूल बस)', pageNumber: 3 },
      { title: 'Nani Ke Fruits (नानी के फ्रूट्स)', pageNumber: 7 },
      { title: 'Ice Cream (आइसक्रीम)', pageNumber: 12 },
      { title: 'Unke Socks (उनके सॉक्स)', pageNumber: 18 },
      { title: 'Kutkut Aur Pussy (कुटकुट और पूसी)', pageNumber: 24 },
      { title: 'Halwa (हलवा)', pageNumber: 29 },
      { title: 'Wonderland (वंडरलैंड)', pageNumber: 34 },
      { title: 'Politics (पॉलिटिक्स)', pageNumber: 40 },
      { title: 'Mithai (मिठाई)', pageNumber: 43 },
      { title: '100th Chor (100वां चोर)', pageNumber: 46 },
    ],
  },
];

export const UPCOMING_COMICS: UpcomingComic[] = [
  {
    id: 'upcoming-samar-kand',
    title: 'NAGAYAN: SAMAR KAND',
    hindiTitle: 'समर काण्ड (सप्तम खण्ड)',
    series: 'Nagayan Saga · Part 7',
    genre: 'Mythology',
    releaseLabel: 'NEXT SET DROP',
    releaseDaysOffset: 12,
    synopsis:
      'The cosmic battle reaches breaking point as Nagraj and Super Commando Dhruva enter Alanghya for the decisive clash between White Forces and Black Powers.',
    statusTag: 'NEXT DROP',
    teaserPageNumber: 82,
    sourceIssueId: 'nagayan-ran-kand-pdf',
    fallbackCoverUrl: NAGAYAN_PAGES[81],
    accentHex: '#FFB703',
    baseHype: 342,
  },
  {
    id: 'upcoming-iti-kand',
    title: 'NAGAYAN: ITI KAND',
    hindiTitle: 'इति काण्ड · 128 पेज महाग्रंथ',
    series: 'Nagayan Grand Finale',
    genre: 'Mythology',
    releaseLabel: 'GRAND FINALE',
    releaseDaysOffset: 28,
    synopsis:
      'The 128-page epic finale closing the Nagayan saga and igniting a brand-new chapter across the Raj Comics universe.',
    statusTag: 'FINALE',
    teaserPageNumber: 79,
    sourceIssueId: 'nagayan-ran-kand-pdf',
    fallbackCoverUrl: NAGAYAN_PAGES[78],
    accentHex: '#E63946',
    baseHype: 298,
  },
  {
    id: 'upcoming-nagraj-under-arrest',
    title: 'NAGRAJ UNDER ARREST',
    hindiTitle: 'नागराज अण्डर अरेस्ट (Part 3)',
    series: 'World Terrorism · Italy',
    genre: 'Thriller',
    releaseLabel: 'IN PRODUCTION',
    releaseDaysOffset: 19,
    synopsis:
      'Chained behind steel bars in Italy, Nagraj faces his deadliest global conspiracy yet in the third installment of the World Terrorism series.',
    statusTag: 'IN PRODUCTION',
    teaserPageNumber: 83,
    sourceIssueId: 'nagayan-ran-kand-pdf',
    fallbackCoverUrl: NAGAYAN_PAGES[82],
    accentHex: '#a0e7ff',
    baseHype: 215,
  },
  {
    id: 'upcoming-doga-haay-haay',
    title: 'DOGA HAAY HAAY',
    hindiTitle: 'डोगा हाय हाय',
    series: 'Doga Hindu Hai · Part 3',
    genre: 'Action',
    releaseLabel: 'COMING SOON',
    releaseDaysOffset: 24,
    synopsis:
      'Framed amidst raging riots across Mumbai by Bloodman, the city turns against its fiercest vigilante — can Doga survive his own reckoning?',
    statusTag: 'COMING SOON',
    teaserPageNumber: 80,
    sourceIssueId: 'nagayan-ran-kand-pdf',
    fallbackCoverUrl: NAGAYAN_PAGES[79],
    accentHex: '#ff7351',
    baseHype: 264,
  },
  {
    id: 'upcoming-prem-hiran',
    title: 'PREM HIRAN',
    hindiTitle: 'प्रेम हिरण',
    series: 'Kobi & Bheriya · Amar Prem',
    genre: 'Horror',
    releaseLabel: 'UPCOMING SET',
    releaseDaysOffset: 16,
    synopsis:
      'A haunting supernatural duel stalks the wild forest as Kobi and Bheriya confront an ancient predator fueled by immortal hunger.',
    statusTag: 'COMING SOON',
    teaserPageNumber: 77,
    sourceIssueId: 'nagayan-ran-kand-pdf',
    fallbackCoverUrl: NAGAYAN_PAGES[76],
    accentHex: '#219EBC',
    baseHype: 147,
  },
  {
    id: 'upcoming-pratham-bhokal',
    title: 'PRATHAM BHOKAL',
    hindiTitle: 'प्रथम भोकाल',
    series: 'Bhokal Origin Saga',
    genre: 'Action',
    releaseLabel: 'ORIGIN SPECIAL',
    releaseDaysOffset: 34,
    synopsis:
      'Sword, sorcery, and unbreakable duty — witness the mythic birth of the warrior behind the legend of Bhokal Shakti.',
    statusTag: 'ORIGIN SPECIAL',
    teaserPageNumber: 78,
    sourceIssueId: 'nagayan-ran-kand-pdf',
    fallbackCoverUrl: NAGAYAN_PAGES[77],
    accentHex: '#FFB703',
    baseHype: 189,
  },
];
