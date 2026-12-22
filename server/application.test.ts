import test from "node:test";
import assert from "node:assert/strict";
import { runScenario } from "./application.ts";
import type { Order, Store } from "./application.ts";

test("uma entrega repetida preserva a chave e agenda a primeira nova tentativa", () => {
  const initialTime = Date.UTC(2026, 0, 1);
  const added: Order[] = [];
  const transitions: Order[] = [];
  const logs: string[] = [];
  let erpWrites = 0;
  let committed = false;
  const store: Store = {
    transact(run) {
      const result = run();
      committed = true;
      return result;
    },
    state: () => ({
      mode: "offline",
      orders: [],
      events: [],
      stats: {
        orders: 0,
        delivered: 0,
        retries: 0,
        duplicates: 0,
        erpRecords: 0,
      },
    }),
    add: (_session, order) => {
      added.push(order);
    },
    mode: () => {},
    log: (_session, _id, type) => {
      logs.push(type);
    },
    candidates: () => added.slice(0, 1),
    transition: (_session, order) => {
      transitions.push(order);
    },
    emitToErp: () => {
      erpWrites++;
    },
    revive: () => {},
    reset: () => {},
  };
  runScenario(store, "fixture", "duplicate", initialTime);
  assert.equal(added.length, 2);
  assert.equal(added[0].id, added[1].id);
  assert.equal(transitions[0].status, "retry");
  assert.equal(
    transitions[0].nextAttemptAt,
    new Date(initialTime + 2000).toISOString(),
  );
  assert.deepEqual(logs, ["received", "duplicate", "retry"]);
  assert.equal(erpWrites, 0);
  assert.equal(committed, true);
});
