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
    private NativeCrossfade crossfade;
    private androidx.media3.exoplayer.source.MediaSource.Factory sources;
    private androidx.media3.exoplayer.RenderersFactory renderersFactory;
    private final NativeRadio radio=new NativeRadio();
    private final Handler statsHandler = new Handler(Looper.getMainLooper());
    private final Runnable statsTick = new Runnable() { @Override public void run() { if (session != null) {ListeningStats.sample(PlaybackService.this, session.getPlayer());NativeScrobbles.sample(PlaybackService.this,session.getPlayer());if(!previewTick(session.getPlayer()))radio.tick(PlaybackService.this,session.getPlayer(),statsHandler);AudioProfiles.tick(PlaybackService.this);warmNext();} statsHandler.postDelayed(this, 1000); } };
    private static WeakReference<PlaybackService> active = new WeakReference<>(null);
    private final Handler sleepHandler = new Handler(Looper.getMainLooper());
    private Runnable sleepTask;
    private double previewRemaining;
    private long previewClock,previewPosition;
    static void preview(int seconds){PlaybackService service=active.get();if(service==null)return;service.previewRemaining=Math.max(0,Math.min(20,seconds));service.previewClock=android.os.SystemClock.elapsedRealtime();service.previewPosition=0;}
    private boolean previewTick(androidx.media3.common.Player player){
        if(previewRemaining<=0)return false;
        long now=android.os.SystemClock.elapsedRealtime(),position=player.getCurrentPosition();
        double elapsed=(now-previewClock)/1000.0,advanced=(position-previewPosition)/1000.0;
        previewClock=now;previewPosition=position;
        if(player.isPlaying()&&advanced>0&&advanced<=elapsed+1)previewRemaining-=Math.min(elapsed,advanced);
        if(previewRemaining<=0){player.pause();previewRemaining=0;}
        return true;
    }
    private String warmedNext = "";
    private void warmNext() {
        var player = session.getPlayer();
        if (!player.isPlaying() || !player.hasNextMediaItem()) return;
        var next = player.getMediaItemAt(player.getNextMediaItemIndex());
        if (next.localConfiguration == null || !"pole".equals(next.localConfiguration.uri.getScheme())) return;
        String url = next.localConfiguration.uri.getQueryParameter("url");
        if (url == null || url.equals(warmedNext)) return;
        warmedNext = url;
        try { StreamPreloader.warm(this, url); } catch (Exception ignored) {}
    }
    private long sleepDeadline;
    static boolean sleepSoon(){PlaybackService service=active.get();return service!=null&&service.sleepDeadline>0&&service.sleepDeadline-android.os.SystemClock.elapsedRealtime()<30000;}
    private float sleepOriginalVolume=Float.NaN;
    public static void scheduleSleep(long milliseconds) {
        PlaybackService service = active.get();
        if (service == null) return;
        if (service.sleepTask != null) service.sleepHandler.removeCallbacks(service.sleepTask);
        if(service.session==null)return;
        ExoPlayer player=(ExoPlayer)service.session.getPlayer();
        if(!Float.isNaN(service.sleepOriginalVolume)){player.setVolume(service.sleepOriginalVolume);service.sleepOriginalVolume=Float.NaN;}
        player.setPauseAtEndOfMediaItems(milliseconds==-1);
        service.sleepDeadline=0;
        if(milliseconds<=0)return;
        long end=android.os.SystemClock.elapsedRealtime()+milliseconds;
        service.sleepDeadline=end;
        float volume=player.getVolume();service.sleepOriginalVolume=volume;
        service.sleepTask=new Runnable(){@Override public void run(){
            if(service.session==null)return;
            ExoPlayer current=(ExoPlayer)service.session.getPlayer();
            long remaining=end-android.os.SystemClock.elapsedRealtime();
            if(remaining<=0){current.pause();current.setVolume(volume);service.sleepDeadline=0;service.sleepTask=null;service.sleepOriginalVolume=Float.NaN;return;}
            if(remaining<15000)current.setVolume(volume*remaining/15000f);
            service.sleepHandler.postDelayed(this,250);
        }};
        service.sleepHandler.post(service.sleepTask);
    }
    @Override public void onCreate() {
        super.onCreate();
        active = new WeakReference<>(this);
        try{AudioProfiles.profiles=new org.json.JSONObject(getSharedPreferences("pole-audio",0).getString("profiles","{}"));AudioProfiles.current="";AudioProfiles.tick(this);}catch(Exception ignored){}
        DefaultMediaSourceFactory standard = new DefaultMediaSourceFactory(this);
        androidx.media3.exoplayer.source.MediaSource.Factory factory = new androidx.media3.exoplayer.source.MediaSource.Factory() {
            @Override public androidx.media3.exoplayer.source.MediaSource createMediaSource(androidx.media3.common.MediaItem item) {
                return item.localConfiguration != null && "pole".equals(item.localConfiguration.uri.getScheme()) ? new CatalogMediaSource(PlaybackService.this, item) : standard.createMediaSource(item);
            }
            @Override public int[] getSupportedTypes() { return standard.getSupportedTypes(); }
            @Override public androidx.media3.exoplayer.source.MediaSource.Factory setDrmSessionManagerProvider(androidx.media3.exoplayer.drm.DrmSessionManagerProvider provider) { standard.setDrmSessionManagerProvider(provider); return this; }
            @Override public androidx.media3.exoplayer.source.MediaSource.Factory setLoadErrorHandlingPolicy(androidx.media3.exoplayer.upstream.LoadErrorHandlingPolicy policy) { standard.setLoadErrorHandlingPolicy(policy); return this; }
        };
        var loadControl = new androidx.media3.exoplayer.DefaultLoadControl.Builder().setBufferDurationsMs(15000, 45000, 1000, 2000).build();
        var renderers = new androidx.media3.exoplayer.DefaultRenderersFactory(this) {
            @Override protected androidx.media3.exoplayer.audio.AudioSink buildAudioSink(android.content.Context context, boolean enableFloatOutput, boolean enableAudioOutputPlaybackParams) {
                return new androidx.media3.exoplayer.audio.DefaultAudioSink.Builder(context).setAudioProcessors(new androidx.media3.common.audio.AudioProcessor[]{new PoleAudioProcessor()}).build();
            }
        };
        sources=factory;renderersFactory=renderers;
        NativeEffects.initialize(this);
        ExoPlayer player=createPlayer();
        PendingIntent activity = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        session = new MediaSession.Builder(this, player).setSessionActivity(activity).build();
        crossfade=new NativeCrossfade(statsHandler,session,()->createPlayer());
        statsHandler.post(statsTick);
    }
    static volatile androidx.media3.common.PlaybackParameters playbackParameters=androidx.media3.common.PlaybackParameters.DEFAULT;
    private ExoPlayer createPlayer(){
        var loadControl = new androidx.media3.exoplayer.DefaultLoadControl.Builder().setBufferDurationsMs(10000,30000,350,1500).build();
        ExoPlayer player=new ExoPlayer.Builder(this,renderersFactory).setMediaSourceFactory(sources).setLoadControl(loadControl).build();
        player.setPlaybackParameters(playbackParameters);
        player.setAudioAttributes(new AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(),true);
        player.addListener(new androidx.media3.common.Player.Listener() {
            private String retriedId = "";
            private int playbackGeneration;
            @Override public void onIsPlayingChanged(boolean playing) {
                int generation = ++playbackGeneration;
                // A successfully playing stream may expire hours later. Re-arm
                // recovery only after sustained playback, never on a timer alone.
                if (playing) statsHandler.postDelayed(() -> {
                    if (generation == playbackGeneration && player.isPlaying()) retriedId = "";
                }, 30000);
            }
            @Override public void onMediaItemTransition(androidx.media3.common.MediaItem item, int reason) {
                boolean primary=session==null||session.getPlayer()==player;
                if(primary){ListeningStats.transition();NativeScrobbles.transition();}
                NativeEffects.apply(player,primary);
            }
            @Override public void onPlayerError(androidx.media3.common.PlaybackException error) {
                var item = player.getCurrentMediaItem();
                android.util.Log.i("PolePlayback", "Playback error " + error.errorCode + ", ready=" + player.getPlayWhenReady() + ", source=" + (item == null || item.localConfiguration == null ? "none" : item.localConfiguration.uri.getScheme()));
                if (item == null || item.localConfiguration == null || !"pole".equals(item.localConfiguration.uri.getScheme())) return;
                String url = item.localConfiguration.uri.getQueryParameter("url");
                CatalogEngine.invalidateStream(url);
                boolean http = error.errorCode == androidx.media3.common.PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS;
                // One fresh resolution per failed item, including manifest and
                // segment failures. No endless retry on unavailable tracks.
                if (!http || item.mediaId.equals(retriedId) || !player.getPlayWhenReady()) return;
                retriedId = item.mediaId;
                android.util.Log.i("PolePlayback", "Refreshing catalog stream after HTTP rejection");
                int index = player.getCurrentMediaItemIndex();
                long position = player.getCurrentPosition();
                statsHandler.post(() -> {
                    var current = player.getCurrentMediaItem();
                    if (session == null || player.getCurrentMediaItemIndex() != index || current == null || !current.mediaId.equals(item.mediaId) || !player.getPlayWhenReady()) return;
                    // Replacing the source forces Media3 to resolve again; prepare
                    // alone can retain the failed child source and its signed URL.
                    player.replaceMediaItem(index, item);
                    player.seekTo(index, position);
                    player.prepare();
                });
            }
        });
        player.addAnalyticsListener(new androidx.media3.exoplayer.analytics.AnalyticsListener() {
            @Override public void onAudioPositionAdvancing(androidx.media3.exoplayer.analytics.AnalyticsListener.EventTime time, long start) {
                var item = player.getCurrentMediaItem();
                if (item != null) PlaybackTrace.audible(item.mediaId);
            }
        });
        player.setHandleAudioBecomingNoisy(true);
        player.setWakeMode(C.WAKE_MODE_NETWORK);
        return player;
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
        radio.close();
        if(crossfade!=null)crossfade.close();
        if (session != null) { session.getPlayer().release(); session.release(); session = null; }
        super.onDestroy();
    }
}
