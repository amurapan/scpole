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
    static synchronized void init(Context context) throws Exception {
        if (initialized) return;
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
    static void cancel(String id) {
        if (id == null || !id.matches("[A-Za-z0-9-]{1,64}")) return;
        cancelled.add(id);
        YoutubeDL.getInstance().destroyProcessById(id);
        timers.schedule(() -> cancelled.remove(id), 5, TimeUnit.MINUTES);
    }
    private static String execute(Context context, YoutubeDLRequest request, String id, int seconds) throws Exception {
        if (id == null || !id.matches("[A-Za-z0-9-]{1,64}")) throw new IOException("Некорректный идентификатор запроса");
        init(context);
        if (cancelled.contains(id)) throw new IOException("Поиск отменён");
        Thread worker = Thread.currentThread();
        var timeout = timers.schedule(() -> {
            cancel(id);
            worker.interrupt();
        }, seconds, TimeUnit.SECONDS);
        try {
            String result = YoutubeDL.getInstance().execute(request, id, false, null).getOut();
            if (cancelled.contains(id)) throw new IOException("Запрос отменён или источник не ответил вовремя");
            return result;
        } catch (Exception error) {
            String message = error.getMessage() == null ? "" : error.getMessage();
            if (cancelled.contains(id)) throw new IOException("Запрос отменён или источник не ответил вовремя");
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
        YoutubeDLRequest request = request(("soundcloud".equals(source) ? "scsearch12:" : "ytsearch12:") + query.trim());
        request.addOption("--flat-playlist");
        request.addOption("--dump-single-json");
        return execute(context, request, id, 90);
    }
    static String resolve(Context context, String url, String id) throws Exception {
        YoutubeDLRequest request = request(canonical(url));
        request.addOption("--skip-download");
        request.addOption("--dump-single-json");
        return execute(context, request, id, 90);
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
