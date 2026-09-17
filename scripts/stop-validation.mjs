import { connection, query } from "../server/db.mjs";
import { fixtureProfile } from "./load-fixtures.mjs";
import { resolve } from "node:path";
const c = await connection({ ...fixtureProfile, database: undefined });
const { rows } = await query(c, "SELECT @@datadir");
const normalize = (p) =>
  p.replaceAll("\\", "/").replace(/\/$/, "").toLowerCase();
if (normalize(rows[0][0]) !== normalize(resolve(".local/mysql-data"))) {
  c.destroy();
  throw Error("이 프로젝트의 검수 서버가 아니므로 종료하지 않습니다.");
}
await query(c, "SHUTDOWN");
c.destroy();
console.log("검수 서버 종료 요청 완료");
