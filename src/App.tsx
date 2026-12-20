const Moments = lazy(() =>
  import("./components/Moments").then((m) => ({ default: m.Moments })),
);
const PlaylistTools = lazy(() =>
  import("./components/PlaylistTools").then((m) => ({
    default: m.PlaylistTools,
  })),
);
import { useAppearance } from "./core/appearance";
import { useIntegrationPlayback } from "./core/integrations";
const Studio = lazy(() =>
  import("./components/Studio").then((m) => ({ default: m.Studio })),
);
import { useShallow } from "zustand/react/shallow";
import { Mark } from "./components/Mark";
import { demoTracks, samples } from "./core/sampler";
import { Home, RecordShelf } from "./components/Home";
const ListeningRoom = lazy(() =>
  import("./components/ListeningRoom").then((m) => ({
    default: m.ListeningRoom,
  })),
);
const ExploreLab = lazy(() =>
  import("./components/ExploreLab").then((m) => ({ default: m.ExploreLab })),
);
const Recognize = lazy(() =>
  import("./components/Recognize").then((m) => ({ default: m.Recognize })),
);
import { recognitionNative } from "./core/recognition";
import { Capacitor } from "@capacitor/core";
import { App as NativeApp } from "@capacitor/app";
const CollectionLab = lazy(() =>
  import("./components/CollectionLab").then((m) => ({
    default: m.CollectionLab,
  })),
);
import { queryCollection } from "./core/collection";
import { localizeError, tr } from "./core/i18n";
import { useLocale, getLocale } from "./core/i18n";
const PlaylistImport = lazy(() =>
  import("./components/PlaylistImport").then((m) => ({
    default: m.PlaylistImport,
  })),
);
const Recap = lazy(() =>
  import("./components/Recap").then((m) => ({ default: m.Recap })),
);
import { Discovery } from "./components/Discovery";
import { SearchCache } from "./core/search-cache";
import { usePlaylistRefresh } from "./core/playlist-refresh";
import { fetchPlaylist, saveImportedPlaylist } from "./core/playlist-import";
import { useMaterialTheme } from "./core/material-theme";
import { handleBack } from "./core/back-navigation";
import { hasBuiltInCatalog } from "./core/catalog";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  House,
  Search,
  Library,
  Heart,
  Download,
  Plus,
  Settings as SettingsIcon,
  ArrowUpRight,
  ArrowRight,
  Play,
  Music2,
  AudioLines,
  Link as LinkIcon,
  Upload,
  FolderOpen,
  X,
  Check,
  RefreshCw,
  Disc3,
  Users,
  ChevronLeft,
  ListMusic,
  WifiOff,
  Pencil,
  Trash2,
  LoaderCircle,
  Sparkles,
  SlidersHorizontal,
} from "lucide-react";
import { db, createPlaylist, deleteTrack, saveTrack } from "./core/db";
import {
  type Track,
  type Playlist,
  formatCount,
  normalizeProviderUrl,
  sourceNames,
} from "./core/model";
import { importFiles } from "./core/import";
import {
  playQueue,
  usePlayer,
  togglePlay,
  next,
  previous,
  seek,
  removeTrackFromQueue,
  applyEqualizer,
  restoreNativePlayer,
} from "./core/player";
import { useSettings } from "./core/settings";
import {
  searchRemote,
  warmTrack,
  resolveLink,
  downloadTrack,
} from "./core/api";
import { useUI, task, notify, report } from "./core/ui";
import { Cover, Modal, Empty, Spinner, LibraryMenu } from "./components/common";
import { TrackList, type TrackAction } from "./components/TrackList";
import { Player } from "./components/Player";
import { useAutoSync } from "./core/auto-sync";
const Settings = lazy(() =>
  import("./components/Settings").then((m) => ({ default: m.Settings })),
);
const Equalizer = lazy(() =>
  import("./components/Settings").then((m) => ({ default: m.Equalizer })),
);
type View =
  | "studio"
  | "room"
  | "explore"
  | "collection"
  | "home"
  | "search"
  | "library"
  | "favorites"
  | "offline"
  | "settings"
  | "recap"
  | `playlist:${string}`;
type Dialog =
  | {
      type: "create";
      track?: Track;
    }
  | {
      type: "link";
    }
  | {
      type: "playlist" | "edit" | "delete";
      track: Track;
    }
  | {
      type: "rename";
      playlist: Playlist;
    }
  | {
      type: "deletePlaylist";
      playlist: Playlist;
    }
  | {
      type: "eq";
    }
  | {
      type: "importPlaylist";
    }
  | null;
export default function App() {
  useLocale();
  const [momentTracks, setMomentTracks] = useState<Track[] | null>(null);
  const [playlistTools, setPlaylistTools] = useState(false);
  const [playlistFolder, setPlaylistFolder] = useState<string | null>(null);
  const [recognizing, setRecognizing] = useState(false);
  const [recognizeFromTile, setRecognizeFromTile] = useState(0);
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const openRecognition = () => {
      setRecognizeFromTile((value) => value + 1);
      setRecognizing(true);
    };
    const tile = recognitionNative.addListener("recognize", openRecognition);
    const check = () =>
      recognitionNative
        .launchAction()
        .then((r) => {
          if (r.recognize) openRecognition();
        })
        .catch(() => {});
    void check();
    const listener = NativeApp.addListener("appStateChange", (s) => {
      if (s.isActive) void check();
    });
    return () => {
      void listener.then((l) => l.remove());
      void tile.then((l) => l.remove());
    };
  }, []);
  useAutoSync();
  usePlaylistRefresh();
  useMaterialTheme();
  useAppearance();
  useIntegrationPlayback();
  const [studioTab, setStudioTab] = useState(() =>
    new URLSearchParams(location.search).get("tool") === "voice"
      ? "voice"
      : "wave",
  );
  useEffect(() => {
    const open = (event: Event) => {
      setStudioTab((event as CustomEvent).detail || "wave");
      setViewValue("studio");
    };
    window.addEventListener("pole:tool", open);
    const mini = (
      window as unknown as {
        poleDesktop?: { onMini?: (fn: (value: boolean) => void) => () => void };
      }
    ).poleDesktop?.onMini?.((value) => {
      document.documentElement.dataset.mini = String(value);
    });
    return () => {
      window.removeEventListener("pole:tool", open);
      mini?.();
    };
  }, []);
  const [view, setViewValue] = useState<View>(
    location.hash.startsWith("#room=")
      ? "room"
      : [
            "studio",
            "home",
            "search",
            "library",
            "offline",
            "settings",
            "room",
            "recap",
          ].includes(new URLSearchParams(location.search).get("view") || "")
        ? (new URLSearchParams(location.search).get("view") as View)
        : "home",
  );
  const [query, setQuery] = useState("");
  const [source, setSource] = useState<
    "library" | "youtube" | "soundcloud" | "all"
  >(() =>
    hasBuiltInCatalog() || useSettings.getState().serverUrl
      ? "youtube"
      : "library",
  );
  const [results, setResults] = useState<Track[]>([]);
  const momentResults = useRef(results);
  momentResults.current = results;
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [name, setName] = useState("");
  const [link, setLink] = useState("");
  const [linkBusy, setLinkBusy] = useState(false);
  const [importing, setImporting] = useState("");
  const [sort, setSort] = useState("recent");
  const [tab, setTab] = useState<"tracks" | "albums" | "artists" | "playlists">(
    "tracks",
  );
  const [group, setGroup] = useState<{
    kind: "album" | "artist";
    value: string;
  } | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [dragging, setDragging] = useState(false);
  const [edit, setEdit] = useState({
    title: "",
    artist: "",
    album: "",
    genre: "",
  });
  const fileInput = useRef<HTMLInputElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const searchVersion = useRef(0);
  const searchCache = useRef(new SearchCache());
  const prefs = useSettings(
    useShallow((s) => ({
      theme: s.theme,
      serverUrl: s.serverUrl,
      eqEnabled: s.eqEnabled,
      normalize: s.normalize,
      set: s.set,
    })),
  );
  const toast = useUI();
  const allTracks = useLiveQuery(() => db.tracks.toArray(), []) || [];
  const tracks = useMemo(
    () => allTracks.filter((t) => !t.deleted),
    [allTracks],
  );
  const playlists = (useLiveQuery(() => db.playlists.toArray(), []) || [])
    .filter((p) => !p.deleted)
    .sort((a, b) => b.updatedAt - a.updatedAt);
  const offlineIds = new Set(
    useLiveQuery(() => db.media.toCollection().primaryKeys(), []) || [],
  );
  const history =
    useLiveQuery(
      () => db.history.orderBy("playedAt").reverse().limit(2000).toArray(),
      [],
    ) || [];
  const recent = [...new Set(history.map((h) => h.trackId))]
    .map((id) => tracks.find((t) => t.id === id))
    .filter((t): t is Track => !!t)
    .slice(0, 6);
  const likes = tracks.filter((t) => t.liked);
  const scrollPositions = useRef(new Map<string, number>());
  const previousView = useRef(view);
  useEffect(() => {
    const previous = previousView.current;
    void previous;
    previousView.current = view;
    const frame = requestAnimationFrame(() =>
      window.scrollTo({
        top: scrollPositions.current.get(view) || 0,
        behavior: "instant",
      }),
    );
    return () => cancelAnimationFrame(frame);
  }, [view]);
  const setView = (v: View) => {
    scrollPositions.current.set(view, window.scrollY);
    setViewValue(v);
  };
  const nav = (v: View) => {
    setView(v);
    setGroup(null);
  };
  const navigateBack = useRef(() => {});
  navigateBack.current = () => {
    if (handleBack()) return;
    if (group) setGroup(null);
    else if (view === "home") void NativeApp.minimizeApp();
    else if (
      ["favorites", "offline", "collection", "recap", "room"].includes(view) ||
      view.startsWith("playlist:")
    )
      nav("library");
    else if (view === "explore") nav("search");
    else nav("home");
  };
  useEffect(() => {
    if (Capacitor.getPlatform() !== "android") return;
    const listener = NativeApp.addListener("backButton", () =>
      navigateBack.current(),
    );
    return () => {
      void listener.then((l) => l.remove());
    };
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = prefs.theme;
  }, [prefs.theme]);
  useEffect(() => {
    const handler = () => setOnline(navigator.onLine);
    window.addEventListener("online", handler);
    window.addEventListener("offline", handler);
    return () => {
      window.removeEventListener("online", handler);
      window.removeEventListener("offline", handler);
    };
  }, []);
  useEffect(() => {
    const keyboard = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (
        el.matches("input,textarea,select") ||
        el.isContentEditable ||
        document.querySelector('[role="dialog"]')
      )
        return;
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === "Space") {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("pole:tool", { detail: "voice" }));
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setView("search");
        searchInput.current?.focus();
        return;
      }
      if (e.key.toLowerCase() === "m" && !e.ctrlKey && !e.metaKey) {
        const tracks = momentResults.current.length
          ? momentResults.current
          : usePlayer.getState().queue;
        if (tracks.length) setMomentTracks(tracks);
        return;
      }
      if (e.key.toLowerCase() === "l" && !e.ctrlKey && !e.metaKey) {
        window.dispatchEvent(new Event("pole:lyrics"));
        return;
      }
      if (e.key === " ") {
        e.preventDefault();
        task(togglePlay);
      }
      if (e.key === "/") {
        e.preventDefault();
        setView("search");
        searchInput.current?.focus();
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        e.ctrlKey ? task(next) : seek(usePlayer.getState().position + 10);
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        e.ctrlKey ? task(previous) : seek(usePlayer.getState().position - 10);
      }
      if (e.key === "Escape")
        usePlayer.getState().set({ queueOpen: false, expanded: false });
    };
    document.addEventListener("keydown", keyboard);
    return () => document.removeEventListener("keydown", keyboard);
  }, []);
  useEffect(() => {
    const desktop = (
      window as unknown as {
        poleDesktop?: {
          bootstrap: () => Promise<{
            serverUrl: string;
            token: string;
          }>;
        };
      }
    ).poleDesktop;
    if (desktop)
      desktop
        .bootstrap()
        .then((b) => {
          const s = useSettings.getState();
          if (!s.serverUrl || s.token === b.token) s.set(b);
        })
        .catch(report);
  }, []);
  useEffect(() => {
    if (prefs.eqEnabled || prefs.normalize) task(applyEqualizer);
    task(restoreNativePlayer);
  }, []);
  useEffect(() => {
    abort.current?.abort();
    searchVersion.current++;
    setSearching(false);
    setSearched(false);
    setResults([]);
    setSearchError("");
    if (source !== "library" && query.trim().length >= 2)
      void doSearch(query, source);
    // Changing the source repeats the current query; typing alone does not submit it.
  }, [source]);
  const open = (d: Dialog) => {
    setDialog(d);
    if (d?.type === "create") setName("");
    if (d?.type === "rename") setName(d.playlist.name);
    if (d?.type === "link") setLink("");
    if (d?.type === "edit")
      setEdit({
        title: d.track.title,
        artist: d.track.artist,
        album: d.track.album,
        genre: d.track.genre,
      });
  };
  const onAction: TrackAction = (type, track) => open({ type, track });
  async function doImport(files: File[]) {
    if (importing) return;
    setImporting(tr("Читаем музыку\u2026"));
    try {
      const result = await importFiles(files, (done, total) =>
        setImporting(tr("Импорт: {0} из {1}", { "0": done, "1": total })),
      );
      notify(
        tr("Добавлено: {0}{1}", {
          "0": result.added,
          "1": result.skipped
            ? tr(" \u00B7 Уже в библиотеке: {0}", { "0": result.skipped })
            : "",
        }),
      );
      if (result.errors.length)
        report(new Error(result.errors.slice(0, 3).join("\n")));
      prefs.set({ onboarded: true });
      if (result.added) nav("library");
    } catch (e) {
      report(e);
    } finally {
      setImporting("");
    }
  }
  async function doSearch(text = query, provider = source) {
    setView("search");
    setQuery(text);
    if (provider === "library") return;
    if (text.trim().length < 2) {
      setSearchError(tr("Введи хотя бы два символа"));
      return;
    }
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    const version = ++searchVersion.current;
    const cached = searchCache.current.get(text, provider);
    if (cached) {
      setResults(cached);
      for (const track of cached.slice(0, 2)) void warmTrack(track);
      setSearching(false);
      setSearched(true);
      setSearchError("");
      return;
    }
    setSearching(true);
    setSearched(true);
    setSearchError("");
    setResults([]);
    try {
      let data: Track[];
      if (provider === "all") {
        const found = await Promise.allSettled(
          (["youtube", "soundcloud"] as const).map((p) =>
            searchRemote(text.trim(), p, controller.signal),
          ),
        );
        if (found.every((r) => r.status === "rejected"))
          throw Error(tr("Источники не ответили. Попробуй ещё раз."));
        data = found.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
      } else
        data = await searchRemote(text.trim(), provider, controller.signal);
      searchCache.current.put(text, provider, data);
      if (version === searchVersion.current) {
        setResults(data);
        for (const track of data.slice(0, 2)) void warmTrack(track);
      }
    } catch (e) {
      if (version === searchVersion.current && !controller.signal.aborted)
        setSearchError(e instanceof Error ? e.message : tr("Поиск недоступен"));
    } finally {
      if (version === searchVersion.current) setSearching(false);
    }
  }
  let list = tracks;
  if (view === "favorites") list = likes;
  if (view === "offline") list = tracks.filter((t) => offlineIds.has(t.id));
  let playlist: Playlist | undefined;
  if (view.startsWith("playlist:")) {
    playlist = playlists.find((p) => p.id === view.slice(9));
    list =
      playlist?.trackIds
        .map((id) => tracks.find((t) => t.id === id))
        .filter((t): t is Track => !!t) || [];
  }
  if (group)
    list = list.filter((t) =>
      group.kind === "album"
        ? t.album === group.value
        : t.artist === group.value,
    );
  if (query && view === "search" && source === "library") {
    list = queryCollection(list, history, query);
  }
  if (!playlist)
    list = [...list].sort(
      sort === "title"
        ? (a, b) => a.title.localeCompare(b.title, getLocale())
        : sort === "artist"
          ? (a, b) => a.artist.localeCompare(b.artist, getLocale())
          : (a, b) => b.addedAt - a.addedAt,
    );
  const sampleResults = samples
    .filter((s) =>
      query
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .every((q) =>
          [s.track.genre, s.track.title, s.track.artist, s.mood, s.tags]
            .join(" ")
            .toLowerCase()
            .includes(q),
        ),
    )
    .map((s) => s.track);
  const title =
    view === "library"
      ? tr("Моя музыка")
      : view === "favorites"
        ? tr("Любимые треки")
        : view === "offline"
          ? tr("Без интернета")
          : playlist?.name || tr("Плейлист");
  const addButton = (
    <button
      className="primary-button"
      onClick={() => fileInput.current?.click()}
    >
      <Plus size={17} />
      {tr("Добавить музыку")}
    </button>
  );
  return (
    <div
      className={`app ${dragging ? "dragging" : ""}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node))
          setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (e.dataTransfer.files.length) doImport([...e.dataTransfer.files]);
      }}
    >
      <a className="skip-link" href="#main">
        {tr("К содержимому")}
      </a>
      <aside className="sidebar">
        <button
          className="brand"
          onClick={() => nav("home")}
          aria-label={tr("Поле \u2014 главная")}
        >
          <span className="brand-mark">
            <Mark />
          </span>
          <span>{tr("поле")}</span>
        </button>
        <span className="sidebar-caption">{tr("ПРОСТРАНСТВО ДЛЯ МУЗЫКИ")}</span>
        <nav className="main-nav" aria-label={tr("Основная навигация")}>
          {(
            [
              { id: "home", label: tr("Главная"), icon: House },
              { id: "search", label: tr("Поиск"), icon: Search },
              { id: "library", label: tr("Моя музыка"), icon: Library },
              { id: "favorites", label: tr("Избранное"), icon: Heart },
              { id: "studio", label: tr("Студия"), icon: AudioLines },
              { id: "room", label: tr("Слушаем вместе"), icon: Users },
            ] as const
          ).map((n) => (
            <button
              key={n.id}
              className={
                view === n.id ||
                (n.id === "library" &&
                  ["offline", "collection", "recap"].includes(view)) ||
                (n.id === "library" && view.startsWith("playlist:")) ||
                (n.id === "search" && view === "explore")
                  ? "active"
                  : ""
              }
              onClick={() => nav(n.id)}
            >
              <n.icon size={20} />
              <span>{n.label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-section">
          <span>{tr("МОИ ПЛЕЙЛИСТЫ")}</span>
          <button
            className="icon-button"
            aria-label={tr("Создать плейлист")}
            onClick={() => open({ type: "create" })}
          >
            <Plus size={18} />
          </button>
        </div>
        <div className="sidebar-playlists">
          {playlists.length ? (
            playlists.map((p) => (
              <button
                key={p.id}
                className={view === `playlist:${p.id}` ? "active" : ""}
                onClick={() => nav(`playlist:${p.id}`)}
              >
                <span className="playlist-mini">
                  <ListMusic size={17} />
                </span>
                <span>
                  {p.name}
                  <small>{formatCount(p.trackIds.length)}</small>
                </span>
              </button>
            ))
          ) : (
            <button
              className="create-hint"
              onClick={() => open({ type: "create" })}
            >
              {tr("Для дороги, вечера")}
              <br />
              {tr("или чего-то своего.")}
              <span>
                {tr("Создать первый ")}
                <Plus size={13} />
              </span>
            </button>
          )}
        </div>
        <div className="sidebar-bottom">
          <div className="personal-label">
            <span className="personal-avatar">{tr("Я")}</span>
            <span>
              {tr("Личное пространство")}
              <small>{tr("Без лишнего шума")}</small>
            </span>
          </div>
          <button
            className={`settings-link ${view === "settings" ? "active" : ""}`}
            onClick={() => nav("settings")}
          >
            <SettingsIcon size={19} />
            {tr("Настройки")}
            <span
              className={`status-dot ${prefs.serverUrl ? "connected" : ""}`}
            />
          </button>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <form
            className="global-search"
            onSubmit={(e) => {
              e.preventDefault();
              doSearch();
              if (matchMedia("(max-width: 760px)").matches)
                searchInput.current?.blur();
            }}
          >
            <Search size={19} />
            <input
              ref={searchInput}
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              aria-label={tr("Поиск музыки")}
              placeholder={tr("Поиск музыки")}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setView("search");
              }}
            />
            <button
              type="button"
              className="icon-button recognize-search"
              aria-label={tr("Узнать музыку")}
              onClick={() => setRecognizing(true)}
            >
              <AudioLines size={21} />
            </button>
            {query && (
              <button
                type="button"
                className="icon-button"
                aria-label={tr("Очистить поиск")}
                onClick={() => {
                  abort.current?.abort();
                  searchVersion.current++;
                  setSearching(false);
                  setSearchError("");
                  setQuery("");
                  setResults([]);
                  setSearched(false);
                }}
              >
                <X size={15} />
              </button>
            )}
          </form>
          <div className="topbar-actions">
            <button
              className="icon-button"
              aria-label={tr("Настройки")}
              onClick={() => nav("settings")}
            >
              <SettingsIcon size={22} />
            </button>
          </div>
        </header>
        {!online && (
          <div className="offline-banner">
            <WifiOff size={15} />
            {tr("Ты офлайн. Сохранённая музыка остаётся с тобой.")}
          </div>
        )}
        <main id="main" className="main-content">
          <div className="page-content" key={view}>
            <Suspense fallback={<Spinner />}>
              {[
                "studio",
                "room",
                "explore",
                "collection",
                "favorites",
                "offline",
              ].includes(view) && (
                <button
                  className="text-button page-back"
                  onClick={() => nav(view === "explore" ? "search" : "library")}
                >
                  <ChevronLeft size={18} />
                  {view === "explore" ? tr("Поиск") : tr("Моя музыка")}
                </button>
              )}
              {recognizing && (
                <Recognize
                  autoStart={recognizeFromTile}
                  onClose={() => {
                    setRecognizing(false);
                    setRecognizeFromTile(0);
                  }}
                  onAction={onAction}
                />
              )}
              {view === "home" && (
                <Home
                  tracks={tracks}
                  history={history}
                  recent={recent}
                  onSearch={() => nav("search")}
                  onStudio={() => nav("studio")}
                  onImport={() => fileInput.current?.click()}
                />
              )}
              {view === "recap" && (
                <>
                  <button
                    className="text-button"
                    onClick={() => nav("library")}
                  >
                    <ChevronLeft size={18} />
                    {tr("Моя музыка")}
                  </button>
                  <Recap />
                </>
              )}
              {view === "room" && <ListeningRoom />}
              {view === "explore" && <ExploreLab onAction={onAction} />}
              {view === "collection" && <CollectionLab onAction={onAction} />}
              {view === "search" && (
                <>
                  <div className="search-heading">
                    <h1>{tr("Поиск")}</h1>
                    <button
                      className="text-button"
                      onClick={() => nav("explore")}
                    >
                      {tr("Открытия")}
                      <Sparkles size={17} />
                    </button>
                  </div>
                  <div className="search-controls">
                    <div className="tabs">
                      {(
                        ["library", "all", "youtube", "soundcloud"] as const
                      ).map((v) => (
                        <button
                          key={v}
                          className={source === v ? "active" : ""}
                          onClick={() => setSource(v)}
                        >
                          {v === "library"
                            ? tr("Моя музыка")
                            : v === "all"
                              ? tr("Все источники")
                              : sourceNames[v]}
                        </button>
                      ))}
                    </div>
                    <button
                      className="primary-button"
                      disabled={searching || query.trim().length < 2}
                      onClick={() => doSearch()}
                    >
                      <Search size={17} />
                      {tr("Найти")}
                    </button>
                  </div>
                  {!hasBuiltInCatalog() &&
                    !prefs.serverUrl &&
                    source !== "library" &&
                    !searching &&
                    !searchError && (
                      <div className="connect-source">
                        <span>
                          {tr(
                            "Поиск недоступен. Подключи обработчик в настройках или добавь музыку в библиотеку.",
                          )}
                        </span>
                        <button
                          className="text-button"
                          onClick={() => nav("settings")}
                        >
                          {tr("Настройки")}
                        </button>
                      </div>
                    )}
                  {searching ? (
                    <div className="search-loading">
                      <Spinner
                        label={tr("Ищем в {0}\u2026", {
                          "0": source === "youtube" ? "YouTube" : "SoundCloud",
                        })}
                      />
                      <p>{tr("Иногда источнику нужно немного времени.")}</p>
                      <button
                        className="text-button"
                        onClick={() => {
                          abort.current?.abort();
                          searchVersion.current++;
                          setSearching(false);
                        }}
                      >
                        {tr("Отменить")}
                      </button>
                    </div>
                  ) : searchError ? (
                    <div className="search-error" role="status">
                      <p>{localizeError(searchError)}</p>
                      {(hasBuiltInCatalog() || prefs.serverUrl) && (
                        <button
                          className="secondary-button"
                          onClick={() => doSearch()}
                        >
                          {tr("Найти треки")}
                        </button>
                      )}
                    </div>
                  ) : source === "library" &&
                    !list.length &&
                    sampleResults.length ? (
                    <>
                      <section className="demo-search">
                        <h2>{tr("Демоколлекция")}</h2>
                        <RecordShelf items={sampleResults} />
                      </section>
                      {!query && (
                        <Discovery
                          onSearch={(text) => {
                            setQuery(text);
                            setSource("youtube");
                          }}
                        />
                      )}
                    </>
                  ) : source === "library" ? (
                    <TrackList
                      tracks={list}
                      onAction={onAction}
                      emptyText={
                        query
                          ? tr("Ничего не нашлось. Попробуй другое название.")
                          : tr("Добавь музыку или выбери YouTube / SoundCloud.")
                      }
                    />
                  ) : results.length ? (
                    <>
                      <div className="results-meta">
                        {tr("Найдено: ")}
                        {results.length}
                        <span>
                          {tr("Источник: ")}
                          {source === "all"
                            ? tr("Все источники")
                            : sourceNames[source]}
                        </span>
                      </div>
                      <TrackList tracks={results} onAction={onAction} />
                    </>
                  ) : searched ? (
                    <Empty
                      icon={<Search />}
                      title={
                        searched
                          ? tr("Пока ничего не нашлось")
                          : tr("Как звучит твоё настроение?")
                      }
                    >
                      {searched
                        ? tr("Попробуй другой запрос или источник.")
                        : tr(
                            "Введи название трека, исполнителя или жанра в строке сверху.",
                          )}
                    </Empty>
                  ) : (
                    <>
                      {!hasBuiltInCatalog() && !prefs.serverUrl && (
                        <section className="demo-search">
                          <h2>{tr("Демоколлекция")}</h2>
                          <RecordShelf items={demoTracks} />
                        </section>
                      )}
                      <Discovery onSearch={(text) => doSearch(text)} />
                    </>
                  )}
                </>
              )}
              {playlist?.external && (
                <div className="playlist-import-tools">
                  <span className="badge">
                    {tr("Из ")}
                    {playlist.external.source}
                  </span>
                  <button
                    className="secondary-button"
                    disabled={syncing}
                    onClick={() =>
                      task(async () => {
                        setSyncing(true);
                        try {
                          const p = await fetchPlaylist(playlist.external!.url);
                          await saveImportedPlaylist(
                            p,
                            playlist.external!.autoRefresh,
                            playlist.id,
                          );
                          notify(tr("Новые треки добавлены"));
                        } finally {
                          setSyncing(false);
                        }
                      })
                    }
                  >
                    <RefreshCw size={16} />
                    {tr("Обновить из источника")}
                  </button>
                  <label className="check-label">
                    <input
                      type="checkbox"
                      checked={playlist.external.autoRefresh}
                      onChange={(e) =>
                        task(() =>
                          db.playlists
                            .update(playlist.id, {
                              external: {
                                ...playlist.external!,
                                autoRefresh: e.target.checked,
                              },
                              updatedAt: Date.now(),
                            })
                            .then(() => {}),
                        )
                      }
                    />
                    {tr("Проверять автоматически")}
                  </label>
                  <span className="subtle">
                    {tr("Обновление добавляет новые треки, не удаляя твои.")}
                  </span>
                </div>
              )}
              {["library", "favorites", "offline"].includes(view) ||
              view.startsWith("playlist:") ? (
                <>
                  {group && (
                    <button
                      className="text-button back-link"
                      onClick={() => setGroup(null)}
                    >
                      <ChevronLeft size={16} />
                      {tr("Назад в медиатеку")}
                    </button>
                  )}
                  <div
                    className={`collection-heading ${view === "library" && !group ? "library-heading" : ""} ${view === "favorites" ? "favorites-heading" : ""}`}
                  >
                    <div
                      className={`collection-icon ${view === "favorites" ? "liked-icon" : ""}`}
                    >
                      {view === "favorites" ? (
                        <Heart size={50} fill="currentColor" />
                      ) : view === "offline" ? (
                        <Download size={50} />
                      ) : playlist ? (
                        playlist.artwork ? (
                          <img
                            src={playlist.artwork}
                            alt={tr("Обложка плейлиста")}
                            style={{
                              width: 120,
                              height: 120,
                              objectFit: "cover",
                              borderRadius: 18,
                            }}
                          />
                        ) : (
                          <ListMusic size={50} />
                        )
                      ) : group ? (
                        <Cover track={list[0]} size={120} />
                      ) : (
                        <Library size={50} />
                      )}
                    </div>
                    <div>
                      <span className="eyebrow">
                        {playlist
                          ? tr("ТВОЙ ПЛЕЙЛИСТ")
                          : group
                            ? group.kind === "album"
                              ? tr("АЛЬБОМ")
                              : tr("ИСПОЛНИТЕЛЬ")
                            : tr("ТВОЯ КОЛЛЕКЦИЯ")}
                      </span>
                      <h1>{group?.value || title}</h1>
                      <p>
                        {formatCount(list.length)}
                        {list.length > 0 &&
                          tr(" \u00B7 {0} мин", {
                            "0": Math.round(
                              list.reduce((n, t) => n + t.duration, 0) / 60,
                            ),
                          })}
                        {view === "offline" &&
                          tr(" \u00B7 сохранено на этом устройстве")}
                      </p>
                    </div>
                    {view === "library" && !group && (
                      <LibraryMenu>
                        <div className="action-list">
                          <button onClick={() => nav("studio")}>
                            {tr("Твоё пространство")}
                          </button>
                          <button onClick={() => nav("collection")}>
                            {tr("Моя коллекция")}
                          </button>
                          <button onClick={() => nav("room")}>
                            {tr("Слушаем вместе")}
                          </button>
                          <button onClick={() => nav("recap")}>
                            {tr("Моё Поле")}
                          </button>
                          <button
                            onClick={() => open({ type: "importPlaylist" })}
                          >
                            {tr("Импорт плейлиста")}
                          </button>
                          <button onClick={() => open({ type: "link" })}>
                            {tr("Добавить по ссылке")}
                          </button>
                          <button onClick={() => fileInput.current?.click()}>
                            {tr("Выбрать файлы")}
                          </button>
                        </div>
                      </LibraryMenu>
                    )}
                  </div>
                  {view === "library" && !group && (
                    <div className="library-hub">
                      <div className="library-filters">
                        <button onClick={() => nav("favorites")}>
                          <Heart size={17} />
                          {tr("Любимое")}
                        </button>
                        <button onClick={() => nav("offline")}>
                          <Download size={17} />
                          {tr("Без интернета")}
                        </button>
                        <button onClick={() => nav("collection")}>
                          <ListMusic size={17} />
                          {tr("Послушать позже")}
                        </button>
                      </div>
                    </div>
                  )}
                  <div
                    className={`collection-toolbar ${view === "library" && !group ? "library-toolbar" : ""}`}
                  >
                    <div className="button-row">
                      <button
                        className="round-play"
                        aria-label={tr("Слушать {0}", {
                          "0": group?.value || title,
                        })}
                        disabled={!list.length}
                        onClick={() => task(() => playQueue(list))}
                      >
                        <Play fill="currentColor" size={23} />
                      </button>
                      {view === "library" && !group && (
                        <div className="tabs compact">
                          {(
                            [
                              { v: "tracks", label: tr("Треки"), icon: Music2 },
                              {
                                v: "albums",
                                label: tr("Альбомы"),
                                icon: Disc3,
                              },
                              {
                                v: "artists",
                                label: tr("Исполнители"),
                                icon: Users,
                              },
                              {
                                v: "playlists",
                                label: tr("Плейлисты"),
                                icon: ListMusic,
                              },
                            ] as const
                          ).map((t) => (
                            <button
                              key={t.v}
                              className={tab === t.v ? "active" : ""}
                              onClick={() => setTab(t.v)}
                            >
                              <t.icon size={15} />
                              {t.label}
                            </button>
                          ))}
                        </div>
                      )}
                      {playlist && (
                        <>
                          <button
                            className="icon-button"
                            aria-label={tr("Инструменты плейлиста")}
                            onClick={() => setPlaylistTools(true)}
                          >
                            <SlidersHorizontal size={18} />
                          </button>
                          <button
                            className="icon-button"
                            aria-label={tr("Переименовать плейлист")}
                            onClick={() =>
                              open({ type: "rename", playlist: playlist! })
                            }
                          >
                            <Pencil size={18} />
                          </button>
                          <button
                            className="icon-button"
                            aria-label={tr("Скачать плейлист")}
                            disabled={!!importing}
                            onClick={() =>
                              task(async () => {
                                let done = 0;
                                try {
                                  for (const t of list) {
                                    setImporting(
                                      tr("Офлайн: {0} из {1}", {
                                        "0": ++done,
                                        "1": list.length,
                                      }),
                                    );
                                    await downloadTrack(t);
                                  }
                                  notify(tr("Плейлист доступен офлайн"));
                                } finally {
                                  setImporting("");
                                }
                              })
                            }
                          >
                            <Download size={18} />
                          </button>
                          <button
                            className="icon-button"
                            aria-label={tr("Удалить плейлист")}
                            onClick={() =>
                              open({
                                type: "deletePlaylist",
                                playlist: playlist!,
                              })
                            }
                          >
                            <Trash2 size={18} />
                          </button>
                        </>
                      )}
                    </div>
                    {!playlist && (
                      <select
                        aria-label={tr("Сортировка треков")}
                        value={sort}
                        onChange={(e) => setSort(e.target.value)}
                      >
                        <option value="recent">
                          {tr("Недавно добавленные")}
                        </option>
                        <option value="title">{tr("По названию")}</option>
                        <option value="artist">{tr("По исполнителю")}</option>
                      </select>
                    )}
                  </div>
                  {view === "library" && tab === "playlists" && !group ? (
                    <>
                      <div className="section-heading">
                        <span className="subtle">
                          {tr("Коллекции под твоё настроение")}
                        </span>
                        <button
                          className="secondary-button"
                          onClick={() => open({ type: "create" })}
                        >
                          <Plus size={15} />
                          {tr("Создать плейлист")}
                        </button>
                      </div>
                      <div className="button-row">
                        <button
                          aria-pressed={playlistFolder === null}
                          onClick={() => setPlaylistFolder(null)}
                        >
                          {tr("Все")}
                        </button>
                        {[...new Set(playlists.map((p) => p.folder || ""))]
                          .sort()
                          .map((folder) => (
                            <button
                              key={folder}
                              aria-pressed={playlistFolder === folder}
                              onClick={() => setPlaylistFolder(folder)}
                            >
                              {folder || tr("Без папки")}
                            </button>
                          ))}
                      </div>
                      <div className="album-grid">
                        {playlists
                          .filter(
                            (p) =>
                              playlistFolder === null ||
                              (p.folder || "") === playlistFolder,
                          )
                          .map((p) => (
                            <button
                              className="album-card"
                              key={p.id}
                              onClick={() => nav(`playlist:${p.id}`)}
                            >
                              <Cover
                                track={{
                                  ...(tracks.find(
                                    (t) => t.id === p.trackIds[0],
                                  ) || { title: p.name, artist: p.name }),
                                  ...(p.artwork ? { artwork: p.artwork } : {}),
                                }}
                                size={180}
                              />
                              <strong>{p.name}</strong>
                              <small>{formatCount(p.trackIds.length)}</small>
                            </button>
                          ))}
                      </div>
                      {!playlists.length && (
                        <Empty
                          icon={<ListMusic />}
                          title={tr("Для каждого настроения")}
                        >
                          {tr(
                            "Создай первый плейлист и добавь в него любимые треки.",
                          )}
                        </Empty>
                      )}
                    </>
                  ) : !list.length ? (
                    <>
                      <Empty
                        icon={view === "favorites" ? <Heart /> : <Music2 />}
                        title={
                          query
                            ? tr("Ничего не нашлось")
                            : view === "favorites"
                              ? tr("Сохрани то, что откликается")
                              : view === "offline"
                                ? tr("Музыка с собой")
                                : playlist
                                  ? tr("У этого плейлиста всё впереди")
                                  : tr("Здесь будет твоя музыка")
                        }
                        action={
                          view === "library" ? (
                            addButton
                          ) : (
                            <button
                              className="secondary-button"
                              onClick={() => nav("library")}
                            >
                              {tr("Открыть медиатеку")}
                            </button>
                          )
                        }
                      >
                        {query
                          ? tr("Попробуй другой запрос.")
                          : view === "favorites"
                            ? tr(
                                "Нажми сердечко рядом с треком. Он появится здесь.",
                              )
                            : view === "offline"
                              ? tr(
                                  "Импортируй файлы или выбери \u00ABСохранить офлайн\u00BB в меню трека.",
                                )
                              : playlist
                                ? tr(
                                    "Добавь треки через меню рядом с их названием.",
                                  )
                                : tr(
                                    "Добавь свои файлы или найди музыку в подключённых источниках.",
                                  )}
                      </Empty>
                      {view === "library" && !query && (
                        <section className="demo-search">
                          <h2>{tr("Демоколлекция")}</h2>
                          <RecordShelf items={demoTracks} />
                        </section>
                      )}
                    </>
                  ) : view === "library" && tab !== "tracks" && !group ? (
                    <div className="album-grid">
                      {[
                        ...new Set(
                          list.map((t) =>
                            tab === "albums"
                              ? t.album || tr("Без альбома")
                              : t.artist,
                          ),
                        ),
                      ].map((value) => {
                        const items = list.filter(
                          (t) =>
                            (tab === "albums"
                              ? t.album || tr("Без альбома")
                              : t.artist) === value,
                        );
                        return (
                          <button
                            className={`album-card ${tab === "artists" ? "artist-card" : ""}`}
                            key={value}
                            onClick={() =>
                              setGroup({
                                kind: tab === "albums" ? "album" : "artist",
                                value: value === tr("Без альбома") ? "" : value,
                              })
                            }
                          >
                            <Cover track={items[0]} size={180} />
                            <strong>{value}</strong>
                            <small>
                              {tab === "albums"
                                ? items[0]?.artist
                                : formatCount(items.length)}
                            </small>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <TrackList
                      tracks={list}
                      onAction={onAction}
                      onRemove={
                        playlist
                          ? (id) =>
                              task(async () => {
                                await db.playlists.update(playlist!.id, {
                                  trackIds: playlist!.trackIds.filter(
                                    (x) => x !== id,
                                  ),
                                  updatedAt: Date.now(),
                                });
                              })
                          : undefined
                      }
                      onMove={
                        playlist
                          ? (index, delta) =>
                              task(async () => {
                                const ids = [...playlist!.trackIds];
                                const actual = ids.indexOf(list[index].id);
                                const target = ids.indexOf(
                                  list[index + delta]?.id,
                                );
                                if (target < 0) return;
                                [ids[actual], ids[target]] = [
                                  ids[target],
                                  ids[actual],
                                ];
                                await db.playlists.update(playlist!.id, {
                                  trackIds: ids,
                                  updatedAt: Date.now(),
                                });
                              })
                          : undefined
                      }
                    />
                  )}
                </>
              ) : null}
              {view === "studio" && <Studio initialTab={studioTab} />}
              {view === "settings" && <Settings />}
            </Suspense>
          </div>
        </main>
      </div>
      <nav className="mobile-nav" aria-label={tr("Навигация телефона")}>
        {(
          [
            { id: "home", label: tr("Главная"), icon: House },
            { id: "search", label: tr("Поиск"), icon: Search },
            { id: "library", label: tr("Моя музыка"), icon: Library },
            { id: "studio", label: tr("Студия"), icon: AudioLines },
          ] as const
        ).map((n) => (
          <button
            key={n.id}
            className={
              view === n.id ||
              (n.id === "library" &&
                ["favorites", "offline", "collection", "recap"].includes(
                  view,
                )) ||
              (n.id === "library" && view.startsWith("playlist:")) ||
              (n.id === "search" && view === "explore")
                ? "active"
                : ""
            }
            onClick={() => nav(n.id)}
          >
            <n.icon size={21} />
            <span>{n.label}</span>
          </button>
        ))}
      </nav>
      {playlistTools && playlist && (
        <Suspense fallback={<Spinner />}>
          <PlaylistTools
            playlist={playlist}
            tracks={list}
            onClose={() => setPlaylistTools(false)}
          />
        </Suspense>
      )}
      {momentTracks && (
        <Suspense fallback={<Spinner />}>
          <Moments
            tracks={momentTracks}
            onClose={() => setMomentTracks(null)}
          />
        </Suspense>
      )}
      <Player
        onEqualizer={() => open({ type: "eq" })}
        onRoom={() => nav("room")}
      />
      <input
        className="hidden-file"
        ref={fileInput}
        type="file"
        multiple
        accept="audio/*,.flac,.m4a,.ogg,.opus,.wav"
        aria-label={tr("Импорт аудиофайлов")}
        onChange={(e) => {
          doImport([...(e.target.files || [])]);
          e.target.value = "";
        }}
      />
      {importing && (
        <div className="import-status" role="status">
          <LoaderCircle className="spin" size={18} />
          {importing}
        </div>
      )}
      {toast.message && (
        <div
          className={`toast ${toast.kind}`}
          role={toast.kind === "error" ? "alert" : "status"}
        >
          {toast.kind === "error" ? <X size={18} /> : <Check size={18} />}
          <span>{localizeError(toast.message)}</span>
          <button
            className="icon-button"
            aria-label={tr("Закрыть уведомление")}
            onClick={() => useUI.setState({ message: null })}
          >
            <X size={15} />
          </button>
        </div>
      )}
      {dragging && (
        <div className="drop-overlay">
          <Upload size={48} />
          <h2>{tr("Отпусти музыку здесь")}</h2>
          <p>{tr("Добавим её в твою медиатеку.")}</p>
        </div>
      )}
      <Suspense
        fallback={
          <div className="import-status">
            <Spinner />
          </div>
        }
      >
        {dialog?.type === "eq" && (
          <Modal title={tr("Твой звук")} onClose={() => setDialog(null)} wide>
            <Equalizer />
          </Modal>
        )}
        {(dialog?.type === "create" || dialog?.type === "rename") && (
          <Modal
            title={
              dialog.type === "create"
                ? tr("Новый плейлист")
                : tr("Название плейлиста")
            }
            onClose={() => setDialog(null)}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                task(async () => {
                  if (!name.trim()) return;
                  if (dialog.type === "rename") {
                    await db.playlists.update(dialog.playlist.id, {
                      name: name.trim(),
                      updatedAt: Date.now(),
                    });
                  } else {
                    const p = await createPlaylist(
                      name,
                      dialog.track ? [dialog.track.id] : [],
                    );
                    if (dialog.track) await saveTrack(dialog.track);
                    nav(`playlist:${p.id}`);
                  }
                  setDialog(null);
                  notify(tr("Плейлист сохранён"));
                });
              }}
            >
              <div className="playlist-preview">
                <ListMusic size={44} />
              </div>
              <label className="field">
                {tr("Название")}
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={tr("Например, дорога домой")}
                  maxLength={100}
                  required
                  autoFocus
                />
              </label>
              <button
                className="primary-button full-width"
                disabled={!name.trim()}
                type="submit"
              >
                {dialog.type === "create"
                  ? tr("Создать плейлист")
                  : tr("Сохранить")}
              </button>
            </form>
          </Modal>
        )}
        {dialog?.type === "importPlaylist" && (
          <PlaylistImport
            onClose={() => setDialog(null)}
            onImported={(id) => {
              setDialog(null);
              nav(`playlist:${id}`);
            }}
          />
        )}
        {dialog?.type === "link" && (
          <Modal
            title={tr("Добавить музыку")}
            onClose={() => {
              if (!linkBusy) setDialog(null);
            }}
          >
            <div className="add-options">
              <button
                onClick={() => {
                  setDialog(null);
                  fileInput.current?.click();
                }}
              >
                <span className="quick-icon offline-icon">
                  <FolderOpen />
                </span>
                <span>
                  <strong>{tr("Файлы с устройства")}</strong>
                  <small>MP3, FLAC, M4A, OGG, WAV</small>
                </span>
                <ArrowUpRight size={18} />
              </button>
            </div>
            <button
              className="secondary-button full-width"
              onClick={() => open({ type: "importPlaylist" })}
            >
              <ListMusic size={18} />
              {tr("Импортировать плейлист")}
            </button>
            <div className="divider-label">{tr("ИЛИ ОТДЕЛЬНЫЙ ТРЕК")}</div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                task(async () => {
                  if (!normalizeProviderUrl(link))
                    throw new Error(
                      tr(
                        "Вставь HTTPS-ссылку на отдельный трек YouTube или SoundCloud",
                      ),
                    );
                  setLinkBusy(true);
                  try {
                    const t = await resolveLink(link.trim());
                    await saveTrack(t);
                    setDialog(null);
                    notify(tr("Трек добавлен в медиатеку"));
                  } finally {
                    setLinkBusy(false);
                  }
                });
              }}
            >
              <label className="field">
                {tr("YouTube или SoundCloud")}
                <input
                  placeholder="https://www.youtube.com/watch?v=…"
                  type="url"
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  required
                  disabled={linkBusy}
                />
              </label>
              <p className="subtle">
                {tr(
                  "Трек будет играть в собственном плеере Поля. В приложении для Android и компьютера ничего подключать не нужно.",
                )}
              </p>
              <button
                className="primary-button full-width"
                disabled={linkBusy || !link.trim()}
                type="submit"
              >
                {linkBusy ? (
                  <Spinner label={tr("Получаем трек\u2026")} />
                ) : (
                  <>
                    <LinkIcon size={17} />
                    {tr("Добавить трек")}
                  </>
                )}
              </button>
              {!hasBuiltInCatalog() && !prefs.serverUrl && (
                <button
                  type="button"
                  className="text-button centered"
                  onClick={() => {
                    setDialog(null);
                    nav("settings");
                  }}
                >
                  {tr("Подключить сервер ")}
                  <ArrowRight size={14} />
                </button>
              )}
            </form>
          </Modal>
        )}
        {dialog?.type === "playlist" && (
          <Modal
            title={tr("Добавить в плейлист")}
            onClose={() => setDialog(null)}
          >
            <div className="action-list">
              {playlists.map((p) => (
                <button
                  key={p.id}
                  onClick={() =>
                    task(async () => {
                      await saveTrack(dialog.track);
                      await db.playlists.update(p.id, {
                        trackIds: [
                          ...new Set([...p.trackIds, dialog.track.id]),
                        ],
                        updatedAt: Date.now(),
                      });
                      notify(
                        tr("Добавлено в \u00AB{0}\u00BB", { "0": p.name }),
                      );
                      setDialog(null);
                    })
                  }
                >
                  <ListMusic />
                  {p.name}
                  {p.trackIds.includes(dialog.track.id) && <Check size={16} />}
                </button>
              ))}
              <button
                onClick={() => open({ type: "create", track: dialog.track })}
              >
                <Plus />
                {tr("Создать новый плейлист")}
              </button>
            </div>
          </Modal>
        )}
        {dialog?.type === "edit" && (
          <Modal
            title={tr("Информация о треке")}
            onClose={() => setDialog(null)}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                task(async () => {
                  await db.tracks.put({
                    ...dialog.track,
                    ...edit,
                    title: edit.title.trim(),
                    updatedAt: Date.now(),
                  });
                  setDialog(null);
                  notify(tr("Изменения сохранены"));
                });
              }}
            >
              {(
                [
                  { id: "title", label: tr("Название") },
                  { id: "artist", label: tr("Исполнитель") },
                  { id: "album", label: tr("Альбом") },
                  { id: "genre", label: tr("Жанр") },
                ] as const
              ).map((f) => (
                <label key={f.id} className="field">
                  {f.label}
                  <input
                    value={edit[f.id]}
                    onChange={(e) =>
                      setEdit({ ...edit, [f.id]: e.target.value })
                    }
                    required={f.id === "title"}
                    maxLength={f.id === "genre" ? 200 : 500}
                  />
                </label>
              ))}
              <button
                className="primary-button full-width"
                type="submit"
                disabled={!edit.title.trim()}
              >
                {tr("Сохранить")}
              </button>
            </form>
          </Modal>
        )}
        {dialog?.type === "delete" && (
          <Modal title={tr("Удалить трек?")} onClose={() => setDialog(null)}>
            <p className="dialog-description">
              «{dialog.track.title}
              {tr(
                "\u00BB исчезнет из библиотеки и плейлистов. Его локальная копия будет удалена. Оригинальный файл на устройстве останется.",
              )}
            </p>
            <div className="button-row">
              <button
                className="secondary-button"
                onClick={() => setDialog(null)}
              >
                {tr("Оставить")}
              </button>
              <button
                className="danger-button"
                onClick={() =>
                  task(async () => {
                    await removeTrackFromQueue(dialog.track.id);
                    await deleteTrack(dialog.track.id);
                    setDialog(null);
                    notify(tr("Трек удалён"));
                  })
                }
              >
                {tr("Удалить")}
              </button>
            </div>
          </Modal>
        )}
        {dialog?.type === "deletePlaylist" && (
          <Modal
            title={tr("Удалить плейлист?")}
            onClose={() => setDialog(null)}
          >
            <p className="dialog-description">
              «{dialog.playlist.name}
              {tr("\u00BB будет удалён. Треки останутся в медиатеке.")}
            </p>
            <div className="button-row">
              <button
                className="secondary-button"
                onClick={() => setDialog(null)}
              >
                {tr("Оставить")}
              </button>
              <button
                className="danger-button"
                onClick={() =>
                  task(async () => {
                    await db.playlists.update(dialog.playlist.id, {
                      deleted: true,
                      updatedAt: Date.now(),
                    });
                    setDialog(null);
                    nav("library");
                  })
                }
              >
                {tr("Удалить")}
              </button>
            </div>
          </Modal>
        )}
      </Suspense>
    </div>
  );
}
