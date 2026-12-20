# Racehub Security Specification (Firestore)

## 1. Data Invariants
- Public league collections (`/seasons`, `/teams`, `/drivers`, `/races`, `/finances`, `/loans`, `/penalties`, `/licenses`, `/settings`, `/settingsHistory`) contain zero personal emails, phone numbers, or addresses.
- Only verified Admin (`t.uebermuth@gmail.com` with `email_verified == true` or document in `/admins/{uid}`) may create, update, or delete seasons, teams, races, finances, loans, penalties, licenses, and league settings.
- Drivers with a verified Google account linked to a driver profile (`resource.data.ownerUid == request.auth.uid`) may update only their own personal customization fields (`name`, `number`, `countryCode`, `countryName`, `helmetUrl`, `dna`, `strength`, `updatedAt`) and may never modify `marketValue`, `balance`, `baseOvr`, `division`, `teamId`, or `ownerUid`.
- `/settingsHistory/{versionId}` entries are immutable once created (no update or delete allowed).
- `/users/{userId}/private/info` is strictly isolated to `request.auth.uid == userId` or `isAdmin()`.

## 2. Adversarial Payloads Blocked
1. Shadow field injection (`isAdmin: true`) on `/drivers` create/update -> blocked by `hasOnly`.
2. Unverified admin email spoofing (`email_verified: false`) -> blocked by `request.auth.token.email_verified == true`.
3. Cross-driver profile edit (`ownerUid != request.auth.uid`) -> blocked by ownership check.
4. Driver attempting to raise own `balance` or `marketValue` -> blocked by `affectedKeys().hasOnly(...)`.
5. Oversized ID path poisoning (>64 chars or illegal characters) -> blocked by `isValidId()`.
6. Oversized string payload (>500 chars on helmetUrl, >200 on reason) -> blocked by `.size()` checks.
7. Non-admin creating/modifying a season or division count -> blocked by `isAdmin()`.
8. Non-admin toggling `realisticPerformance` in `/settings/league` -> blocked by `isAdmin()`.
9. Mutating historical snapshot in `/settingsHistory/{id}` -> blocked by `allow update, delete: if false`.
10. Reading another user's `/users/{otherUid}/private/info` -> blocked by `isOwner(userId) || isAdmin()`.
11. Invalid `performanceFactor` outside `[0.5, 1.5]` -> blocked by numeric range check.
12. Deleting a race as non-admin -> blocked by `isAdmin()`.
