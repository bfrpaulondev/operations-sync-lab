export type Scenario = "normal" | "duplicate" | "outage" | "recover" | "reset";
export type Status = "pending" | "retry" | "delivered" | "dead";
export type Order = {
  id: string;
  reference: string;
  status: Status;
  attempts: number;
  totalCents: number;
  createdAt: string;
  nextAttemptAt: string | null;
};
export type Snapshot = {
  mode: "online" | "offline";
  orders: Order[];
  events: {
    id: number;
    orderId: string | null;
    type: string;
    message: string;
    createdAt: string;
  }[];
  stats: {
    orders: number;
    delivered: number;
    retries: number;
    duplicates: number;
    erpRecords: number;
  };
};
export interface Store {
  transact<T>(run: () => T): T;
  state(session: string): Snapshot;
  add(session: string, order: Order): void;
  mode(session: string, mode: Snapshot["mode"]): void;
  log(
    session: string,
    id: string | null,
    type: string,
    message: string,
    time: string,
  ): void;
  candidates(session: string, now: string): Order[];
  transition(session: string, order: Order): void;
  emitToErp(session: string, order: Order): void;
  revive(session: string, now: string): void;
  reset(session: string): void;
}
import { randomUUID } from "node:crypto";
const delays = [2000, 4000, 8000];
/** Mantém pedido, fila persistida e auditoria na mesma transação local. */
export function runScenario(
  repo: Store,
  session: string,
  action?: Scenario,
  instant = Date.now(),
): Snapshot {
  const now = new Date(instant).toISOString();
  return repo.transact(() => {
    if (action === "reset") repo.reset(session);
    if (
      (action === "outage" && repo.state(session).mode === "online") ||
      (action === "recover" && repo.state(session).mode === "offline")
    ) {
      const online = action === "recover";
      repo.mode(session, online ? "online" : "offline");
      repo.log(
        session,
        null,
        action,
        online
          ? "ERP novamente disponível."
          : "Indisponibilidade simulada do ERP.",
        now,
      );
      if (online) repo.revive(session, now);
    }
    const before = repo.state(session);
    if (action === "normal" || action === "duplicate" || action === "outage") {
      if (before.orders.length >= 25)
        throw new RangeError(
          "Limite de 25 pedidos por sessão. Reinicie a demonstração.",
        );
      const id = randomUUID();
      const incoming: Order = {
        id,
        reference: "PED-" + String(before.orders.length + 1).padStart(3, "0"),
        status: "pending",
        attempts: 0,
        totalCents: 3490 + 340 * before.orders.length,
        createdAt: now,
        nextAttemptAt: now,
      };
      repo.add(session, incoming);
      repo.log(
        session,
        id,
        "received",
        "Pedido aceite e guardado na fila.",
        now,
      );
      if (action === "duplicate") {
        // A entrega repetida mantém a chave original; não cria um segundo pedido.
        repo.add(session, incoming);
        repo.log(
          session,
          id,
          "duplicate",
          "Entrega repetida com a mesma chave ignorada.",
          now,
        );
      }
    }
    for (const order of repo.candidates(session, now)) {
      const attempts = order.attempts + 1;
      if (before.mode === "online") {
        repo.emitToErp(session, order);
        repo.transition(session, {
          ...order,
          status: "delivered",
          attempts,
          nextAttemptAt: null,
        });
        repo.log(
          session,
          order.id,
          "delivered",
          "Pedido confirmado pelo ERP simulado.",
          now,
        );
      } else {
        const delay = delays[attempts - 1];
        repo.transition(session, {
          ...order,
          status: delay === undefined ? "dead" : "retry",
          attempts,
          nextAttemptAt:
            delay === undefined
              ? null
              : new Date(instant + delay).toISOString(),
        });
        repo.log(
          session,
          order.id,
          delay === undefined ? "dead" : "retry",
          delay === undefined
            ? "Tentativas esgotadas. Aguarda recuperação."
            : "ERP indisponível. Nova tentativa agendada.",
          now,
        );
      }
    }
    return repo.state(session);
  });
}
