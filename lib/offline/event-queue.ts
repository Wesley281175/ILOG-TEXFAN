export type FieldEventType = "start_route" | "arrived" | "checkin" | "checkout" | "collected" | "delivered" | "exception" | "inspected";
export type QueueStatus = "pending" | "sending" | "confirmed" | "conflict" | "rejected";
export type QueuedEvent = { clientEventId: string; deviceId: string; eventType: FieldEventType; routeId: string; stopId?: string; payload: Record<string, unknown>; occurredAt: string; baseVersion?: number; uiElapsedMs?: number; status: QueueStatus; attempts: number; nextAttemptAt: number; updatedAt: number; errorCode?: string };
export type RouteBundle = { userId: string; date: string; view: "own" | "all"; savedAt: number; routes: unknown[] };

const DB_NAME = "ilog-offline";
const DB_VERSION = 4;
const EVENT_STORE = "events";
const BUNDLE_STORE = "bundles";
const META_STORE = "meta";
const ttlMs = 36 * 60 * 60 * 1000;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(EVENT_STORE)) db.createObjectStore(EVENT_STORE, { keyPath: "clientEventId" });
      if (!db.objectStoreNames.contains(BUNDLE_STORE)) db.createObjectStore(BUNDLE_STORE, { keyPath: "key" });
      if (!db.objectStoreNames.contains(META_STORE)) db.createObjectStore(META_STORE, { keyPath: "key" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function tx<T>(db: IDBDatabase, store: string, mode: IDBTransactionMode, action: (objectStore: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const request = action(db.transaction(store, mode).objectStore(store));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function bundleKey(userId: string, date: string, view: "own" | "all") { return `${date}:${userId}:${view}`; }
export function newDeviceId() {
  const key = "ilog-device-id";
  const current = localStorage.getItem(key);
  if (current) return current;
  const value = crypto.randomUUID();
  localStorage.setItem(key, value);
  return value;
}

export async function enqueueEvent(input: Omit<QueuedEvent, "status" | "attempts" | "nextAttemptAt" | "updatedAt">) {
  const db = await openDb();
  const event: QueuedEvent = { ...input, status: "pending", attempts: 0, nextAttemptAt: Date.now(), updatedAt: Date.now() };
  await tx(db, EVENT_STORE, "readwrite", (store) => store.put(event));
  db.close();
  return event;
}

export async function listEvents() {
  const db = await openDb();
  const result = await tx<QueuedEvent[]>(db, EVENT_STORE, "readonly", (store) => store.getAll());
  db.close();
  return result.sort((a, b) => a.updatedAt - b.updatedAt);
}

async function putEvent(event: QueuedEvent) {
  const db = await openDb(); await tx(db, EVENT_STORE, "readwrite", (store) => store.put(event)); db.close();
}

async function markSendingStale() {
  const events = await listEvents();
  const cutoff = Date.now() - 60_000;
  await Promise.all(events.filter((e) => e.status === "sending" && e.updatedAt < cutoff).map((e) => putEvent({ ...e, status: "pending", updatedAt: Date.now() })));
}

function retryEvent(event: QueuedEvent, errorCode: string): QueuedEvent {
  const attempts = event.attempts + 1;
  const delay = Math.min(2 ** attempts * 2_000, 300_000) + Math.floor(Math.random() * 1_000);
  return { ...event, status: "pending", attempts, nextAttemptAt: Date.now() + delay, updatedAt: Date.now(), errorCode };
}

async function flushUnlocked() {
  await markSendingStale();
  const events = (await listEvents()).filter((event) => ["pending", "sending"].includes(event.status) && event.nextAttemptAt <= Date.now());
  for (const event of events) {
    const sending = { ...event, status: "sending" as const, updatedAt: Date.now() };
    await putEvent(sending);
    try {
      const response = await fetch("/api/field-events", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(sending) });
      const body = await response.json().catch(() => ({})) as { code?: string };
      if (response.status === 200) await putEvent({ ...sending, status: "confirmed", updatedAt: Date.now(), errorCode: body.code });
      else if (response.status === 409) await putEvent({ ...sending, status: "conflict", updatedAt: Date.now(), errorCode: body.code });
      else if (response.status === 401) { await putEvent({ ...sending, status: "pending", updatedAt: Date.now(), errorCode: body.code }); break; }
      else if (response.status === 403 || response.status === 422) await putEvent({ ...sending, status: "rejected", updatedAt: Date.now(), errorCode: body.code });
      else await putEvent(retryEvent(sending, body.code ?? `http_${response.status}`));
    } catch { await putEvent(retryEvent(sending, "network_error")); break; }
  }
}

export async function flushQueue() {
  const run = () => flushUnlocked();
  if ("locks" in navigator && navigator.locks?.request) {
    await navigator.locks.request("ilog-sync", { ifAvailable: true }, async (lock) => { if (lock) await run(); });
  } else await run();
}

export async function saveBundle(bundle: RouteBundle) {
  const db = await openDb();
  await tx(db, BUNDLE_STORE, "readwrite", (store) => store.put({ ...bundle, key: bundleKey(bundle.userId, bundle.date, bundle.view) }));
  db.close();
}

export async function readBundle(userId: string, date: string, view: "own" | "all") {
  const db = await openDb();
  const bundle = await tx<RouteBundle | undefined>(db, BUNDLE_STORE, "readonly", (store) => store.get(bundleKey(userId, date, view)));
  db.close();
  return bundle && Date.now() - bundle.savedAt <= ttlMs ? bundle : null;
}

export async function clearBundles() {
  const db = await openDb(); await tx(db, BUNDLE_STORE, "readwrite", (store) => store.clear()); db.close();
}

export function registerQueueTriggers() {
  const flush = () => { void flushQueue(); };
  window.addEventListener("online", flush);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") flush(); });
  const timer = window.setInterval(flush, 30_000);
  flush();
  return () => { window.removeEventListener("online", flush); window.clearInterval(timer); };
}
