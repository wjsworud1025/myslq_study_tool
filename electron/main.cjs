const {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  shell,
  Menu,
} = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");
const { randomUUID } = require("node:crypto");
const saveSQL = require('./save-file.cjs').createSQLWriter();
const dataArgument = process.argv.find((arg) =>
  arg.startsWith("--astara-data="),
);
if (dataArgument)
  app.setPath(
    "userData",
    path.resolve(dataArgument.slice("--astara-data=".length)),
  );
let backend;
if (!app.requestSingleInstanceLock()) app.exit(0);
app.on('second-instance', () => {
  const existing = BrowserWindow.getAllWindows()[0];
  if (existing) { if (existing.isMinimized()) existing.restore(); existing.show(); existing.focus(); }
});
app
  .whenReady()
  .then(async () => {
    Menu.setApplicationMenu(null);
    const { startServer } = await import("../server/app.mjs");
    backend = await startServer({
      directory: path.join(app.getPath("userData"), "workspace"),
      staticPath: path.join(__dirname, "../dist"),
    });
    const window = new BrowserWindow({
      width: 1440,
      height: 940,
      minWidth: 1000,
      minHeight: 640,
      title: "Astara DB Studio",
      backgroundColor: "#111719",
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
      },
    });
    const handles = new Map();
    const register = (file) => {
      const handle = randomUUID();
      handles.set(handle, file);
      return { handle, name: path.basename(file), path: file };
    };
    const trusted = (event) => {
      if (
        event.sender !== window.webContents ||
        event.senderFrame !== window.webContents.mainFrame
      )
        throw Error("허용하지 않은 파일 요청");
    };
    const readSQL = async (file) => {
      const stat = await fs.stat(file);
      if (stat.size > 5 * 1024 * 1024)
        throw Error("SQL 파일은 최대 5MiB입니다.");
      const bytes = await fs.readFile(file);
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    };
    require('./workspace.cjs')({
      directory: app.getPath('userData'), trusted, backend,
      manual: app.isPackaged ? path.join(process.resourcesPath, 'Astara_User_Manual.pdf') : path.join(__dirname, '../output/pdf/Astara_DB_Studio_사용설명서.pdf'),
    });
    const {createSchemaService}=await import('../server/ai-schema.mjs');
    require('./ai.cjs')({directory:app.getPath('userData'),trusted,schema:createSchemaService(backend.db)});
    ipcMain.handle("files:open", async (event) => {
      trusted(event);
      const result = await dialog.showOpenDialog(window, {
        filters: [{ name: "SQL 파일", extensions: ["sql", "txt"] }],
        properties: ["openFile"],
      });
      if (result.canceled) return null;
      const file = result.filePaths[0];
      return { ...register(file), sql: await readSQL(file) };
    });
    ipcMain.handle("files:save", async (event, { sql, name, handle }) => {
      trusted(event);
      if (typeof sql !== "string" || Buffer.byteLength(sql) > 5 * 1024 * 1024)
        throw Error("저장할 SQL은 최대 5MiB입니다.");
      let file = handles.get(handle);
      if (!file) {
        const result = await dialog.showSaveDialog(window, {
          defaultPath: path.basename(name || "query.sql"),
          filters: [{ name: "SQL 파일", extensions: ["sql"] }],
        });
        if (result.canceled) return null;
        file = result.filePath;
      }
      await saveSQL(file, sql);
      return register(file);
    });
    ipcMain.handle("files:project", async (event) => {
      trusted(event);
      const result = await dialog.showOpenDialog(window, {
        properties: ["openDirectory"],
      });
      if (result.canceled) return null;
      const root = result.filePaths[0],
        files = [];
      async function visit(folder, depth = 0) {
        if (depth > 6 || files.length >= 200) return;
        for (const item of await fs.readdir(folder, { withFileTypes: true })) {
          if (
            item.isSymbolicLink() ||
            [".git", "node_modules", ".local"].includes(item.name)
          )
            continue;
          const file = path.join(folder, item.name);
          if (item.isDirectory()) await visit(file, depth + 1);
          else if (/\.sql$/i.test(item.name) && files.length < 200)
            files.push({
              ...register(file),
              relative: path.relative(root, file),
            });
        }
      }
      await visit(root);
      return { name: path.basename(root), root, files };
    });
    ipcMain.handle("files:read", async (event, handle) => {
      trusted(event);
      const file = handles.get(handle);
      if (!file)
        throw Error("프로젝트 폴더를 다시 열어 파일 접근을 허용하세요.");
      return {
        handle,
        name: path.basename(file),
        path: file,
        sql: await readSQL(file),
      };
    });
    window.webContents.setWindowOpenHandler(({ url }) => {
      try {
        const target = new URL(url);
        if (
          target.protocol === "https:" &&
          target.hostname === "dev.mysql.com" &&
          target.pathname.startsWith("/doc/")
        )
          void shell.openExternal(url);
      } catch {}
      return { action: "deny" };
    });
    window.webContents.on("will-navigate", (event, url) => {
      if (new URL(url).origin !== new URL(backend.url).origin)
        event.preventDefault();
    });
    window.webContents.session.setPermissionRequestHandler(
      (_web, permission, callback) =>
        callback(permission === "clipboard-sanitized-write"),
    );
    window.on("close", (event) => {
      const active = [...backend.db.sessions.values()].some(
        (s) => s.busy || s.inTransaction,
      );
      if (
        active &&
        dialog.showMessageBoxSync(window, {
          type: "warning",
          buttons: ["돌아가기", "연결을 닫고 종료"],
          defaultId: 0,
          cancelId: 0,
          title: "진행 중인 DB 작업",
          message:
            "실행 중 작업 또는 열린 트랜잭션이 있습니다. 연결 종료 시 미커밋 변경은 서버에서 롤백되며, 이미 반영한 작업은 복구되지 않습니다.",
        }) === 0
      )
        event.preventDefault();
    });
    await window.loadURL(backend.url);
  })
  .catch((error) => {
    console.error("Astara startup failed:", error.message);
    app.exit(1);
  });
app.on("window-all-closed", () => app.quit());
app.on("before-quit", () => backend?.close());
