import express from "express";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { resolve } from "node:path";
import { Store } from "./store.mjs";
import { Database, dbError } from "./db.mjs";
import { parseCSV, importCSV, exportCSV } from "./csv.mjs";
export async function startServer({
  port = 0,
  directory = ".local/app",
  staticPath = "dist",
  token = randomBytes(32).toString("hex"),
} = {}) {
  const app = express(),
    store = new Store(directory),
    db = new Database(store);
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    next();
  });
  app.use("/api", (req, res, next) => {
    const supplied = Buffer.from(
      req.headers.authorization?.replace(/^Bearer /, "") || "",
    );
    const expected = Buffer.from(token);
    if (
      supplied.length !== expected.length ||
      !timingSafeEqual(supplied, expected)
    )
      return res.status(401).json({ error: { message: "인증이 필요합니다." } });
    if (
      req.headers.origin &&
      req.headers.origin !== `http://${req.headers.host}`
    )
      return res
        .status(403)
        .json({ error: { message: "외부 출처 요청 차단" } });
    next();
  });
  app.use(express.json({ limit: "12mb" }));
  app.get("/api/profiles", (_req, res) => res.json(store.profiles()));
  app.post("/api/profiles", (req, res) => res.json(store.profile(req.body)));
  app.delete("/api/profiles/:id", (req, res) => {
    store.data.profiles = store.data.profiles.filter(
      (p) => p.id !== req.params.id,
    );
    store.save();
    res.json({ ok: true });
  });
  app.get("/api/history", (_req, res) => res.json(store.history()));
  app.delete("/api/history", (_req, res) => {
    store.clearHistory();
    res.json({ ok: true });
  });
  app.get("/api/settings", (_req, res) => res.json(store.data.settings));
  app.post("/api/settings", (req, res) => {
    store.data.settings = {
      ...store.data.settings,
      retentionDays: Math.max(
        1,
        Math.min(365, Number(req.body.retentionDays) || 30),
      ),
    };
    store.save();
    res.json(store.data.settings);
  });
  app.post("/api/connect", async (req, res) =>
    res.json(await db.connect(req.body.profile, req.body.testOnly)),
  );
  app.get("/api/sessions", (_req, res) =>
    res.json([...db.sessions.values()].map((s) => db.publicSession(s))),
  );
  app.delete("/api/sessions/:id", async (req, res) => {
    await db.disconnect(req.params.id);
    res.json({ ok: true });
  });
  app.get("/api/meta/:id", async (req, res) =>
    res.json(
      await db.metadata(
        req.params.id,
        req.query.database,
        req.query.table,
        req.query.refresh === "true",
      ),
    ),
  );
  app.post("/api/run/:id", async (req, res) =>
    res.json(await db.run(req.params.id, req.body.sql, req.body.confirmed)),
  );
  app.get("/api/jobs/:id", (req, res) =>
    res.json(db.job(req.params.id, JSON.parse(req.query.offsets || "[]"))),
  );
  app.post("/api/cancel/:id", async (req, res) =>
    res.json(await db.cancel(req.params.id, req.body.jobId)),
  );
  app.post("/api/edit/:id", async (req, res) =>
    res.json(await db.edit(req.params.id, req.body)),
  );
  app.post("/api/csv/parse", (req, res) => {
    const parsed = parseCSV(
      req.body.base64,
      req.body.encoding,
      req.body.delimiter,
    );
    res.json({
      headers: parsed.headers,
      sample: parsed.rows.slice(0, 8),
      rowCount: parsed.rows.length,
    });
  });
  app.post("/api/csv/import/:id", async (req, res) =>
    res.json(await importCSV(db, req.params.id, req.body)),
  );
  app.post("/api/csv/export", (req, res) => {
    const job = db.jobs.get(req.body.jobId),
      result = job?.results[req.body.resultIndex];
    if (!result) throw Error("결과를 찾을 수 없습니다.");
    if (req.body.scope === "all" && !result.complete)
      throw Error("전체 결과 수신이 완료되지 않았습니다.");
    res.type("text/csv").send(exportCSV(result.columns, result.rows, req.body));
  });
  app.use(express.static(resolve(staticPath)));
  app.use((error, req, res, _next) => {
    res.status(400).json({ error: dbError(error) });
  });
  const server = await new Promise((resolve, reject) => {
    const server = app.listen(port, "127.0.0.1", (error) => error ? reject(error) : resolve(server));
    server.once('error', reject);
  });
  return {
    app,
    server,
    db,
    store,
    token,
    url: `http://127.0.0.1:${server.address().port}/#${token}`,
    close: () => {
      db.close();
      server.close();
    },
  };
}
