const { app, BrowserWindow, ipcMain, shell, Menu } = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");
const { randomBytes } = require("node:crypto");
let server, bootstrap, network;
const presence = new (require("./discord.cjs").DiscordPresence)();
const miniBounds = new WeakMap();
app.setName("Поле");
if (process.env.POLE_USER_DATA)
  app.setPath("userData", process.env.POLE_USER_DATA);
if (!app.requestSingleInstanceLock()) app.quit();
app.on("second-instance", () => {
  const win = BrowserWindow.getAllWindows()[0];
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});
async function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 390,
    minHeight: 650,
    backgroundColor: "#111212",
    icon: path.join(__dirname, "../dist/icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (new URL(url).origin !== bootstrap.serverUrl) {
      event.preventDefault();
      if (/^https?:\/\//.test(url)) shell.openExternal(url);
    }
  });
  await win.loadURL(bootstrap.serverUrl);
}
app
  .whenReady()
  .then(async () => {
    const toolsDir = app.isPackaged
      ? path.join(process.resourcesPath, "tools")
      : path.join(
          __dirname,
          "../vendor",
          process.platform === "win32" ? "win" : "linux",
        );
    for (const [variable, name] of [
      ["YTDLP_BIN", "yt-dlp"],
      ["FFMPEG_BIN", "ffmpeg"],
    ]) {
      const binary = path.join(
        toolsDir,
        name + (process.platform === "win32" ? ".exe" : ""),
      );
      try {
        await fs.access(binary);
        if (!process.env[variable]) process.env[variable] = binary;
      } catch {}
    }
    const trusted = (event) => {
      if (
        !bootstrap ||
        event.senderFrame !== event.sender.mainFrame ||
        new URL(event.senderFrame.url).origin !== bootstrap.serverUrl
      )
        throw Error("Недопустимый источник запроса");
    };
    ipcMain.handle("pole:presence", async (event, data) => {
      trusted(event);
      if (
        !data ||
        typeof data !== "object" ||
        JSON.stringify(data).length > 10000
      )
        throw Error("Некорректный статус");
      try {
        return await presence.update(data);
      } catch (e) {
        return { connected: false, error: e.message };
      }
    });
    ipcMain.handle("pole:mini-status", (event) => {
      trusted(event);
      return miniBounds.has(BrowserWindow.fromWebContents(event.sender));
    });
    ipcMain.handle("pole:mini", (event) => {
      trusted(event);
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win) return;
      const bounds = miniBounds.get(win);
      if (bounds) {
        win.setMinimumSize(390, 650);
        win.setBounds(bounds);
        win.setAlwaysOnTop(false);
        miniBounds.delete(win);
        win.webContents.send("pole:mini-state", false);
      } else {
        miniBounds.set(win, win.getBounds());
        win.setMinimumSize(360, 200);
        win.setSize(420, 240);
        win.setAlwaysOnTop(true);
        win.webContents.send("pole:mini-state", true);
      }
    });
    const { createApp } = await import("../server/app.mjs");
    const directory = path.join(app.getPath("userData"), "server");
    await fs.mkdir(directory, { recursive: true });
    const tokenFile = path.join(directory, "access-token");
    let token;
    try {
      token = (await fs.readFile(tokenFile, "utf8")).trim();
    } catch {
      token = randomBytes(32).toString("hex");
      await fs.writeFile(tokenFile, token, { mode: 0o600 });
    }
    const backend = await createApp({
      directory,
      token,
      staticDir: path.join(__dirname, "../dist"),
    });
    const { createNetworkHost } = await import("../server/network.mjs");
    network = createNetworkHost(backend);
    ipcMain.handle("pole:network", async (event, enabled) => {
      if (
        !bootstrap ||
        event.senderFrame?.url?.split("/").slice(0, 3).join("/") !==
          bootstrap.serverUrl
      )
        throw new Error("Недопустимый источник запроса");
      if (enabled === undefined) return network.status();
      if (typeof enabled !== "boolean")
        throw new Error("Некорректное состояние");
      return network.setEnabled(enabled);
    });
    server = backend.listen(47832, "127.0.0.1", async () => {
      bootstrap = {
        serverUrl: `http://127.0.0.1:${server.address().port}`,
        token,
      };
      ipcMain.handle("pole:bootstrap", () => bootstrap);
      Menu.setApplicationMenu(
        Menu.buildFromTemplate([
          {
            label: "Поле",
            submenu: [
              { role: "about" },
              { type: "separator" },
              { role: "quit" },
            ],
          },
          {
            label: "Правка",
            submenu: [
              { role: "undo" },
              { role: "redo" },
              { type: "separator" },
              { role: "cut" },
              { role: "copy" },
              { role: "paste" },
              { role: "selectAll" },
            ],
          },
          {
            label: "Вид",
            submenu: [
              { role: "reload" },
              { role: "togglefullscreen" },
              { role: "toggleDevTools" },
            ],
          },
        ]),
      );
      await createWindow();
    });
    server.on("error", (error) => {
      require("electron").dialog.showErrorBox(
        "Не удалось запустить Поле",
        error.code === "EADDRINUSE"
          ? "Порт 47832 занят. Закрой другой экземпляр сервера Поля и запусти приложение снова."
          : error.message,
      );
      app.quit();
    });
  })
  .catch((error) => {
    require("electron").dialog.showErrorBox("Ошибка запуска", error.message);
    app.quit();
  });
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0 && bootstrap) createWindow();
});
app.on("before-quit", () => {
  server?.close();
  network?.setEnabled(false);
});

app.on("before-quit", () => presence.disconnect());
