// Tahoma Hoops DEV — persistence adapter for the tested sync engine.
// Inject the existing isolated previewStorage envelope, never production localStorage.
const clone = value => JSON.parse(JSON.stringify(value));
const canonical = value => value === null || typeof value !== "object"
  ? JSON.stringify(value)
  : Array.isArray(value) ? "[" + value.map(canonical).join(",") + "]"
    : "{" + Object.keys(value).sort().map(k => JSON.stringify(k) + ":" + canonical(value[k])).join(",") + "}";
const same = (a, b) => canonical(a) === canonical(b);
const META = "th-cloud-preview";
const BACKUPS = "th-sync-recovery-dev";
const RECOVERY = "th-recovery-v1";
const fields = {
  roster: "th-roster", game: "th-game", history: "th-history", schedule: "th-schedule-cache"
};

export function createDevSyncStore({storage, readRaw, snapshotFromRaw, validSnapshot, isEmpty, maxBackups = 10}) {
  if (![storage?.assertCurrent, storage?.getItem, storage?.apply, readRaw,
        snapshotFromRaw, validSnapshot, isEmpty].every(v => typeof v === "function"))
    throw Error("invalid-storage");
  let fingerprint, version = 0;
  function observe() {
    storage.assertCurrent();
    const raw = readRaw();
    const rawMeta = storage.getItem(META);
    const rawBackups = storage.getItem(BACKUPS);
    const local = snapshotFromRaw(raw);
    const meta = rawMeta === null ? null : JSON.parse(rawMeta);
    const backups = rawBackups === null ? [] : JSON.parse(rawBackups);
    if ((!validSnapshot(local) && !isEmpty(local)) || !Array.isArray(backups) ||
        backups.length > maxBackups || (meta !== null && typeof meta !== "object"))
      throw Error("invalid-storage");
    const sig = canonical({raw, rawMeta, rawBackups});
    if (fingerprint !== undefined && sig !== fingerprint) {
      if (!Number.isSafeInteger(version + 1)) throw Error("invalid-storage");
      version++;
    }
    fingerprint = sig;
    return {raw, state: {version, local, meta, backups}};
  }
  const encodeSnapshot = snapshot => Object.fromEntries(
    Object.entries(fields).map(([name, key]) => [key, JSON.stringify(snapshot[name])])
  );
  function recovery(raw, reason) {
    return JSON.stringify({raw: clone(raw), reason, at: new Date().toISOString()});
  }
  function commit(expectedVersion, next) {
    const {raw, state: prior} = observe();
    if (prior.version !== expectedVersion) return false;
    if (!next || !next.meta || typeof next.meta.owner !== "string" ||
        (prior.meta && prior.meta.owner !== next.meta.owner) ||
        !Array.isArray(next.backups) || next.backups.length > maxBackups ||
        !same(next.backups.slice(0, prior.backups.length), prior.backups))
      throw Error("invalid-storage");
    const added = next.backups.length - prior.backups.length;
    const replaced = !same(next.local, prior.local);
    if (added < 0 || added > 1 || (replaced && added !== 1)) throw Error("invalid-storage");
    if (replaced && !validSnapshot(next.local)) throw Error("invalid-storage");
    if (added === 1) {
      const checkpoint = next.backups.at(-1);
      if (!checkpoint || checkpoint.owner !== next.meta.owner ||
          !same(checkpoint.local, prior.local) || !same(checkpoint.meta, prior.meta))
        throw Error("invalid-storage");
    }
    const changes = {[META]: JSON.stringify(next.meta)};
    if (replaced) Object.assign(changes, encodeSnapshot(next.local));
    if (added) {
      changes[BACKUPS] = JSON.stringify(next.backups);
      changes[RECOVERY] = recovery(raw, "Before restoring fictional cloud season");
    }
    // Single atomic apply preserves scoring, metadata and recovery together.
    storage.apply(changes);
    const after = observe().state;
    if (!same(after.local, next.local) || !same(after.meta, next.meta) ||
        !same(after.backups, next.backups)) throw Error("invalid-storage");
    return true;
  }
  // Caller verifies the immutable Phase 8 seed checksum and gets explicit confirmation.
  // Never replace a nonempty local season or a season linked to an account.
  function stageSeed(expectedVersion, snapshot) {
    const {raw, state} = observe();
    if (state.version !== expectedVersion) return false;
    if (state.meta !== null || state.backups.length || !isEmpty(state.local) ||
        !validSnapshot(snapshot)) throw Error("invalid-storage");
    storage.apply({...encodeSnapshot(snapshot),
      [RECOVERY]: recovery(raw, "Before staging verified fictional cloud season")});
    if (!same(observe().state.local, snapshot)) throw Error("invalid-storage");
    return true;
  }
  return Object.freeze({read: () => clone(observe().state), commit, stageSeed});
}
