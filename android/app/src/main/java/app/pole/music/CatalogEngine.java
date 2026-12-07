package app.pole.music;

import android.content.Context;
import android.net.Uri;
import com.yausername.youtubedl_android.YoutubeDL;
import com.yausername.youtubedl_android.YoutubeDLRequest;
import com.yausername.ffmpeg.FFmpeg;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Comparator;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/** Runs the bundled providers on this device. No remote Pole server or credentials. */
final class CatalogEngine {
    private static final ScheduledExecutorService timers = Executors.newSingleThreadScheduledExecutor();
    private static final java.util.Set<String> cancelled = ConcurrentHashMap.newKeySet();
    private static final ConcurrentHashMap<String, Object> locks = new ConcurrentHashMap<>();
    private static boolean initialized;
    private static final class Cancelled extends IOException {
        Cancelled() { super("Запрос отменён или источник не ответил вовремя"); }
    }
    static synchronized void init(Context context) throws Exception {
        if (initialized) return;
        // Library initialization only copies yt-dlp on first install. Replace it
        // on app upgrades too, so existing installations receive extractor fixes.
        var preferences = context.getSharedPreferences("pole-extractor", Context.MODE_PRIVATE);
        if (!"2026.12.06".equals(preferences.getString("bundle", ""))) {
            File folder = new File(context.getNoBackupFilesDir(), "youtubedl-android/yt-dlp");
            if (!folder.isDirectory() && !folder.mkdirs()) throw new IOException("Не удалось обновить аудиодвижок");
            File temp = new File(folder, "yt-dlp.new");
            try (var input = context.getResources().openRawResource(R.raw.ytdlp); var output = new java.io.FileOutputStream(temp)) { byte[] buffer = new byte[16384]; int length; while ((length = input.read(buffer)) >= 0) output.write(buffer, 0, length); }
            if (!temp.renameTo(new File(folder, "yt-dlp"))) throw new IOException("Не удалось обновить аудиодвижок");
            preferences.edit().putString("bundle", "2026.12.06").apply();
        }
        YoutubeDL.getInstance().init(context.getApplicationContext());
        initialized = true;
    }
    static String canonical(String raw) throws IOException {
        if (raw == null) throw new IOException("У трека нет ссылки");
        Uri uri = Uri.parse(raw);
        String host = uri.getHost(), id = null;
        if (!"https".equals(uri.getScheme()) || uri.getUserInfo() != null) throw new IOException("Нужна HTTPS-ссылка на трек");
        if (Arrays.asList("youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be").contains(host)) {
            if ("youtu.be".equals(host)) id = uri.getLastPathSegment();
            else {
                id = uri.getQueryParameter("v");
                if (id == null && uri.getPathSegments().size() == 2 && Arrays.asList("shorts", "live").contains(uri.getPathSegments().get(0))) id = uri.getLastPathSegment();
            }
            if (id != null && id.matches("[\\w-]{11}")) return "https://www.youtube.com/watch?v=" + id;
        }
        if (Arrays.asList("soundcloud.com", "www.soundcloud.com").contains(host) && uri.getPathSegments().size() == 2 && !uri.getPath().contains("/sets/"))
            return "https://soundcloud.com" + uri.getPath().replaceAll("/$", "");
        throw new IOException("Поддерживаются отдельные треки YouTube и SoundCloud");
    }
    private static YoutubeDLRequest request(String input) {
        YoutubeDLRequest request = new YoutubeDLRequest(input);
        request.addOption("--ignore-config");
        request.addOption("--no-warnings");
        request.addOption("--no-playlist");
        request.addOption("--socket-timeout", "20");
        request.addOption("--retries", "1");
        request.addOption("--fragment-retries", "1");
        return request;
    }
    static boolean isCancelled(String id) { return cancelled.contains(id); }
    static void cancel(String id) {
        if (id == null || !id.matches("[A-Za-z0-9-]{1,64}")) return;
        cancelled.add(id);
        CatalogSearch.cancel(id);
        YoutubeDL.getInstance().destroyProcessById(id);
        timers.schedule(() -> cancelled.remove(id), 5, TimeUnit.MINUTES);
    }
    private static String execute(Context context, YoutubeDLRequest request, String id, int seconds) throws Exception {
        if (id == null || !id.matches("[A-Za-z0-9-]{1,64}")) throw new IOException("Некорректный идентификатор запроса");
        init(context);
        if (cancelled.contains(id)) throw new Cancelled();
        Thread worker = Thread.currentThread();
        var timeout = timers.schedule(() -> {
            cancel(id);
            worker.interrupt();
        }, seconds, TimeUnit.SECONDS);
        try {
            String result = YoutubeDL.getInstance().execute(request, id, false, null).getOut();
            if (cancelled.contains(id)) throw new Cancelled();
            return result;
        } catch (Exception error) {
            String message = error.getMessage() == null ? "" : error.getMessage();
            if (cancelled.contains(id)) throw new Cancelled();
            if (message.contains("Sign in") || message.contains("bot")) throw new IOException("YouTube запросил подтверждение доступа. Попробуй другой трек или SoundCloud.");
            if (message.contains("not available") || message.contains("Private")) throw new IOException("Трек недоступен или приватный");
            android.util.Log.w("PoleCatalog", "Provider failed", error);
            throw new IOException("Не удалось получить музыку из источника. Проверь интернет или попробуй другой трек.");
        } finally {
            timeout.cancel(false);
            Thread.interrupted();
            cancelled.remove(id);
        }
    }
    static String search(Context context, String query, String source, String id) throws Exception {
        if (query == null || query.trim().length() < 2 || query.length() > 200) throw new IOException("Введи от 2 до 200 символов");
        if (!"youtube".equals(source) && !"soundcloud".equals(source)) throw new IOException("Неизвестный источник");
        try { return CatalogSearch.search(query.trim(), source, id); } catch (Exception ignored) { }
        if (cancelled.contains(id)) throw new IOException("Поиск отменён");
        YoutubeDLRequest request = request(("soundcloud".equals(source) ? "scsearch12:" : "ytsearch12:") + query.trim());
        request.addOption("--flat-playlist");
        request.addOption("--dump-single-json");
        return execute(context, request, id, 90);
    }
    static String resolve(Context context, String url, String id) throws Exception {
        // Link import and playback share extraction. Previously a user waited
        // for the same provider round trips twice before hearing the track.
        return stream(context, url, id).metadata;
    }
    static String playlist(Context context, String input, int offset, String id) throws Exception {
        Uri uri = Uri.parse(input == null ? "" : input);
        if (!"https".equals(uri.getScheme()) || uri.getUserInfo() != null || offset < 0 || offset > 4999) throw new IOException("Некорректная ссылка на плейлист");
        String host = uri.getHost(), url, source;
        if (Arrays.asList("youtube.com","www.youtube.com","music.youtube.com","m.youtube.com").contains(host) && uri.getQueryParameter("list") != null && uri.getQueryParameter("list").matches("[\\w-]{10,160}")) {
            url = "https://www.youtube.com/playlist?list=" + uri.getQueryParameter("list"); source = "youtube";
        } else if (Arrays.asList("soundcloud.com","www.soundcloud.com").contains(host) && uri.getPathSegments().size()==3 && "sets".equals(uri.getPathSegments().get(1))) {
            url = "https://soundcloud.com" + uri.getPath(); source = "soundcloud";
        } else if ("open.spotify.com".equals(host) && uri.getPath().matches("/(intl-[a-z]+/)?playlist/[A-Za-z0-9]{22}/?")) {
            url = "https://open.spotify.com/embed/playlist/" + uri.getLastPathSegment();
            java.net.HttpURLConnection connection = (java.net.HttpURLConnection)new java.net.URL(url).openConnection();
            connection.setConnectTimeout(15000); connection.setReadTimeout(20000);
            try (var stream = connection.getInputStream()) {
                String html = new String(BoundedInput.read(stream,4*1024*1024), java.nio.charset.StandardCharsets.UTF_8);
                var matcher = java.util.regex.Pattern.compile("<script[^>]+id=\"__NEXT_DATA__\"[^>]*>([\\s\\S]*?)</script>").matcher(html);
                if (!matcher.find()) throw new IOException("Spotify не предоставил список. Используй JSON-экспорт библиотеки.");
                return new org.json.JSONObject().put("source","spotify").put("url",input).put("embed",new org.json.JSONObject(matcher.group(1))).toString();
            } finally { connection.disconnect(); }
        } else throw new IOException("Нужна ссылка на плейлист YouTube, SoundCloud или Spotify");
        YoutubeDLRequest request = new YoutubeDLRequest(url);
        request.addOption("--ignore-config"); request.addOption("--no-warnings"); request.addOption("--socket-timeout","20");
        request.addOption("--yes-playlist"); request.addOption("--flat-playlist"); request.addOption("--ignore-errors");
        request.addOption("--playlist-start",String.valueOf(offset+1)); request.addOption("--playlist-end",String.valueOf(offset+100)); request.addOption("--dump-single-json");
        org.json.JSONObject data = new org.json.JSONObject(execute(context,request,id,120));
        return new org.json.JSONObject().put("source",source).put("url",url).put("title",data.optString("title","Импортированный плейлист")).put("entries",data.optJSONArray("entries")).put("total",data.optInt("playlist_count",0)).toString();
    }
    static final class StreamInfo {
        final String url, mime, metadata;
        final java.util.Map<String, String> headers;
        final long expires = System.currentTimeMillis() + 600000;
        StreamInfo(String url, String mime, java.util.Map<String, String> headers) { this(url, mime, headers, null); }
        StreamInfo(String url, String mime, java.util.Map<String, String> headers, String metadata) { this.url = url; this.mime = mime; this.headers = headers; this.metadata = metadata; }
    }
    private static final ConcurrentHashMap<String, StreamInfo> streams = new ConcurrentHashMap<>();
    static void invalidateStream(String input) { try { streams.remove(canonical(input)); } catch (Exception ignored) { } }
    static StreamInfo stream(Context context, String input) throws Exception {
        return stream(context, input, UUID.randomUUID().toString());
    }
    static StreamInfo stream(Context context, String input, String id) throws Exception {
        String url = canonical(input);
        synchronized (locks.computeIfAbsent("stream:" + url, ignored -> new Object())) {
            StreamInfo cached = streams.get(url);
            if (cached != null && cached.expires > System.currentTimeMillis()) return cached;
            if (url.startsWith("https://soundcloud.com/")) { try { StreamInfo fast = CatalogSearch.soundcloudStream(url, id); streams.put(url, fast); return fast; } catch (Exception ignored) { if (isCancelled(id)) throw new IOException("Cancelled"); } }
            String metadata = null;
            if (url.startsWith("https://www.youtube.com/")) {
                // Public HLS can be provided without evaluating the player JS
                // needed by other formats. Keep the ordinary extractor as a
                // fallback when an audio-only HLS rendition is unavailable.
                YoutubeDLRequest hls = request(url);
                hls.addOption("--extractor-args", "youtube:player_skip=js;skip=dash");
                hls.addOption("--skip-download");
                hls.addOption("-f", "bestaudio[protocol^=m3u8]");
                hls.addOption("--dump-single-json");
                try { metadata = execute(context, hls, id, 90); }
                catch (IOException error) {
                    if (error instanceof Cancelled || error.getMessage().contains("подтверждение доступа") || error.getMessage().contains("недоступен или приватный")) throw error;
                }
            }
            if (metadata == null) {
                YoutubeDLRequest request = request(url);
                request.addOption("--skip-download");
                request.addOption("-f", "bestaudio[protocol^=m3u8]/bestaudio[protocol=https]/bestaudio/best");
                request.addOption("--dump-single-json");
                metadata = execute(context, request, id, 90);
            }
            org.json.JSONObject info = new org.json.JSONObject(metadata);
            String audio = info.optString("url");
            if (!audio.startsWith("https://")) throw new IOException("Источник не предоставил защищённый аудиопоток");
            java.util.Map<String, String> headers = new java.util.HashMap<>();
            org.json.JSONObject raw = info.optJSONObject("http_headers");
            if (raw != null) { var keys = raw.keys(); while (keys.hasNext()) { String key = keys.next(); String value = raw.optString(key); if (!value.contains("\r") && !value.contains("\n")) headers.put(key, value); } }
            String mime = info.optString("protocol").contains("m3u8") ? "application/x-mpegURL" :
                "webm".equals(info.optString("ext")) ? "audio/webm" : "m4a".equals(info.optString("ext")) ? "audio/mp4" : "audio/mpeg";
            StreamInfo value = new StreamInfo(audio, mime, headers, metadata);
            if (streams.size() > 100) streams.clear();
            streams.put(url, value); return value;
        }
    }
    static File prepare(Context context, String input) throws Exception {
        String url = canonical(input);
        StringBuilder key = new StringBuilder();
        for (byte b : MessageDigest.getInstance("SHA-256").digest(url.getBytes(StandardCharsets.UTF_8))) key.append(String.format("%02x", b));
        String name = key.toString();
        synchronized (locks.computeIfAbsent(name, ignored -> new Object())) {
            File folder = new File(context.getCacheDir(), "catalog");
            if (!folder.isDirectory() && !folder.mkdirs()) throw new IOException("Не удалось открыть кеш музыки");
            File target = new File(folder, name + ".mp3");
            if (target.isFile() && target.length() > 0) { target.setLastModified(System.currentTimeMillis()); return target; }
            // The OS may also clear this cache. Explicit offline downloads live in the library.
            File[] files = folder.listFiles();
            if (files != null) {
                Arrays.sort(files, Comparator.comparingLong(File::lastModified));
                long total = 0; for (File f : files) total += f.length();
                for (File f : files) if (total > 512L * 1024 * 1024 && f.lastModified() < System.currentTimeMillis() - 86400000L) { long size = f.length(); if (f.delete()) total -= size; }
            }
            File temp = new File(folder, ".download-" + UUID.randomUUID());
            if (!temp.mkdir()) throw new IOException("Недостаточно места для музыки");
            try {
                FFmpeg.getInstance().init(context.getApplicationContext());
                YoutubeDLRequest request = request(url);
                request.addOption("--no-progress");
                request.addOption("--max-filesize", "250M");
                request.addOption("--match-filters", "!is_live & duration <= 21600");
                request.addOption("-f", "bestaudio/best");
                request.addOption("--extract-audio");
                request.addOption("--audio-format", "mp3");
                request.addOption("--audio-quality", "2");
                request.addOption("-o", new File(temp, "audio.%(ext)s").getAbsolutePath());
                execute(context, request, UUID.randomUUID().toString(), 240);
                File audio = new File(temp, "audio.mp3");
                if (!audio.isFile() || audio.length() == 0 || !audio.renameTo(target)) throw new IOException("Не удалось подготовить аудио");
                return target;
            } finally { remove(temp); }
        }
    }
    private static void remove(File file) { File[] children = file.listFiles(); if (children != null) for (File child : children) remove(child); file.delete(); }
}
