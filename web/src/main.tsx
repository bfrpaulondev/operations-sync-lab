import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

type Status = "pending" | "retry" | "delivered" | "dead";
type Scenario = "normal" | "duplicate" | "outage" | "recover" | "reset";
type State = {
  mode: "online" | "offline";
  orders: {
    id: string;
    reference: string;
    status: Status;
    attempts: number;
    totalCents: number;
    createdAt: string;
    nextAttemptAt: string | null;
  }[];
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
const statusLabels: Record<Status, string> = {
  pending: "Em fila",
  retry: "A repetir",
  delivered: "Entregue",
  dead: "Revisão necessária",
};
const currency = new Intl.NumberFormat("pt-PT", {
  style: "currency",
  currency: "EUR",
});
const date = new Intl.DateTimeFormat("pt-PT", { timeStyle: "medium" });
const actions: {
  id: Scenario;
  number: string;
  title: string;
  description: string;
  button: string;
}[] = [
  {
    id: "duplicate",
    number: "01",
    title: "Entregar sem duplicar",
    description:
      "Envia o mesmo pedido duas vezes e compara as entradas com os registos no ERP.",
    button: "Simular pedido duplicado",
  },
  {
    id: "outage",
    number: "02",
    title: "Simular indisponibilidade",
    description:
      "Coloca o ERP simulado offline e observa como a integração volta a tentar.",
    button: "Simular falha do ERP",
  },
  {
    id: "recover",
    number: "03",
    title: "Recuperar a integração",
    description:
      "Volta a ligar o ERP e acompanha no histórico a entrega dos pedidos pendentes.",
    button: "Recuperar ERP",
  },
];

/** Obtém o estado real da sessão sem misturar dados de visitantes. */
async function fetchState(
  scenario?: Scenario,
  signal?: AbortSignal,
): Promise<State> {
  const response = await fetch(scenario ? "/api/scenarios" : "/api/state", {
    signal,
    credentials: "same-origin",
    cache: "no-store",
    ...(scenario
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scenario }),
        }
      : {}),
  });
  if (!response.ok)
    throw new Error("Não foi possível comunicar com a API. Tenta novamente.");
  return response.json() as Promise<State>;
}

/** Descarta respostas de polling anteriores à última ação para evitar recuar o painel. */
function useDemo() {
  const [state, setState] = useState<State>();
  const [busy, setBusy] = useState<Scenario>();
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const current = useRef(false);
  const revision = useRef(0);
  useEffect(() => {
    let stopped = false;
    let controller: AbortController | undefined;
    const refresh = async () => {
      if (stopped || current.current || controller) return;
      const before = revision.current;
      const request = new AbortController();
      controller = request;
      try {
        const data = await fetchState(undefined, request.signal);
        if (!stopped && before === revision.current) {
          setState(data);
          setError("");
        }
      } catch {
        if (!stopped && before === revision.current)
          setError("Não foi possível atualizar o painel. A tentar novamente…");
      } finally {
        controller = undefined;
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2000);
    return () => {
      stopped = true;
      controller?.abort();
      window.clearInterval(timer);
    };
  }, []);
  const run = async (scenario: Scenario) => {
    if (current.current) return;
    current.current = true;
    revision.current++;
    setBusy(scenario);
    setError("");
    setAnnouncement("");
    try {
      setState(await fetchState(scenario));
      setAnnouncement("Cenário aplicado. Indicadores e histórico atualizados.");
    } catch {
      setError("Não foi possível aplicar o cenário. Tenta novamente.");
    } finally {
      current.current = false;
      setBusy(undefined);
    }
  };
  return { state, busy, error, announcement, run };
}

function App() {
  const { state, busy, error, announcement, run } = useDemo();
  const stats = state?.stats;
  const indicators = [
    ["Pedidos únicos", stats?.orders],
    ["Entregues", stats?.delivered],
    ["Novas tentativas", stats?.retries],
    ["Duplicados evitados", stats?.duplicates],
    ["Registos no ERP", stats?.erpRecords],
  ] as const;
  return (
    <>
      <a className="skip" href="#painel">
        Saltar para o painel
      </a>
      <header className="shell top">
        <div className="brand">
          <span aria-hidden="true">↻</span> Sync Lab
        </div>
        <a href="#arquitetura">Como funciona ↓</a>
      </header>
      <main className="shell" id="painel">
        <section className="hero">
          <p className="eyebrow">01 / LABORATÓRIO DE INTEGRAÇÃO</p>
          <h1>Operações em Escala</h1>
          <p>
            O que acontece a um pedido quando chega duas vezes ou o ERP não
            responde? Experimenta os cenários e acompanha o resultado, do evento
            original ao registo no destino.
          </p>
          <span className="tag">Demo independente · Dados fictícios</span>
        </section>
        <div role="status" className="sr">
          {announcement}
        </div>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <section aria-labelledby="scenarios">
          <div className="heading">
            <div>
              <p className="eyebrow">CONTROLOS</p>
              <h2 id="scenarios">Experimenta a integração</h2>
            </div>
            <div className="tools">
              <button
                type="button"
                className="secondary"
                disabled={!state || !!busy}
                onClick={() => void run("normal")}
              >
                Enviar pedido
              </button>
              <button
                type="button"
                className="secondary"
                disabled={!state || !!busy}
                onClick={() => void run("reset")}
              >
                Reiniciar
              </button>
            </div>
          </div>
          <div className="cards">
            {actions.map((action) => (
              <article className="card" key={action.id}>
                <span className="number">{action.number}</span>
                <h3>{action.title}</h3>
                <p>{action.description}</p>
                <button
                  type="button"
                  disabled={!state || !!busy}
                  onClick={() => void run(action.id)}
                >
                  {busy === action.id ? "A executar…" : action.button}
                </button>
              </article>
            ))}
          </div>
        </section>
        <section aria-labelledby="overview">
          <div className="heading">
            <div>
              <p className="eyebrow">MONITORIZAÇÃO</p>
              <h2 id="overview">Estado da sessão</h2>
            </div>
            <span
              className={
                state?.mode === "offline" ? "pill offline" : "pill online"
              }
            >
              {state
                ? state.mode === "online"
                  ? "ERP online"
                  : "ERP offline"
                : "A ligar à API…"}
            </span>
          </div>
          <dl className="metrics">
            {indicators.map(([label, value]) => (
              <div key={label} className="metric">
                <dt>{label}</dt>
                <dd>{value ?? "—"}</dd>
              </div>
            ))}
          </dl>
          <div className="board">
            <section aria-labelledby="orders" className="panel">
              <h3 id="orders">Pedidos</h3>
              {state?.orders.length ? (
                <div
                  className="table-box"
                  role="region"
                  aria-label="Tabela de pedidos"
                  tabIndex={0}
                >
                  <table>
                    <thead>
                      <tr>
                        <th>Referência</th>
                        <th>Estado</th>
                        <th>Tentativas</th>
                        <th>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.orders.map((order) => (
                        <tr key={order.id}>
                          <th scope="row">{order.reference}</th>
                          <td>
                            <span className={"pill " + order.status}>
                              {statusLabels[order.status]}
                            </span>
                            {order.nextAttemptAt && (
                              <small>
                                Às {date.format(new Date(order.nextAttemptAt))}
                              </small>
                            )}
                          </td>
                          <td>{order.attempts}</td>
                          <td>{currency.format(order.totalCents / 100)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p>
                  {state
                    ? "Ainda não há pedidos. Escolhe um cenário para começar."
                    : "A carregar pedidos…"}
                </p>
              )}
            </section>
            <section aria-labelledby="events" className="panel">
              <h3 id="events">Histórico de eventos</h3>
              {state?.events.length ? (
                <ol className="timeline">
                  {[...state.events]
                    .sort((a, b) => b.id - a.id)
                    .map((event) => (
                      <li key={event.id}>
                        <time dateTime={event.createdAt}>
                          {date.format(new Date(event.createdAt))}
                        </time>
                        <div>
                          <strong>{event.type}</strong>
                          <p>{event.message}</p>
                        </div>
                      </li>
                    ))}
                </ol>
              ) : (
                <p>
                  {state
                    ? "Os eventos aparecem aqui à medida que a integração trabalha."
                    : "A carregar eventos…"}
                </p>
              )}
            </section>
          </div>
        </section>
        <section
          className="panel architecture"
          id="arquitetura"
          aria-labelledby="archtitle"
        >
          <p className="eyebrow">POR TRÁS DA DEMO</p>
          <h2 id="archtitle">Da origem ao destino</h2>
          <ol className="flow">
            <li>1. Pedido recebido</li>
            <li>2. Fila de entrega</li>
            <li>3. ERP simulado</li>
          </ol>
          <p>
            O painel consome a API REST. Os cenários são isolados por sessão e
            não interagem com sistemas reais. Os contadores da simulação são
            resultados da tua sessão, não métricas de um cliente.
          </p>
        </section>
      </main>
      <footer className="shell">
        Bruno Paulon · Projeto demonstrativo de portfólio ·{" "}
        <a href="https://github.com/bfrpaulondev/operations-sync-lab">
          Código no GitHub
        </a>{" "}
        · <a href="/openapi.json">Contrato da API</a>
      </footer>
    </>
  );
}
const container = document.getElementById("root");
if (container) createRoot(container).render(<App />);
