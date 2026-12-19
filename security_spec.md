# Security Specification & TDD Plan

## 1. Data Invariants
1. **Strict Owner Isolation**: Every document under `/users/{userId}` (including `phoneNumber`, `dailyAffirmation`, `dailyAffirmationDateKey`, `affirmationWidgetAllowed`, `lockScreenAffirmationAllowed`) and its subcollections (`trackedApps`, `dailySnapshots`, `appUsages`, `wellnessProfile`, `plannerTasks`, `longTermGoals`, `calorieLogs`, `waterLogs`, `measurementLogs`, `sageMessages`, `sageReports`) may only be read, created, updated, or deleted by the verified authenticated user whose `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. **Master Gate Integrity**: All user subcollections including `trackedApps`, `dailySnapshots`, `appUsages`, `calorieLogs`, `waterLogs`, and `measurementLogs` cannot exist orphaned without a valid parent `/users/{userId}` (and `/dailySnapshots/{dateKey}` for `appUsages`) verified via `exists()` / `existsAfter()`.
3. **Immutable Ownership & Keys**: `uid`, `ownerId`, `appId`, and `dateKey` cannot be altered on update and must always match path variables and `request.auth.uid`.
4. **Strict Payload & Boundary Validation**: Every write uses `keys().hasAll(...) && keys().hasOnly(...)` on create and `affectedKeys().hasOnly(...)` on update, with explicit type, range, array length (`size() == 24`), and string length checks.
5. **Server Timestamp Enforcement**: `updatedAt` (and `createdAt` on friendships/shared goals) must always equal `request.time`.
6. **Zero List Scraping**: `/users`, `/friendProfiles`, `/friendCodes`, and `/friendEmailIndex` cannot be listed. Subcollection `allow list` rules explicitly enforce `resource.data.ownerId == request.auth.uid`, and `/friendships` + `/sharedGoals` enforce `request.auth.uid in resource.data.participants`.
7. **Friend Opt-In Telemetry Boundary**: Live calorie, step, and screen metrics in `/friendProfiles/{userId}/sharedMetrics/{metricId}` are readable only by the owner or an accepted bilateral friend verified via `/friendships/{pairId}`, and are redacted/zeroed client-side unless explicitly opted in.
8. **Bilateral Friendship & Shared Goal Integrity**: Only the `recipientUid` may transition a `pending` friendship to `accepted`. Shared goals require an active `accepted` friendship and enforce per-participant progress column ownership.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read/Write**: Unauthenticated user attempts `get` on `/users/u1/dailySnapshots/2026-12-02` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: User with `email_verified: false` attempts `create` on `/users/u1` -> `PERMISSION_DENIED`.
3. **Cross-Tenant Read**: User `u2` attempts `get` or `list` on `/users/u1/trackedApps` -> `PERMISSION_DENIED`.
4. **Identity Spoofing on Create**: User `u1` attempts `create` on `/users/u1/dailySnapshots/2026-12-02` with `ownerId: "u2"` -> `PERMISSION_DENIED`.
5. **Shadow Field Injection**: User `u1` sends valid `UserSettings` plus extra field `isAdmin: true` -> `PERMISSION_DENIED`.
6. **Path Variable Poisoning**: User `u1` uses invalid ID `appId: "../../etc/passwd"` or 200-char string -> `PERMISSION_DENIED`.
7. **Invalid DateKey Format**: User `u1` writes `dailySnapshots/today-123` instead of `YYYY-MM-DD` -> `PERMISSION_DENIED`.
8. **Timestamp Forgery**: User `u1` supplies a client-backdated `updatedAt` instead of `request.time` -> `PERMISSION_DENIED`.
9. **Immutable Owner Mutation**: User `u1` attempts `update` changing `ownerId` on `trackedApps/spotify` -> `PERMISSION_DENIED`.
10. **Array Exhaustion / Bounds Overflow**: User `u1` sends `hourlySteps` with 500 elements instead of 24 -> `PERMISSION_DENIED`.
11. **Numeric Range Overflow**: User `u1` sends `screenMinutes: 99999` (> 1440 min/day) or negative `totalSteps: -50` -> `PERMISSION_DENIED`.
12. **Blanket User List Scraping**: Authenticated user `u1` attempts `list` on `/users` -> `PERMISSION_DENIED`.
