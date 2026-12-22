import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp } from "./index.ts";
import { openStore } from "./sqlite.ts";
import { runScenario } from "./application.ts";
import type { Scenario } from "./application.ts";

test("API: falha, recuperação, entrega repetida, isolamento e reposição", async () => {
  const app = await buildApp({ dbPath: ":memory:" });
  try {
    const first = await app.inject("/api/state");
    assert.equal(first.statusCode, 200);
    assert.equal(first.headers["cache-control"], "private, no-store");
    const session = String(first.headers["set-cookie"]).split(";")[0];
    const act = async (scenario: Scenario) => {
      const r = await app.inject({
        method: "POST",
        url: "/api/scenarios",
        headers: { cookie: session },
        payload: { scenario },
      });
      assert.equal(r.statusCode, 200);
      return r.json();
    };
    const outage = await act("outage");
    assert.equal(outage.orders[0].status, "retry");
    assert.equal(outage.stats.erpRecords, 0);
    const recovered = await act("recover");
    assert.equal(recovered.orders[0].status, "delivered");
    assert.equal(recovered.orders[0].attempts, 2);
    const duplicate = await act("duplicate");
    assert.deepEqual(
      [
        duplicate.stats.orders,
        duplicate.stats.erpRecords,
        duplicate.stats.duplicates,
      ],
      [2, 2, 1],
    );
    assert.equal((await app.inject("/api/state")).json().stats.orders, 0);
    const bad = await app.inject({
      method: "POST",
      url: "/api/scenarios",
      payload: { scenario: "not-supported" },
    });
    assert.equal(bad.statusCode, 400);
    assert.equal((await act("reset")).stats.orders, 0);
  } finally {
    await app.close();
  }
});
test("fila sobrevive a reinício; backoff e limite não duplicam no ERP", () => {
  const dir = mkdtempSync(join(tmpdir(), "sync-test-"));
  try {
    const filename = join(dir, "db.sqlite");
    let repo = openStore(filename);
    assert.equal(repo.touch("test", true), true);
    assert.equal(
      runScenario(repo, "test", "outage", 10000).orders[0].attempts,
      1,
    );
    repo.close();
    repo = openStore(filename);
    assert.equal(
      runScenario(repo, "test", undefined, 11999).orders[0].attempts,
      1,
    );
    runScenario(repo, "test", undefined, 12000);
    runScenario(repo, "test", undefined, 16000);
    assert.equal(
      runScenario(repo, "test", undefined, 24000).orders[0].status,
      "dead",
    );
    assert.equal(
      runScenario(repo, "test", "recover", 25000).stats.erpRecords,
      1,
    );
    assert.equal(
      runScenario(repo, "test", undefined, 26000).stats.erpRecords,
      1,
    );
    repo.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test("worker drena tentativas sem chamadas GET e GET não força uma tentativa", async () => {
  const app = await buildApp({ dbPath: ":memory:" });
  try {
    const first = await app.inject({
      method: "POST",
      url: "/api/scenarios",
      payload: { scenario: "outage" },
    });
    const cookie = String(first.headers["set-cookie"]).split(";")[0];
    const state = async () =>
      (await app.inject({ url: "/api/state", headers: { cookie } })).json();
    assert.equal((await state()).orders[0].attempts, 1);
    await new Promise((resolve) => setTimeout(resolve, 3000));
    assert.equal((await state()).orders[0].attempts, 2);
  } finally {
    await app.close();
  }
});
