import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { Order, Snapshot, Store } from "./application.ts";
/** A chave composta evita que uma sessão veja pedidos de outra. */
export function openStore(path: string) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, touched INTEGER NOT NULL, mode TEXT NOT NULL DEFAULT 'online');
 CREATE TABLE IF NOT EXISTS orders (session TEXT REFERENCES sessions(id) ON DELETE CASCADE,id TEXT,reference TEXT,status TEXT,attempts INTEGER,totalCents INTEGER,createdAt TEXT,nextAttemptAt TEXT,PRIMARY KEY(session,id));
 CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY,session TEXT REFERENCES sessions(id) ON DELETE CASCADE,orderId TEXT,type TEXT,message TEXT,createdAt TEXT);
 CREATE INDEX IF NOT EXISTS events_by_session ON events(session,id);
 CREATE TABLE IF NOT EXISTS erp (session TEXT REFERENCES sessions(id) ON DELETE CASCADE,id TEXT,totalCents INTEGER,PRIMARY KEY(session,id));`);
  const write = (sql: string, ...args: (string | number | null)[]) =>
    db.prepare(sql).run(...args);
  const all = (sql: string, ...args: (string | number | null)[]) =>
    db.prepare(sql).all(...args);
  const first = (sql: string, ...args: (string | number | null)[]) =>
    db.prepare(sql).get(...args);
  const store: Store = {
    transact(run) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const result = run();
        db.exec("COMMIT");
        return result;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    state(s) {
      const orders = all(
        "SELECT id,reference,status,attempts,totalCents,createdAt,nextAttemptAt FROM orders WHERE session=? ORDER BY reference DESC",
        s,
      ) as unknown as Order[];
      return {
        mode: first("SELECT mode FROM sessions WHERE id=?", s)
          ?.mode as Snapshot["mode"],
        orders,
        events: all(
          "SELECT id,orderId,type,message,createdAt FROM events WHERE session=? ORDER BY id DESC LIMIT 50",
          s,
        ) as unknown as Snapshot["events"],
        stats: {
          orders: orders.length,
          delivered: orders.filter((o) => o.status === "delivered").length,
          retries: Number(
            first(
              "SELECT COUNT(*) AS n FROM events WHERE session=? AND type='retry'",
              s,
            )?.n,
          ),
          duplicates: Number(
            first(
              "SELECT COUNT(*) AS n FROM events WHERE session=? AND type='duplicate'",
              s,
            )?.n,
          ),
          erpRecords: Number(
            first("SELECT COUNT(*) AS n FROM erp WHERE session=?", s)?.n,
          ),
        },
      };
    },
    // A restrição é a autoridade final caso o mesmo evento volte a ser entregue.
    add(s, o) {
      write(
        "INSERT INTO orders VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(session,id) DO NOTHING",
        s,
        o.id,
        o.reference,
        o.status,
        o.attempts,
        o.totalCents,
        o.createdAt,
        o.nextAttemptAt,
      );
    },
    mode(s, v) {
      write("UPDATE sessions SET mode=? WHERE id=?", v, s);
    },
    log(s, id, type, message, time) {
      write(
        "INSERT INTO events(session,orderId,type,message,createdAt) VALUES (?,?,?,?,?)",
        s,
        id,
        type,
        message,
        time,
      );
    },
    candidates(s, t) {
      return all(
        "SELECT id,reference,status,attempts,totalCents,createdAt,nextAttemptAt FROM orders WHERE session=? AND status IN ('pending','retry') AND nextAttemptAt<=? ORDER BY nextAttemptAt LIMIT 25",
        s,
        t,
      ) as unknown as Order[];
    },
    transition(s, o) {
      write(
        "UPDATE orders SET status=?,attempts=?,nextAttemptAt=? WHERE session=? AND id=?",
        o.status,
        o.attempts,
        o.nextAttemptAt,
        s,
        o.id,
      );
    },
    emitToErp(s, o) {
      write(
        "INSERT INTO erp VALUES (?,?,?) ON CONFLICT(session,id) DO NOTHING",
        s,
        o.id,
        o.totalCents,
      );
    },
    revive(s, t) {
      write(
        "UPDATE orders SET status='pending',nextAttemptAt=? WHERE session=? AND status IN ('retry','dead')",
        t,
        s,
      );
    },
    reset(s) {
      write("DELETE FROM orders WHERE session=?", s);
      write("DELETE FROM events WHERE session=?", s);
      write("DELETE FROM erp WHERE session=?", s);
      store.mode(s, "online");
    },
  };
  return {
    ...store,
    dueSessions(now: number) {
      return all(
        "SELECT DISTINCT orders.session FROM orders JOIN sessions ON sessions.id=orders.session WHERE orders.status IN ('pending','retry') AND orders.nextAttemptAt<=? AND sessions.touched>=? ORDER BY orders.session LIMIT 25",
        new Date(now).toISOString(),
        now - 3600000,
      ).map((row) => String(row.session));
    },
    close: () => db.close(),
    ping: () => first("SELECT 1 AS ok")?.ok === 1,
    touch(s: string, create: boolean) {
      const now = Date.now();
      return store.transact(() => {
        if (
          Number(
            write("UPDATE sessions SET touched=? WHERE id=?", now, s).changes,
          ) === 1
        )
          return true;
        if (!create) return false;
        write("DELETE FROM sessions WHERE touched<?", now - 3600000);
        const limit = Number(first("SELECT COUNT(*) AS n FROM sessions")?.n);
        if (limit >= 150) return false;
        write("INSERT INTO sessions(id,touched) VALUES(?,?)", s, now);
        return true;
      });
    },
  };
}
