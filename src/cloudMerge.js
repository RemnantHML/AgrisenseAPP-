// Pure helpers for merging records downloaded from Firebase into the records on this phone.
// No network, no storage, no React: they only take values in and give new values out, and they
// never change what they are given. (Stage 2 will call them after reading logs/<uid>.)
//
// Firebase Realtime Database never stores an empty array, so a record saved with
// compatible: [] comes back WITHOUT a "compatible" field. The same happens to amendments: [].
// compatible is always written by saveRecord, so a missing one safely means []. amendments can also
// be missing on older records that never had a snapshot, so it is restored to [] ONLY when the
// record carries the explicit marker amendmentsSaved: true (written by saveRecord since this stage).

const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isSafeKey = key => typeof key === 'string' && /^[^\/.#$\[\]]+$/.test(key);
const isText = value => typeof value === 'string' && value.length > 0;

// Checks ONE cloud entry and returns the record to keep on the phone, or null when it cannot be used.
// Every stored field is kept exactly as received (including optional amendments, plotArea, syncedAt).
// Only two things are added: synced: true, and the empty arrays Firebase dropped (see above).
export function normalizeCloudRecord(key, raw) {
  if (!isSafeKey(key) || !isPlainObject(raw)) return null;
  if (raw.id !== key) return null;
  if (!isText(raw.date) || Number.isNaN(Date.parse(raw.date))) return null;
  if (!isPlainObject(raw.avg) || !isText(raw.pref) || !isText(raw.thresholdsVersion)) return null;

  let compatible = raw.compatible;
  if (compatible === undefined || compatible === null) compatible = [];
  else if (!Array.isArray(compatible)) return null;

  const record = { ...raw, compatible, synced: true };
  if (record.amendments === undefined || record.amendments === null) {
    delete record.amendments;
    if (raw.amendmentsSaved === true) record.amendments = [];
  }
  return record;
}

// Merges the cloud records (the object found at logs/<uid>, keyed by record id) into the local list.
//  - cloud-only, readable record -> added, marked synced
//  - same id on both sides       -> the LOCAL record is kept as it is and marked synced
//  - local unsynced record       -> never changed or removed
//  - local synced record that is not in the cloud -> kept untouched (and counted as "stale")
//  - unreadable cloud entry      -> skipped (and counted)
// Returns { records, changed, added, marked, stale, skipped }. When nothing changed, `records` is
// the same array that was passed in.
export function mergeCloudRecords(localList, cloudMap) {
  const local = Array.isArray(localList) ? localList : [];
  const cloud = isPlainObject(cloudMap) ? cloudMap : {};
  const cloudKeys = new Set(Object.keys(cloud));
  const localIds = new Set(local.map(record => record?.id));

  let marked = 0;
  let stale = 0;
  const merged = local.map(record => {
    if (!record || typeof record !== 'object') return record;
    const inCloud = cloudKeys.has(String(record.id));
    if (record.synced === true && !inCloud) stale += 1;
    if (inCloud && record.synced !== true) {
      marked += 1;
      return { ...record, synced: true };
    }
    return record;
  });

  const incoming = [];
  let skipped = 0;
  for (const key of cloudKeys) {
    if (localIds.has(key)) continue;
    const record = normalizeCloudRecord(key, cloud[key]);
    if (record) incoming.push(record);
    else skipped += 1;
  }

  let records = merged;
  if (incoming.length) {
    // Newest first, like saved records. Equal or unreadable dates keep their current order.
    const dateOf = record => Date.parse(record?.date) || 0;
    records = [...merged, ...incoming]
      .map((record, position) => ({ record, position }))
      .sort((a, b) => dateOf(b.record) - dateOf(a.record) || a.position - b.position)
      .map(item => item.record);
  }
  const changed = incoming.length > 0 || marked > 0;
  return { records: changed ? records : local, changed, added: incoming.length, marked, stale, skipped };
}