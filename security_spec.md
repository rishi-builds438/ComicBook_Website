# Firestore Security Specification — Indian Comic Library

## 1. Data Invariants
1. **Strict Ownership / PII Isolation**: Every document under `/users/{userId}` (including `email`, `progress`, `bookmarks`, and `activity`) is readable and writable **only** by the verified authenticated owner (`request.auth.uid == userId && request.auth.token.email_verified == true`).
2. **No Shadow Fields**: Every `create` requires exact `hasAll` and `hasOnly` key sets. Every `update` validates through the entity helper and restricts modified keys via `affectedKeys().hasOnly(...)`.
3. **Immutable Identity & Timestamps**: `uid`, `ownerId`, and `createdAt` can never change after creation. All server timestamps (`createdAt`, `updatedAt`, `lastReadAt`) must equal `request.time`.
4. **Bounded Sizes & Arrays**: All strings have explicit `.size()` limits; `interests` is bounded to `<= 5` allowlisted genres; `reminders` and `hypeVotes` are bounded to `<= 50` entries.
5. **Path Hardening**: All document IDs (`userId`, `issueId`, `bookmarkId`, `activityId`) must match `^[a-zA-Z0-9_\\-]+$` and stay `<= 128` characters.

## 2. Adversarial "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. **Cross-user read**: User B attempts `get /users/userA` (contains email PII).
2. **Unverified email write**: User A with `email_verified: false` attempts `create /users/userA`.
3. **Shadow field on create**: User A sends `{ ...validUser, isAdmin: true }`.
4. **UID spoofing**: User A attempts `create /users/userA` with `{ uid: "userB" }`.
5. **Unbounded interests array**: User A sends `interests: ["Action","Comedy","Horror","Thriller","Mythology","Extra"]`.
6. **Invalid genre enum**: User A sends `favoriteGenre: "Unknown"`.
7. **Client-forged timestamp**: User A sends `createdAt: new Date('2020-01-01')` instead of `request.time`.
8. **Immutable field mutation**: User A updates `users/userA` modifying `createdAt` or `uid`.
9. **Cross-user progress write**: User B writes `/users/userA/progress/nagayan-ran-kand-pdf`.
10. **Value poisoning on progress**: User A writes `currentPage: 999999` or `preferredMode: "invalid"`.
11. **ID poisoning**: User A writes `/users/userA/bookmarks/` with a 1500-char doc ID.
12. **Activity mutation**: User A attempts `update` on an append-only `/users/userA/activity/{activityId}` event.
