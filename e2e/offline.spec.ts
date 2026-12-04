import { expect, test } from "@playwright/test";

test("fallback offline estático é navegável sem sessão", async ({ page }) => {
  await page.goto("/driver/offline");
  await expect(page.getByRole("heading", { name: "Modo offline" })).toBeVisible();
  await expect(page.getByText(/eventos já salvos.*fila/i)).toBeVisible();
});

test("IndexedDB preserva fila após reload e separa own/all", async ({ page }) => {
  await page.goto("/driver/offline");
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("ilog-offline", 4);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("events")) db.createObjectStore("events", { keyPath: "clientEventId" });
        if (!db.objectStoreNames.contains("bundles")) db.createObjectStore("bundles", { keyPath: "key" });
        if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta", { keyPath: "key" });
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(["events", "bundles"], "readwrite");
        tx.objectStore("events").put({ clientEventId: "e2e-1", status: "pending", attempts: 0 });
        tx.objectStore("bundles").put({ key: "2026-12-04:user-e2e:own", userId: "user-e2e", date: "2026-12-04", view: "own", savedAt: Date.now(), routes: [] });
        tx.objectStore("bundles").put({ key: "2026-12-04:user-e2e:all", userId: "user-e2e", date: "2026-12-04", view: "all", savedAt: Date.now(), routes: [] });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
    });
  });
  await page.reload();
  const result = await page.evaluate(async () => new Promise<{ event: unknown; keys: string[] }>((resolve, reject) => {
    const request = indexedDB.open("ilog-offline", 4);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(["events", "bundles"], "readonly");
      const events = tx.objectStore("events").get("e2e-1");
      const bundles = tx.objectStore("bundles").getAllKeys();
      tx.oncomplete = () => { db.close(); resolve({ event: events.result, keys: bundles.result as string[] }); };
    };
  }));
  expect(result.event).toMatchObject({ clientEventId: "e2e-1", status: "pending" });
  expect(result.keys).toEqual(expect.arrayContaining(["2026-12-04:user-e2e:own", "2026-12-04:user-e2e:all"]));
});
