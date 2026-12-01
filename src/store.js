import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { N_READINGS, THRESHOLDS_VERSION } from './data';
import { samplingPlan } from './sampling';
import { pushRecords, deleteCloudRecord, fetchCloudRecords } from './firebase';
import { mergeCloudRecords } from './cloudMerge';
const Ctx = createContext();
export const useApp = () => useContext(Ctx);

// "Owner" = whose records are on screen right now.
// Guest keeps the ORIGINAL storage keys ('records' and 'lastSync'), so records saved
// before accounts existed stay visible and nothing needs to be migrated.
// An email account will use its own keys: records:<uid> and lastSync:<uid>.
export const GUEST_OWNER = 'guest';

const emptyReadings = () => Array(N_READINGS).fill(null);
const BUSY_MESSAGE = 'A sync or deletion is already running. Please wait a moment and try again.';

export const storageKeys = owner =>
  owner === GUEST_OWNER
    ? { records: 'records', lastSync: 'lastSync' }
    : { records: `records:${owner}`, lastSync: `lastSync:${owner}` };

export function AppProvider({ children }) {
  const [owner, setOwner] = useState(GUEST_OWNER);
  const ownerRef = useRef(GUEST_OWNER); // always the CURRENT owner, even inside slow async work
  const [loadId, setLoadId] = useState(0); // bumped on every switch so records reload even for the same owner
  const [device, setDevice] = useState(null);
  // The assessment in progress. It lives only in memory (never stored), so closing the app discards it.
  // plotArea = the estimated plot area (m²) of the confirmed composite sample; null means no sample is
  // confirmed yet, which keeps sensor measurement locked.
  // readings = exactly N_READINGS (3) sensor readings from that one prepared composite sample.
  const [plotArea, setPlotArea] = useState(null);
  const [readings, setReadings] = useState(emptyReadings);
  const [session, setSession] = useState({ name: '', location: '' });
  const [pref, setPref] = useState('Alugbati');
  const [records, setRecords] = useState([]);
  const [lastSync, setLastSync] = useState(null);

  // ---- Keeping records consistent ----
  // recordsRef always holds the LATEST records of the current owner. Every change is applied
  // to that latest list (never to a copy captured earlier), so a slow sync can no longer
  // overwrite a record saved, or bring back a record deleted, while it was running.
  const recordsRef = useRef([]);
  const loadedRef = useRef(false); // true once the current owner's stored records are loaded
  const queueRef = useRef(Promise.resolve()); // storage work runs strictly one after another
  const busyRef = useRef(false); // only one sync (or, later, one cloud deletion) at a time

  const enqueue = task => {
    queueRef.current = queueRef.current.then(task).catch(() => {});
    return queueRef.current;
  };

  // Applies `change` (list => new list) to the latest records of `forOwner` and saves the result.
  // Current owner (already loaded): updates the screen straight away. Otherwise (the owner
  // switched while the work was running, or the records are still loading) the change waits its
  // turn in the queue and is applied to the right list.
  const updateRecords = (forOwner, change) => {
    if (ownerRef.current === forOwner && loadedRef.current) {
      const next = change(recordsRef.current);
      recordsRef.current = next;
      setRecords(next);
      enqueue(() => AsyncStorage.setItem(storageKeys(forOwner).records, JSON.stringify(next)));
      return;
    }
    enqueue(async () => {
      if (ownerRef.current === forOwner && loadedRef.current) {
        updateRecords(forOwner, change);
        return;
      }
      const key = storageKeys(forOwner).records;
      const stored = await AsyncStorage.getItem(key);
      await AsyncStorage.setItem(key, JSON.stringify(change(stored ? JSON.parse(stored) : [])));
    });
  };

  // Load this owner's records. If the owner changes before a slow read finishes,
  // the old result is ignored so one owner's records never appear under another.
  useEffect(() => {
    let cancelled = false;
    const keys = storageKeys(owner);
    enqueue(async () => {
      const [storedRecords, storedSync] = await Promise.all([
        AsyncStorage.getItem(keys.records),
        AsyncStorage.getItem(keys.lastSync),
      ]);
      if (cancelled) return;
      const list = storedRecords ? JSON.parse(storedRecords) : [];
      recordsRef.current = list;
      loadedRef.current = true;
      setRecords(list);
      if (storedSync) setLastSync(storedSync);
    });
    return () => { cancelled = true; };
  }, [owner, loadId]);

  // Switching owner clears only what is held in memory (records on screen, sync time,
  // temporary readings, session text, preferred crop). Stored records are never deleted.
  const switchOwner = nextOwner => {
    ownerRef.current = nextOwner;
    recordsRef.current = [];
    loadedRef.current = false;
    setRecords([]);
    setLastSync(null);
    setReadings(emptyReadings());
    setPlotArea(null);
    setSession({ name: '', location: '' });
    setPref('Alugbati');
    setOwner(nextOwner);
    setLoadId(id => id + 1);
  };

  // amendments = the recommendations exactly as they were displayed when the user saved.
  // Older records (and callers that pass nothing) simply have no "amendments" field.
  const saveRecord = (avg, compatible, amendments) => {
    const record = { id: String(Date.now()), name: session.name || 'Untitled session', location: session.location,
      date: new Date().toISOString(), avg, pref, compatible, ...(Array.isArray(amendments) ? { amendments, amendmentsSaved: true } : {}),
      ...(typeof plotArea === 'number' ? { plotArea } : {}),
      areas: readings, thresholdsVersion: THRESHOLDS_VERSION, synced: false };
    updateRecords(ownerRef.current, list => [record, ...list]);
    setReadings(emptyReadings());
    setPlotArea(null);
    setSession({ name: '', location: '' });
  };

  // The user pressed "Composite sample is ready" for a plan with this plot area. Stores the area (which
  // unlocks measurement) and clears any earlier readings, because they belong to a different sample.
  // The screen asks the user first when readings exist. Returns false (and changes nothing) when the
  // area is not a valid plot area of 40 m² or less.
  const confirmSample = area => {
    if (!samplingPlan(area)) return false;
    setPlotArea(area);
    setReadings(emptyReadings());
    return true;
  };

  // Offline-first: records stay on the phone until Firebase confirms the upload.
  const sync = async () => {
    if (busyRef.current) throw new Error(BUSY_MESSAGE);
    const syncOwner = ownerRef.current; // remember who started this sync
    const pending = recordsRef.current.filter(r => !r.synced);
    if (!pending.length) return 0;
    busyRef.current = true;
    try {
      const ids = await pushRecords(pending, syncOwner === GUEST_OWNER ? null : syncOwner); // throws if offline, so records stay unsynced
      // Mark only the uploaded records, on the LATEST list (records saved or deleted meanwhile are respected).
      updateRecords(syncOwner, list => list.map(r => (ids.includes(r.id) ? { ...r, synced: true } : r)));
      const t = new Date().toISOString();
      if (ownerRef.current === syncOwner) setLastSync(t);
      enqueue(() => AsyncStorage.setItem(storageKeys(syncOwner).lastSync, t));
      return ids.length;
    } finally {
      busyRef.current = false;
    }
  };

  // Downloads this email account's records from the cloud and merges them into the records on this phone
  // (see cloudMerge.js). Manual only. It never deletes anything and never changes unsynced records.
  // Resolves { added, marked, stale, skipped, total }, or null when the user switched account while it
  // was running (the download is then thrown away, so it can never reach another account's records).
  // Rejects with a readable message and changes nothing when offline, signed out, busy or failed.
  const retrieveCloudRecords = async () => {
    if (busyRef.current) throw new Error(BUSY_MESSAGE);
    const retrieveOwner = ownerRef.current; // remember who started this, even if the owner changes while waiting
    if (retrieveOwner === GUEST_OWNER) {
      throw new Error('Cloud retrieval is available only when you are signed in with an email account. Guest records stay on this phone.');
    }
    if (!loadedRef.current) throw new Error('Your records are still loading. Try again in a moment.');
    busyRef.current = true; // a sync or cloud deletion cannot start while this runs
    try {
      const cloud = await fetchCloudRecords(retrieveOwner); // throws if offline, signed out or Firebase refuses
      if (ownerRef.current !== retrieveOwner || !loadedRef.current) return null;
      const merged = mergeCloudRecords(recordsRef.current, cloud);
      if (merged.changed) updateRecords(retrieveOwner, list => mergeCloudRecords(list, cloud).records); // latest list + ordered write
      return { added: merged.added, marked: merged.marked, stale: merged.stale, skipped: merged.skipped, total: merged.records.length };
    } finally {
      busyRef.current = false;
    }
  };

  // Deletes ONE record of the current owner.
  //  - not uploaded, or uploaded in guest mode: removed from this phone only (no Firebase request)
  //  - uploaded under an email account: the Firebase copy is deleted FIRST; the phone copy is
  //    removed only after Firebase confirms. If that fails, an error is thrown and nothing changes.
  // `shownAsSynced` is the sync status the user was shown in the confirmation dialog; if the real
  // status changed meanwhile (for example a sync finished), nothing is deleted.
  // Resolves true when deleted, false when the record no longer exists. Rejects with a readable error otherwise.
  const deleteRecord = async (id, shownAsSynced) => {
    if (busyRef.current) throw new Error(BUSY_MESSAGE);
    const deleteOwner = ownerRef.current; // remember whose record this is, even if the owner changes while waiting
    const target = recordsRef.current.find(r => r.id === id);
    if (!target) return false;
    if (!!target.synced !== !!shownAsSynced) {
      throw new Error('This record changed while the confirmation was open. Please open it again. Nothing was deleted.');
    }
    if (target.synced && deleteOwner !== GUEST_OWNER) {
      busyRef.current = true; // a sync cannot start while the cloud deletion runs
      try {
        await deleteCloudRecord(deleteOwner, id); // throws if offline, signed out or Firebase refuses
        updateRecords(deleteOwner, list => list.filter(r => r.id !== id)); // only now: latest list + ordered write
      } finally {
        busyRef.current = false;
      }
      return true;
    }
    updateRecords(deleteOwner, list => list.filter(r => r.id !== id)); // latest list + ordered write
    return true;
  };

  return (
    <Ctx.Provider value={{ owner, switchOwner, device, setDevice, plotArea, readings, setReadings, confirmSample, session, setSession, pref, setPref, records, saveRecord, deleteRecord, lastSync, sync, retrieveCloudRecords }}>
      {children}
    </Ctx.Provider>
  );
}