package app.pole.music;

import android.content.Context;
import android.net.ConnectivityManager;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import androidx.media3.common.MediaItem;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import java.util.LinkedHashMap;
import java.util.concurrent.Executors;

/** Bounded, silent preparation of real audio bytes, never a background download. */
@UnstableApi
final class StreamPreloader {
    private static final Handler main = new Handler(Looper.getMainLooper());
    private static final java.util.concurrent.ExecutorService worker = Executors.newSingleThreadExecutor();
    private static final LinkedHashMap<String, Long> ready = new LinkedHashMap<>();
    private static final LinkedHashMap<String, Context> queued = new LinkedHashMap<>();
    private static String active = "", requestId = "";
    private static ExoPlayer decoder;
    private static long generation, deadline, quietUntil;
    static void warm(Context context, String raw) throws Exception {
        String url = CatalogEngine.canonical(raw);
        Context app = context.getApplicationContext();
        ConnectivityManager network = (ConnectivityManager)app.getSystemService(Context.CONNECTIVITY_SERVICE);
        // Respect mobile data and Android's data-saving policy without a setup screen.
        if (network == null || network.isActiveNetworkMetered()) return;
        main.post(() -> {
            if (url.equals(active) || (ready.containsKey(url) && SystemClock.elapsedRealtime() - ready.get(url) < 240000)) return;
            queued.put(url, app);
            while (queued.size() > 2) queued.remove(queued.keySet().iterator().next());
            pump();
        });
    }
    static void prioritize(String raw) {
        main.post(() -> {
            quietUntil = SystemClock.elapsedRealtime() + 6000;
            queued.clear();
            // The selected track can join an already running extraction. Other
            // speculative extraction must not compete with the user's request.
            if (!active.isEmpty() && !active.equals(raw) && !requestId.isEmpty()) CatalogEngine.cancel(requestId);
            generation++;
            main.removeCallbacks(check);
            if (decoder != null) { decoder.release(); decoder = null; }
            active = "";
        });
    }
    private static void pump() {
        if (!active.isEmpty() || queued.isEmpty()) return;
        long delay = quietUntil - SystemClock.elapsedRealtime();
        if (delay > 0) { main.removeCallbacks(resume); main.postDelayed(resume, delay); return; }
        String url = queued.keySet().iterator().next(); Context context = queued.remove(url);
        active = url; requestId = java.util.UUID.randomUUID().toString();
        final String id = requestId; final long ticket = ++generation;
        worker.execute(() -> {
            try {
                var info = CatalogEngine.stream(context, url, id);
                StreamCache.get(context);
                main.post(() -> {
                    if (ticket != generation) return;
                    var load = new DefaultLoadControl.Builder().setBufferDurationsMs(2500, 4000, 250, 500)
                        .setTargetBufferBytes(768 * 1024).setPrioritizeTimeOverSizeThresholds(false).build();
                    decoder = new ExoPlayer.Builder(context).setLoadControl(load)
                        .setMediaSourceFactory(new DefaultMediaSourceFactory(StreamCache.factory(context, info))).build();
                    decoder.setVolume(0); decoder.setPlayWhenReady(false);
                    decoder.setMediaItem(new MediaItem.Builder().setUri(info.url).setMimeType(info.mime).build());
                    decoder.prepare(); deadline = SystemClock.elapsedRealtime() + 12000;
                    main.post(check);
                });
            } catch (Exception ignored) { main.post(() -> { if (ticket == generation) finish(false); }); }
        });
    }
    private static final Runnable resume = StreamPreloader::pump;
    private static final Runnable check = new Runnable() { public void run() {
        if (decoder == null) return;
        boolean buffered = decoder.getBufferedPosition() >= 2500 || decoder.getPlaybackState() == Player.STATE_ENDED;
        if (buffered || decoder.getPlayerError() != null || SystemClock.elapsedRealtime() >= deadline) finish(buffered);
        else main.postDelayed(this, 150);
    }};
    private static void finish(boolean success) {
        main.removeCallbacks(check);
        if (success) { ready.put(active, SystemClock.elapsedRealtime()); while (ready.size() > 32) ready.remove(ready.keySet().iterator().next()); }
        if (decoder != null) { decoder.release(); decoder = null; }
        active = ""; requestId = ""; pump();
    }
}
