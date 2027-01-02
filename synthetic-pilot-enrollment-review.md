# Production enrollment review — synthetic rehearsal only
Previous deployed production Worker b205b598 remains hard-disabled. This directory is **not** a deployment or enablement instruction. All tests run offline with fictional fixture data.
 
## Review decisions
- Proceed first with a dedicated HTTPS origin separate from the existing shared DEV/PROD GitHub Pages origin. Do not grant that origin until its hosting, Firebase authorized domain, and code have been verified. No app changes, credentials, identity enrollment or real data moves today.
- Require a verified, exact Firebase email configured only in the runtime, matching token and lookup response; account UID must be explicitly enrolled in D1. Deny tenants, invalid token chronology and redirecting identity requests. No real email is committed here.
- First rehearsal accepts exactly three bundled fictional snapshots on reads and writes; changing any name, note, opponent, score or schedule ID is rejected. Client has no access to existing PWA or local/device storage. Explicit read and write only; no automatic synchronization. In-memory Firebase auth must be used on the eventual rehearsal page.
- Still require action-time scoped production approval for the isolated host, one adult enrollment and temporary synthetic-data writes. Confirm retention: proposal, keep synthetic revisions only until rehearsal completes, then revoke access and confirm cleanup; no real-data authorization. Do not represent this as a final retention/deletion solution.
- Original full snapshot module remains separately disabled and must undergo privacy, retention, capacity and backup/import review before any use on real stats. Do not expose existing local stats or player names/photos in this rehearsal. No billing or permissions changes approved by this review.
 
## Offline verification
Node 24: node prod-private-pilot.test.mjs (32 checks); node synthetic-pilot-client.test.mjs (explicit read/write, second session, lost response replay, conflict, fixture-only, stop while request pending).
Actual Firebase, D1 sessions and an isolated live host are still unverified. Before activating, confirm account email from authorized sign-in and provider independently, origin, hard fail-closed settings and rollback, and free-tier constraints.
