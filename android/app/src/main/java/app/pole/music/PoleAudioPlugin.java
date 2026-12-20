package app.pole.music;

import android.content.ComponentName;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import androidx.core.content.ContextCompat;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.Player;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.session.MediaController;
import androidx.media3.session.SessionToken;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.common.util.concurrent.ListenableFuture;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;

@UnstableApi
@CapacitorPlugin(name = "PoleAudio")
public class PoleAudioPlugin extends Plugin {
    private ListenableFuture<MediaController> future;
    private MediaController controller;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private String error;
    private boolean queueChanged = true, visible = true;
    private final Runnable ticker = new Runnable() { @Override public void run() { if (visible) emit(); handler.postDelayed(this, 750); } };
    @Override public void load() {
        getActivity().runOnUiThread(() -> {
            SessionToken token = new SessionToken(getContext(), new ComponentName(getContext(), PlaybackService.class));
            future = new MediaController.Builder(getContext(), token).buildAsync();
            future.addListener(() -> {
                try {
                    controller = future.get();
                    controller.addListener(new Player.Listener() {
                        @Override public void onEvents(Player player, Player.Events events) {
                            if (events.contains(Player.EVENT_TIMELINE_CHANGED) || events.contains(Player.EVENT_MEDIA_METADATA_CHANGED)) queueChanged = true;
                            if (player.getPlaybackState() == Player.STATE_BUFFERING || player.getPlaybackState() == Player.STATE_READY) error = null;
                            emit();
                        }
                        @Override public void onPlayerError(PlaybackException e) {
                            MediaItem item=controller.getCurrentMediaItem();
                            if(item!=null && item.localConfiguration!=null && "pole".equals(item.localConfiguration.uri.getScheme())) CatalogEngine.invalidateStream(item.localConfiguration.uri.getQueryParameter("url"));
                            error = "Не удалось воспроизвести аудио: " + e.getErrorCodeName(); emit(); }
                    });
                    handler.removeCallbacks(ticker);
                    if (visible) handler.post(ticker);
                } catch (Exception e) { error = "Не удалось подключить системный плеер"; }
            }, ContextCompat.getMainExecutor(getContext()));
        });
    }
    private JSObject state(boolean includeQueue) {
        JSObject result = new JSObject();
        if (includeQueue) {
        JSArray trackIds = new JSArray();
        if (controller != null) for (int i = 0; i < controller.getMediaItemCount(); i++) trackIds.put(controller.getMediaItemAt(i).mediaId);
        result.put("trackIds", trackIds);
        JSArray songs=new JSArray();
        if(controller!=null)for(int i=0;i<controller.getMediaItemCount();i++){
            var item=controller.getMediaItemAt(i);var m=item.mediaMetadata;
            String url=item.localConfiguration==null?"":item.localConfiguration.uri.getQueryParameter("url");
            if(url==null)url="";long now=System.currentTimeMillis();
            songs.put(new JSObject().put("id",item.mediaId).put("title",String.valueOf(m.title)).put("artist",String.valueOf(m.artist)).put("genre",m.genre==null?"":m.genre.toString()).put("source",item.mediaId.startsWith("youtube_")?"youtube":item.mediaId.startsWith("soundcloud_")?"soundcloud":"local").put("sourceUrl",url).put("artwork",m.artworkUri==null?"":m.artworkUri.toString()).put("addedAt",now).put("updatedAt",now));
        }
        result.put("tracks",songs);
        }
        result.put("index", controller == null ? 0 : Math.max(0, controller.getCurrentMediaItemIndex()));
        result.put("position", controller == null ? 0 : Math.max(0, controller.getCurrentPosition()) / 1000.0);
        long duration = controller == null ? 0 : controller.getDuration();
        result.put("duration", duration == C.TIME_UNSET ? 0 : Math.max(0, duration) / 1000.0);
        result.put("playing", controller != null && controller.isPlaying());
        result.put("buffering", controller != null && controller.getPlayWhenReady() && controller.getPlaybackState() == Player.STATE_BUFFERING);
        if (error != null) result.put("error", error);
        return result;
    }
    private void emit() { if (controller != null && visible) { notifyListeners("state", state(queueChanged)); queueChanged = false; } }
    @Override protected void handleOnPause() { visible = false; handler.removeCallbacks(ticker); }
    @Override protected void handleOnResume() { visible = true; queueChanged = true; handler.removeCallbacks(ticker); handler.post(ticker); }
    private interface Action { void run() throws Exception; }
    private void execute(PluginCall call, Action action) {
        getActivity().runOnUiThread(() -> {
            if (future == null) { call.reject("Системный плеер ещё запускается"); return; }
            future.addListener(() -> {
                try { controller = future.get(); action.run(); call.resolve(); emit(); }
                catch (Exception e) { call.reject(e.getMessage() == null ? "Ошибка аудиоплеера" : e.getMessage()); }
            }, ContextCompat.getMainExecutor(getContext()));
        });
    }
    @PluginMethod public void setQueue(PluginCall call) { execute(call, () -> {
        JSArray tracks = call.getArray("tracks");
        if (tracks == null || tracks.length() == 0) throw new IllegalArgumentException("Очередь пуста");
        try { String selected = tracks.getJSONObject(Math.max(0, Math.min(tracks.length()-1, call.getInt("index", 0)))).getString("url"); StreamPreloader.prioritize(Uri.parse(selected).getQueryParameter("url")); } catch (Exception ignored) {}
        PlaybackTrace.begin(tracks.getJSONObject(Math.max(0, Math.min(tracks.length()-1, call.getInt("index", 0)))).getString("id"), call.getLong("requestedAt", System.currentTimeMillis()));
        List<MediaItem> items = new ArrayList<>();
        for (int i = 0; i < tracks.length(); i++) {
            JSONObject track = tracks.getJSONObject(i);
            NativeEffects.remember(getContext(),track.getString("id"),track.optJSONObject("effects"));
            Uri uri = Uri.parse(track.getString("url"));
            if (!"https".equals(uri.getScheme()) && !"file".equals(uri.getScheme()) && !"content".equals(uri.getScheme()) && !("pole".equals(uri.getScheme()) && "audio".equals(uri.getHost())) && !("http".equals(uri.getScheme()) && isPrivateHost(uri.getHost()))) throw new IllegalArgumentException("Нужен HTTPS или локальный аудиофайл");
            MediaMetadata.Builder metadata = new MediaMetadata.Builder().setTitle(track.optString("title")).setArtist(track.optString("artist")).setGenre(track.optString("genre"));
            String artwork = track.optString("artwork", "");
            if (artwork.startsWith("https://")) metadata.setArtworkUri(Uri.parse(artwork));
            items.add(new MediaItem.Builder().setMediaId(track.getString("id")).setUri(uri).setMediaMetadata(metadata.build()).build());
        }
        error = null;
        controller.setRepeatMode(repeatMode(call.getString("repeat", "off")));
        controller.setMediaItems(items, call.getInt("index", 0), (long)(call.getDouble("position", 0.0) * 1000));
        PlaybackService.preview(call.getInt("previewSeconds",0));
        controller.prepare(); controller.play();
    }); }
    private boolean isPrivateHost(String host) {
        if (host == null) return false;
        if (host.equals("localhost")) return true;
        String[] p = host.split("\\.");
        if (p.length != 4) return false;
        try {
            for (String part : p) if (!part.matches("[0-9]{1,3}") || Integer.parseInt(part) > 255) return false;
            int a = Integer.parseInt(p[0]), b = Integer.parseInt(p[1]);
            return a == 10 || a == 127 || (a == 172 && b >= 16 && b <= 31) || (a == 192 && b == 168) || (a == 169 && b == 254);
        } catch (NumberFormatException e) { return false; }
    }
    private int repeatMode(String value) { return "one".equals(value) ? Player.REPEAT_MODE_ONE : "all".equals(value) ? Player.REPEAT_MODE_ALL : Player.REPEAT_MODE_OFF; }
    @PluginMethod public void play(PluginCall call) { execute(call, () -> { error = null; if (controller.getPlaybackState() == Player.STATE_IDLE) controller.prepare(); controller.play(); }); }
    @PluginMethod public void pause(PluginCall call) { execute(call, () -> controller.pause()); }
    @PluginMethod public void stop(PluginCall call) { execute(call, () -> { controller.stop(); controller.clearMediaItems(); error = null; }); }
    @PluginMethod public void seek(PluginCall call) { execute(call, () -> controller.seekTo((long)(call.getDouble("position", 0.0) * 1000))); }
    @PluginMethod public void next(PluginCall call) { execute(call, () -> { if (controller.hasNextMediaItem()) controller.seekToNextMediaItem(); else { controller.pause(); controller.seekTo(0); } }); }
    @PluginMethod public void previous(PluginCall call) { execute(call, () -> { if (controller.getCurrentPosition() > 3000 || !controller.hasPreviousMediaItem()) controller.seekTo(0); else controller.seekToPreviousMediaItem(); }); }
    @PluginMethod public void getAudioRoute(PluginCall call){call.resolve(new JSObject().put("name",AudioProfiles.route(getContext())));}
    @PluginMethod public void setAudioProfiles(PluginCall call){AudioProfiles.profiles=call.getObject("profiles",new JSObject());getContext().getSharedPreferences("pole-audio",0).edit().putString("profiles",AudioProfiles.profiles.toString()).apply();AudioProfiles.current="";AudioProfiles.tick(getContext());call.resolve();}
    @PluginMethod public void configureDiscovery(PluginCall call){NativeRadio.preferences=call.getData();call.resolve();}
    @PluginMethod public void configureAudio(PluginCall call) {
        try {NativeEffects.defaults(getContext(),call.getObject("defaultEffects"));NativeEffects.remember(getContext(),call.getString("trackId"),call.getObject("trackEffects"));var raw=call.getArray("eq");if(raw==null||raw.length()!=10)throw new IllegalArgumentException("Нужно 10 полос");double[] gains=new double[10];for(int i=0;i<10;i++){gains[i]=raw.getDouble(i);if(!Double.isFinite(gains[i])||Math.abs(gains[i])>12)throw new IllegalArgumentException("Некорректное усиление");}NativeCrossfade.seconds=Math.max(0,Math.min(12,call.getDouble("crossfade",0.0)));PoleAudioProcessor.settings=new PoleAudioProcessor.Config(gains,call.getBoolean("eqEnabled",false),call.getBoolean("normalize",false));PoleAudioProcessor.preampDb=clamp(call.getDouble("preamp",0.0),-24,12);PoleAudioProcessor.autoPreamp=call.getBoolean("autoPreamp",true);
        PoleAudioProcessor.reverb=clamp(call.getDouble("reverb",0.0),0,1);PoleAudioProcessor.room=clamp(call.getDouble("room",1.5),.1,5);PoleAudioProcessor.spatial=clamp(call.getDouble("spatial",0.0),0,1);PoleAudioProcessor.bassDb=clamp(call.getDouble("bass",0.0),0,12);
        final float rate=(float)clamp(call.getDouble("rate",1.0),.5,2),pitch=(float)Math.pow(2,clamp(call.getDouble("pitch",0.0),-12,12)/12);
        PlaybackService.playbackParameters=new androidx.media3.common.PlaybackParameters(rate,pitch);
        AudioProfiles.tick(getContext());execute(call,()->controller.setPlaybackParameters(PlaybackService.playbackParameters));}catch(Exception e){call.reject(e.getMessage());}
    }
    private static double clamp(double x,double min,double max){return Double.isFinite(x)?Math.max(min,Math.min(max,x)):min;}
    @PluginMethod public void setVolume(PluginCall call) { execute(call, () -> controller.setVolume(Math.max(0, Math.min(1, call.getFloat("volume", 1f))))); }
    @PluginMethod public void setRepeat(PluginCall call) { execute(call, () -> controller.setRepeatMode(repeatMode(call.getString("repeat", "off")))); }
    @PluginMethod public void setSleep(PluginCall call) { execute(call, () -> {
        double seconds = call.getDouble("seconds", 0.0);
        PlaybackService.scheduleSleep(seconds<0 ? -1 : (long)(Math.max(0, seconds) * 1000));
    }); }
    @PluginMethod public void getState(PluginCall call) { getActivity().runOnUiThread(() -> {
        if (future == null) { call.resolve(state(true)); return; }
        future.addListener(() -> { try { controller = future.get(); call.resolve(state(true)); } catch (Exception e) { call.reject("Системный плеер недоступен"); } }, ContextCompat.getMainExecutor(getContext()));
    }); }
    @PluginMethod public void getPlaybackTimings(PluginCall call) { call.resolve(new JSObject().put("samples", PlaybackTrace.read())); }
    @PluginMethod public void configureScrobbling(PluginCall call){NativeScrobbles.configure(getContext(),call.getBoolean("listenbrainz",false),call.getBoolean("lastfm",false));call.resolve();}
    @PluginMethod public void getScrobbles(PluginCall call){call.resolve(new JSObject().put("records",NativeScrobbles.read(getContext())));}
    @PluginMethod public void acknowledgeScrobbles(PluginCall call){try{NativeScrobbles.acknowledge(getContext(),call.getArray("ids",new JSArray()));call.resolve();}catch(Exception e){call.reject(e.getMessage());}}
    @PluginMethod public void getListening(PluginCall call) {
        try { call.resolve(new JSObject().put("records", ListeningStats.read(getContext()))); }
        catch (Exception error) { call.reject("Не удалось прочитать статистику"); }
    }
    @Override protected void handleOnDestroy() { handler.removeCallbacksAndMessages(null); if (future != null) MediaController.releaseFuture(future); }
}
