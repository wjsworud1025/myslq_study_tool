import { startServer } from "./app.mjs";
const server = await startServer({
  port: Number(process.env.PORT || 4318),
  token: process.env.ASTARA_TOKEN || undefined,
});
console.log(server.url);
process.on("SIGINT", () => {
  server.close();
  process.exit(0);
});
