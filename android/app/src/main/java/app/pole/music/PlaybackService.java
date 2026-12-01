package app.pole.music;

import android.app.PendingIntent;
import android.net.Uri;
import java.io.IOException;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.ResolvingDataSource;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;
import java.lang.ref.WeakReference;
import androidx.annotation.Nullable;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.session.MediaSession;
import androidx.media3.session.MediaSessionService;
import androidx.media3.common.util.UnstableApi;

@UnstableApi
public class PlaybackService extends MediaSessionService {
    private MediaSession session;
    private final Handler statsHandler = new Handler(Looper.getMainLooper());
    private final Runnable statsTick = new Runnable() { @Override public void run() { if (session != null) ListeningStats.sample(PlaybackService.this, session.getPlayer()); statsHandler.postDelayed(this, 1000); } };
    private static WeakReference<PlaybackService> active = new WeakReference<>(null);
    private final Handler sleepHandler = new Handler(Looper.getMainLooper());
    private Runnable sleepTask;
    public static void scheduleSleep(long milliseconds) {
        PlaybackService service = active.get();
        if (service == null) return;
        if (service.sleepTask != null) service.sleepHandler.removeCallbacks(service.sleepTask);
        if (milliseconds > 0) {
            service.sleepTask = () -> { if (service.session != null) service.session.getPlayer().pause(); };
            service.sleepHandler.postDelayed(service.sleepTask, milliseconds);
        }
    }
    @Override public void onCreate() {
        super.onCreate();
        active = new WeakReference<>(this);
        DefaultMediaSourceFactory standard = new DefaultMediaSourceFactory(this);
        androidx.media3.exoplayer.source.MediaSource.Factory factory = new androidx.media3.exoplayer.source.MediaSource.Factory() {
            @Override public androidx.media3.exoplayer.source.MediaSource createMediaSource(androidx.media3.common.MediaItem item) {
                return item.localConfiguration != null && "pole".equals(item.localConfiguration.uri.getScheme()) ? new CatalogMediaSource(PlaybackService.this, item) : standard.createMediaSource(item);
            }
            @Override public int[] getSupportedTypes() { return standard.getSupportedTypes(); }
            @Override public androidx.media3.exoplayer.source.MediaSource.Factory setDrmSessionManagerProvider(androidx.media3.exoplayer.drm.DrmSessionManagerProvider provider) { standard.setDrmSessionManagerProvider(provider); return this; }
            @Override public androidx.media3.exoplayer.source.MediaSource.Factory setLoadErrorHandlingPolicy(androidx.media3.exoplayer.upstream.LoadErrorHandlingPolicy policy) { standard.setLoadErrorHandlingPolicy(policy); return this; }
        };
        ExoPlayer player = new ExoPlayer.Builder(this).setMediaSourceFactory(factory).build();
        player.setAudioAttributes(new AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(), true);
        player.addListener(new androidx.media3.common.Player.Listener() {
            @Override public void onMediaItemTransition(androidx.media3.common.MediaItem item, int reason) { ListeningStats.transition(); }
        });
        player.setHandleAudioBecomingNoisy(true);
        player.setWakeMode(C.WAKE_MODE_NETWORK);
        PendingIntent activity = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        session = new MediaSession.Builder(this, player).setSessionActivity(activity).build();
        statsHandler.post(statsTick);
    }
    @Nullable @Override public MediaSession onGetSession(MediaSession.ControllerInfo controllerInfo) { return session; }
    @Override public void onTaskRemoved(Intent rootIntent) {
        if (session == null || !session.getPlayer().getPlayWhenReady()) stopSelf();
    }
    @Override public void onDestroy() {
        statsHandler.removeCallbacksAndMessages(null);
        try { ListeningStats.save(this); } catch (Exception ignored) { }
        sleepHandler.removeCallbacksAndMessages(null);
        active.clear();
        if (session != null) { session.getPlayer().release(); session.release(); session = null; }
        super.onDestroy();
    }
}
