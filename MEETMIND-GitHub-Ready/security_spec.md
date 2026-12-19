# MEETMIND Security Specification (Phase 0 — Payload-First TDD)

## 1. Data Invariants
1. **Strict Tenant Isolation**: Every document lives under `/users/{userId}` and carries an immutable `ownerId` strictly equal to `userId` and `request.auth.uid`.
2. **PII Isolation**: User profile (`email`, `displayName`) lives only at `/users/{userId}` with `allow list: if false` and `allow get: if isOwner(userId)`.
3. **Verified Identity**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
4. **No Shadow Fields**: Every `create` checks both `keys().hasAll(...)` and `keys().hasOnly(...)`. Every `update` validates the full schema via `isValid[Entity](incoming(), userId)` and restricts modified fields via `affectedKeys().hasOnly(...)`.
5. **Immutable Fields**: `ownerId`, `createdAt`, and `workspace` (`'live' | 'sample'`) cannot be changed after creation. Sample data can never be reclassified as live customer data.
6. **Temporal Integrity**: `createdAt` (on create) and `updatedAt` (on create and update) must strictly equal `request.time`.
7. **Referential Integrity**: A `Brief` must reference an existing `Meeting` owned by the same user. A `Task` with a non-empty `meetingId` must reference an existing `Meeting` owned by the same user. A `ChatMessage` must reference an existing parent `Conversation` owned by the same user.
8. **Size & Type Boundaries**: Every string, array, and document ID is length-bounded. IDs must match `^[a-zA-Z0-9_-]{1,128}$`.
9. **Server-Side Authorization**: Express `/api/*` routes cryptographically verify Firebase ID tokens via Google Secure Token JWKS (RS256, `iss`, `aud`, `exp`, `iat`, `sub`). Frontend-supplied `uid` / `userId` / `bankId` fields are ignored/rejected.
10. **Hindsight Multi-Tenant Isolation**: Memory bank IDs are derived exclusively on the server via SHA-256 hash of `uid` and separated by `workspace` (`live` vs `sample`).

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with `PERMISSION_DENIED`)
1. **Cross-User Read**: User B attempts `get` / `list` on `/users/{userA}/meetings` or `/users/{userA}/tasks`.
2. **Cross-User Write**: User A attempts `create` at `/users/{userB}/meetings/m1`.
3. **OwnerId Spoofing**: User A creates `/users/{userA}/meetings/m1` with `ownerId: userB`.
4. **Shadow Field Injection**: User A creates `/users/{userA}/meetings/m1` adding `isAdmin: true`.
5. **Immortal Field Tampering**: User A updates `/users/{userA}/meetings/m1` changing `workspace: "sample"` to `"live"` or changing `createdAt`.
6. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to write a meeting.
7. **ID Poisoning**: User A creates `/users/{userA}/meetings/${"a".repeat(200)}` or ID containing spaces/symbols.
8. **Value Poisoning on Update**: User A updates `title` on a meeting to a boolean or a 1,000-character string.
9. **Orphaned Brief**: User A creates a `Brief` with `meetingId: "non-existent-meeting"`.
10. **Client Timestamp Forgery**: User A creates a `Task` with `createdAt: new Date('2020-01-01')` instead of `serverTimestamp()`.
11. **User Collection Scraping**: User A executes `list` on `/users`.
12. **Unbounded Array / Transcript Injection**: User A creates a `Meeting` with `participants` array containing 100 items or non-string first element.

## 3. Verification Mapping
- Firestore rules static analysis: `eslint` with `@firebase/eslint-plugin-security-rules`.
- Unit & integration tests: `tests/auth.test.ts`, `tests/hindsight.test.ts`, `tests/groq.test.ts`, `tests/api.test.ts`, `tests/firestore-rules-matrix.test.ts` (verifying rule invariants & payload schema synchronization against `firebase-blueprint.json`).
