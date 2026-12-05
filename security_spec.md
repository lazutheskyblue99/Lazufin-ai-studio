# Security Specification — KasKeluarga Firestore Rules

## 1. Data Invariants

1. **Identity & Email Verification**: Every read and write requires an authenticated user with `request.auth.token.email_verified == true`.
2. **Path & Document ID Integrity**: Every document ID (`userId`, `familyId`, `txId`, `routineId`, `budgetId`) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
3. **Strict Ownership & Family Membership (Master Gate)**:
   - `/users/{userId}` is readable and writable strictly by the matching `request.auth.uid == userId`.
   - `/families/{familyId}` is readable only by `ownerId`, members in `memberUids`, or users whose verified email is in `invitedEmails`. Updates and deletes on `/families/{familyId}` are restricted to `ownerId`.
   - All subcollections (`/transactions`, `/routines`, `/budgets`, `/history`) verify that the parent `/families/{familyId}` document exists and the user is a member (`isFamilyMember(familyId)`).
   - `/history` is strictly append-only (`allow update, delete: if false`) so audit records cannot be altered or erased.
4. **Immutable Provenance & Server Timestamps**:
   - `ownerId`, `familyId`, `createdBy`, and `createdAt` cannot be modified after creation.
   - `createdAt` must equal `request.time` on `create`, and `updatedAt` must equal `request.time` on both `create` and `update`.
5. **Strict Key & Type Enforcement**:
   - All writes validate exact key sets (`hasAll` + `hasOnly` on `create`, `affectedKeys().hasOnly(...)` on `update`), field types, numeric bounds, and string `.size()` limits.
6. **Bounded Arrays**:
   - `memberUids` (1–10), `invitedEmails` (0–10), `wallets` (1–12), `categories` (1–20) are strictly bounded and type-checked.

## 2. "Dirty Dozen" Adversarial Payloads

1. **Shadow Field Injection on Create**: Sending `{ ..., isAdmin: true }` to `/families/{familyId}/transactions/{txId}` -> Rejected by `data.keys().hasOnly(...)`.
2. **Shadow Field Injection on Update**: Updating `amount` plus `{ source: "hacked" }` -> Rejected by `affectedKeys().hasOnly(...)` and `source` immutability.
3. **Unverified Email Spoof**: Request where `request.auth.token.email` matches `invitedEmails[0]` but `email_verified == false` -> Rejected by `isVerified()`.
4. **Identity Spoofing on Transaction Create**: Setting `createdBy` to another user's UID -> Rejected by `data.createdBy == request.auth.uid`.
5. **Client Timestamp Forgery**: Setting `createdAt` or `updatedAt` to a past/future timestamp instead of `serverTimestamp()` -> Rejected by `== request.time`.
6. **Negative or Zero Transaction Amount**: Creating a transaction with `amount: -50000` or `amount: 0` -> Rejected by `data.amount > 0`.
7. **ID Poisoning / Oversized Document ID**: Writing to `/families/{1500-char-id}` -> Rejected by `isValidId()`.
8. **Cross-Family Reference Hijack**: Writing to `/families/famA/transactions/tx1` with `data.familyId = "famB"` -> Rejected by `data.familyId == familyId`.
9. **Unauthorized Subcollection Read/List**: Signed-in non-member listing `/families/famA/transactions` -> Rejected by `isFamilyMember(familyId)`.
10. **Blanket User Profile Enumeration**: Non-owner reading `/users/{otherUid}` -> Rejected by `request.auth.uid == userId`.
11. **Unbounded Array Exhaustion**: Creating a family with 15 `memberUids` or 30 `categories` -> Rejected by `.size() <= 10` / `.size() <= 20`.
12. **Orphaned Subcollection Write**: Writing a transaction under a non-existent `familyId` -> Rejected by `exists(/databases/$(database)/documents/families/$(familyId))`.
