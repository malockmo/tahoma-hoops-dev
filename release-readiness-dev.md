# Tahoma Hoops — production release readiness and rollback
Reviewed 2027-01-02 (Pacific). **HOLD: not a production deployment authorization.**

## Verified baseline and evidence

- Live GitHub Pages source: `malockmo/tahoma-hoops`, main `e8a9316c53f12db7aa497c33d3bac979d3edfe72`, v1.1. No production change made.
- Installed PWA manifest id and scope are `./`. Production service worker shell cache is `tahoma-hoops-shell-1.1`. Keep the same site origin, PWA id and scope for an approved in-place release.
- DEV scoring integration 12C.14 (`2f6580d`): clear local/sync/pending/confirmed state; deployment confirmed.
- DEV migration regression (`d186630`): 22 legacy checks and 13 integrated migration/recovery groups passed with simulated storage and transport.
- Prior authenticated DEV actual-app scoring, cloud revision and restart/account-lock tests passed. The recovery screen wasn't fully inspected after restart; disposable account access was revoked. Do not recreate/enroll without a separate need and appropriate authorization.
- Adult-only isolated PROD fictional pilot: demo writes and independent browser read verified by administrator screenshots. This does not prove the full real-data scoring app or a physical second device. Temporary pilot expires 2027-01-03 23:59 Pacific; confirm the closed gate after expiry before any further pilot work.
- `release-baseline-dev.test.mjs`: 9 checks using exact reviewed production source and fictional records, tested locally. Production source fingerprints are pinned in the test. It checks actual v1.1 update refusal during active game, cancellation, mismatch protection, recoverable checkpoint, strict migration compatibility and offline shell behavior. Not a real iOS/Safari service-worker upgrade.

## Why rollout remains on hold

The integrated DEV app only accepts an exact fictional roster and schedule, uses an isolated development storage envelope, and its sync transport calls DEV routes. The isolated PROD pilot accepts a few approved synthetic snapshots. Neither is a real-season production backend. The migration test demonstrates preservation on fixtures; it does not authorize uploading actual records. **Do not copy DEV HTML/keys/routes into production, broaden the pilot validator, replace a user's real stats with a seed, or enable real season uploads by changing an environment label.**

Before cloud rollout:
- Separate production-ready schema, authenticated owner/team authorization, read/write isolation, payload limits, idempotent operation records, access revocation, explicit migration and retention policy. Verify least privilege; review minors' data, parental permissions, public exposure, backups/deletion and cost/quotas. Keep disabled until owner approves.
- Define the exact minimum production data scope. Do not upload device preferences, schedule subscription URLs/tokens, recovery exports, or free-form fields unless separately reviewed. No public youth-data endpoints or logging of personal data/tokens.
- A local-only production candidate must use the legacy keys compatibly or a new production-specific atomic envelope with a safe migration/rollback bridge. DEV and PROD GitHub Pages paths share the host origin; localStorage is origin-scoped, not path-scoped. Never read production keys from DEV or reuse DEV test storage for real data.
- Provide explicit preview/confirmation, verify source hash and counts, reject unsupported fields rather than silently drop, and leave exact legacy bytes intact. Require no active game. Compare source again before staging; stale concurrent edits stop migration. No first-open upload.
- Test installed iOS PWA and ordinary Safari with a fictional season, including offline reload, real authenticated score/restore screen, lost acknowledgement, stale tab, signed-out access refusal, and rollback with new post-upgrade stats. Confirm the actual restored game/event counts and score, not just a status label.

## Proposed staged release (each production gate requires owner approval)

1. **Prepare only (DEV).** Build a disabled-by-default production candidate and directional migration/rollback bridge. Validate synthetic test suite (including `cloud-feedback-dev.test.mjs`, `migration-scoring-dev.test.mjs`, `release-baseline-dev.test.mjs`). Review exact source diff, release version, package manifest, PWA update path and cache strategy. Keep no real backup in DEV or GitHub.
2. **Approve local-only upgrade separately.** Prefer a local-only update before any real cloud activation. Current v1.1 source remains rollback baseline. Time deployment outside a game; administrator saves a fresh backup from the live PWA immediately before rollout and confirms no active game. Confirm production API still denies real-data access. No cloud sign-in required for scoring. Verify installed version and counts against the pre-upgrade backup without sending records to chat or a public site.
3. **Approve isolated adult production cloud activation separately.** Only after real backend and migration design passes security/retention/cost/privacy review and recovery rehearsal. No bulk enrollment or automatic upload. Explicit owner consent for real data scope and first migration. Confirm account verification and permissions. Inspect aggregate counts; verify backup, comparison and rollback.
4. **Expand only after success and further approval.** Cross-device use, parent sharing, official results and permissions reviewed in separate stages.

## Rollback triggers and procedure

Stop if any score, roster count or history count differs; unsupported fields; a pending upload can't be verified; wrong account; cache/shell mismatch; active game; permissions failure; costs/quotas or unexpected traffic. Preserve both versions, avoid automatic 'last writer wins'.

- If cloud enabled: disable writes at the server first via the reviewed disabled route/configuration, retain data and audit records; do not delete the database or revoke all users indiscriminately. Distinguish network/identity failures from data conflicts.
- If client upgrade failed before changes: revert reviewed app files to pinned baseline behavior, preserve manifest identity/scope, publish a **fresh monotonically increasing rollback version/cache ID** (not merely lowering version.json to 1.1). Rehearse service worker install/activation and cache replacement; do not clear browser data. Preserve unrelated schedule changes. Confirm old shell actually reopens.
- If stats were captured after upgrade: export and verify the upgraded copy first. Reverse migration/reconciliation must preserve post-upgrade games/events and avoid duplicates; never assume the old local keys contain new data. Restore only after comparing both versions, backing up both and obtaining the owner's explicit confirmation. In the event of incompatible new schema, keep both copies and stop for a reviewed non-destructive conversion.
- Verify roster/game/play totals, no active-game duplication, local scoring/offline behavior, signed-out access denial, and that no real requests reach DEV. Do not treat app version alone as proof of data recovery.

## Required approval and outstanding work

No new backup or repeated pilot test necessary during DEV preparation. Before any release, owner should see exact changes, risk/rollback, any new permissions/cloud data fields and expected costs. No production deployment, data transfer, real account creation, or quota/billing change authorized by this document. The next engineering milestone is a separately screened local-only release candidate with a compatibility bridge and rollback rehearsal; actual authenticated updated UI/recovery testing is outstanding.
