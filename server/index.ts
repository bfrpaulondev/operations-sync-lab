import Fastify from "fastify";
import cookie from "@fastify/cookie";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import { runScenario } from "./application.ts";
import type { Scenario } from "./application.ts";
import { openStore } from "./sqlite.ts";
import type { FastifyRequest, FastifyReply } from "fastify";

const choices: Scenario[] = [
  "normal",
  "duplicate",
  "outage",
  "recover",
  "reset",
];
/** Expõe apenas cenários pré-definidos; não recebe dados de clientes nem chamadas externas. */
export async function buildApp({
  dbPath = process.env.DB_PATH ?? "./data/sync.sqlite",
  logger = false,
} = {}) {
  const app = Fastify({
    logger,
    bodyLimit: 1024,
    ajv: { customOptions: { removeAdditional: false } },
  });
  const repo = openStore(dbPath);
  await app.register(cookie);
  const web = resolve("web/dist");
  if (existsSync(resolve(web, "index.html"))) {
    const index = readFileSync(resolve(web, "index.html"), "utf8");
    app.get("/", async (_req, reply) =>
      reply
        .type("text/html; charset=utf-8")
        .header("Cache-Control", "no-cache")
        .send(index),
    );
    // Publica apenas os assets com hash produzidos no build, sem resolver caminhos fornecidos pelo visitante.
    for (const asset of readdirSync(resolve(web, "assets"), {
      withFileTypes: true,
    })) {
      if (!asset.isFile() || !/^[a-zA-Z0-9_-]+[.](js|css)$/.test(asset.name))
        continue;
      const body = readFileSync(resolve(web, "assets", asset.name));
      const type = asset.name.endsWith(".css") ? "text/css" : "text/javascript";
      app.get("/assets/" + asset.name, async (_req, reply) =>
        reply
          .type(type + "; charset=utf-8")
          .header("Cache-Control", "public, max-age=31536000, immutable")
          .send(body),
      );
    }
  }
  // Uma única instância de demonstração; cada passagem processa um lote limitado.
  const worker = setInterval(() => {
    try {
      const now = Date.now();
      for (const id of repo.dueSessions(now))
        runScenario(repo, id, undefined, now);
    } catch (error) {
      app.log.error({ err: error }, "Falha no processamento da fila");
    }
  }, 500);
  worker.unref();
  app.addHook("onClose", async () => {
    clearInterval(worker);
    repo.close();
  });
  app.addHook("onSend", async (req, reply) => {
    reply
      .header("X-Content-Type-Options", "nosniff")
      .header("X-Frame-Options", "DENY")
      .header("Referrer-Policy", "no-referrer");
    if (req.url.startsWith("/api/"))
      reply.header("Cache-Control", "private, no-store");
  });
  app.get("/healthz", async (_req, reply) => {
    try {
      if (repo.ping()) return { ok: true };
    } catch (error) {
      app.log.error({ err: error }, "SQLite indisponível");
    }
    return reply.code(503).send({ ok: false });
  });
  function session(
    req: FastifyRequest,
    reply: FastifyReply,
  ): string | undefined {
    const current = req.cookies.sync_demo;
    if (
      current &&
      /^[0-9a-f-]{36}$/.test(current) &&
      repo.touch(current, false)
    )
      return current;
    const fresh = randomUUID();
    if (!repo.touch(fresh, true)) {
      reply
        .code(503)
        .send({ message: "Demonstração cheia. Tente novamente mais tarde." });
      return;
    }
    reply.setCookie("sync_demo", fresh, {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.COOKIE_SECURE === "true",
      path: "/",
      maxAge: 3600,
    });
    return fresh;
  }
  function state(req: FastifyRequest, reply: FastifyReply, action?: Scenario) {
    const id = session(req, reply);
    if (!id) return reply;
    try {
      return action === undefined
        ? repo.state(id)
        : runScenario(repo, id, action);
    } catch (error) {
      if (error instanceof RangeError)
        return reply.code(409).send({ message: error.message });
      throw error;
    }
  }
  const apiContract = readFileSync(
    new URL("../docs/openapi.json", import.meta.url),
    "utf8",
  );
  app.get("/openapi.json", async (_req, reply) =>
    reply.type("application/json; charset=utf-8").send(apiContract),
  );
  app.get("/api/state", async (req, reply) => state(req, reply));
  app.post<{ Body: { scenario: Scenario } }>(
    "/api/scenarios",
    {
      schema: {
        body: {
          type: "object",
          required: ["scenario"],
          additionalProperties: false,
          properties: { scenario: { type: "string", enum: choices } },
        },
      },
    },
    async (req, reply) => state(req, reply, req.body.scenario),
  );
  return app;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const app = await buildApp({ logger: true });
  for (const signal of ["SIGINT", "SIGTERM"])
    process.once(signal, () => {
      void app.close();
    });
  await app.listen({ host: "0.0.0.0", port: Number(process.env.PORT ?? 3000) });
}
