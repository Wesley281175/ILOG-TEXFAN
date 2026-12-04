import "fake-indexeddb/auto";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import {
  bundleKey,
  clearBundles,
  enqueueEvent,
  flushQueue,
  listEvents,
  newDeviceId,
  readBundle,
  saveBundle,
} from "../lib/offline/event-queue";

const dbName = "ilog-offline";
const eventInput = {
  clientEventId: "00000000-0000-4000-8000-000000000001",
  deviceId: "device-demo",
  eventType: "start_route" as const,
  routeId: "00000000-0000-4000-8000-000000000101",
  payload: { source: "unit-test" },
  occurredAt: "2026-12-03T12:00:00.000Z",
};

function response(status: number, body: Record<string, unknown> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

beforeEach(async () => {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(dbName);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => resolve();
  });
  vi.stubGlobal("navigator", {});
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem(key: string) { return values.get(key) ?? null; },
    setItem(key: string, value: string) { values.set(key, value); },
  });
  vi.stubGlobal("fetch", vi.fn());
  vi.spyOn(Math, "random").mockReturnValue(0);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("fila offline", () => {
  it("persiste evento, bundle por visão e deviceId entre leituras", async () => {
    const firstDevice = newDeviceId();
    expect(newDeviceId()).toBe(firstDevice);

    const event = await enqueueEvent(eventInput);
    expect((await listEvents()).map((item) => item.status)).toEqual(["pending"]);

    const bundle = { userId: "user-1", date: "2026-12-03", view: "own" as const, savedAt: Date.now(), routes: [{ id: "route-1" }] };
    await saveBundle(bundle);
    expect(bundleKey(bundle.userId, bundle.date, bundle.view)).toBe("2026-12-03:user-1:own");
    expect(await readBundle(bundle.userId, bundle.date, bundle.view)).toMatchObject(bundle);
    expect(event.clientEventId).toBe(eventInput.clientEventId);
  });

  it("confirma uma resposta 200 e não altera o clientEventId", async () => {
    vi.mocked(fetch).mockResolvedValue(response(200, { code: "confirmed" }));
    await enqueueEvent(eventInput);
    await flushQueue();
    expect((await listEvents())[0]).toMatchObject({ clientEventId: eventInput.clientEventId, status: "confirmed" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("preserva conflito 409 e não tenta reenviar na mesma execução", async () => {
    vi.mocked(fetch).mockResolvedValue(response(409, { code: "version_conflict" }));
    await enqueueEvent(eventInput);
    await flushQueue();
    expect((await listEvents())[0]).toMatchObject({ status: "conflict", errorCode: "version_conflict" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("mantém pendente em 401 e aplica backoff em erro transitório", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(response(401, { code: "session_expired" }));
    await enqueueEvent(eventInput);
    await flushQueue();
    expect((await listEvents())[0]).toMatchObject({ status: "pending", attempts: 0, errorCode: "session_expired" });

    vi.mocked(fetch).mockResolvedValueOnce(response(200, { code: "confirmed" }));
    await flushQueue();
    vi.mocked(fetch).mockRejectedValueOnce(new Error("offline"));
    const secondEvent = { ...eventInput, clientEventId: "00000000-0000-4000-8000-000000000002" };
    await enqueueEvent(secondEvent);
    await flushQueue();
    expect((await listEvents()).find((item) => item.clientEventId === secondEvent.clientEventId)).toMatchObject({ status: "pending", attempts: 1, errorCode: "network_error" });
  });

  it("limpa bundles sem remover eventos pendentes", async () => {
    await enqueueEvent(eventInput);
    await saveBundle({ userId: "user-1", date: "2026-12-03", view: "all", savedAt: Date.now(), routes: [] });
    await clearBundles();
    expect(await readBundle("user-1", "2026-12-03", "all")).toBeNull();
    expect((await listEvents())[0].status).toBe("pending");
  });

  it("expira bundle depois de 36 horas", async () => {
    await saveBundle({ userId: "user-1", date: "2026-12-03", view: "own", savedAt: Date.now() - 36 * 60 * 60 * 1000 - 1, routes: [] });
    expect(await readBundle("user-1", "2026-12-03", "own")).toBeNull();
  });

  it("não mistura visões own e all na mesma data e usuário", async () => {
    await saveBundle({ userId: "user-1", date: "2026-12-03", view: "own", savedAt: Date.now(), routes: [{ id: "own-route" }] });
    await saveBundle({ userId: "user-1", date: "2026-12-03", view: "all", savedAt: Date.now(), routes: [{ id: "all-route" }] });
    expect((await readBundle("user-1", "2026-12-03", "own"))?.routes).toEqual([{ id: "own-route" }]);
    expect((await readBundle("user-1", "2026-12-03", "all"))?.routes).toEqual([{ id: "all-route" }]);
  });
});
