const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

function createSQLWriter(io = fs) {
  const pending = new Map();
  let resolving = Promise.resolve();
  return function saveSQL(file, sql) {
    // Resolve aliases in invocation order, then let different files write independently.
    const queued = resolving.then(async () => {
      const target = await io.realpath(file).catch((error) => {
        if (error.code !== "ENOENT") throw error;
        return path.resolve(file);
      });
      const key = process.platform === "win32" ? target.toLowerCase() : target;
      const previous = pending.get(key) || Promise.resolve();
      const task = previous
        .catch(() => {})
        .then(async () => {
          const temporary = path.join(
            path.dirname(target),
            "." + path.basename(target) + "." + randomUUID() + ".tmp",
          );
          try {
            await io.writeFile(temporary, sql, {
              encoding: "utf8",
              flag: "wx",
            });
            await io.rename(temporary, target);
          } finally {
            await io.unlink(temporary).catch(() => {});
          }
        });
      pending.set(key, task);
      return { task, key };
    });
    resolving = queued.then(
      () => {},
      () => {},
    );
    return queued.then(async ({ task, key }) => {
      try {
        await task;
      } finally {
        if (pending.get(key) === task) pending.delete(key);
      }
    });
  };
}
module.exports = { createSQLWriter };
