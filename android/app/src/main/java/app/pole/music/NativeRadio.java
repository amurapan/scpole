package app.pole.music;
import android.content.Context;
import android.net.Uri;
import android.os.Handler;
import androidx.media3.common.*;
import org.json.*;
import java.util.*;
import java.util.concurrent.Executors;

/** Refill in the playback service, including when the WebView is suspended. */
final class NativeRadio {
    static volatile JSONObject preferences=new JSONObject();
    private final java.util.concurrent.ExecutorService worker=Executors.newSingleThreadExecutor();
    private volatile boolean closed;private boolean pending;private long lastAttempt;
    void tick(Context context,Player player,Handler handler){
        if(!preferences.optBoolean("autoplay")||pending||!player.getPlayWhenReady()||player.getRepeatMode()!=Player.REPEAT_MODE_OFF||player.getMediaItemCount()>=500||player.getCurrentMediaItemIndex()!=player.getMediaItemCount()-1)return;
        long duration=player.getDuration();if(duration==C.TIME_UNSET||duration-player.getCurrentPosition()>90000||System.currentTimeMillis()-lastAttempt<60000)return;
        var seed=player.getCurrentMediaItem();if(seed==null)return;String artist=String.valueOf(seed.mediaMetadata.artist);if(artist.length()<2)return;
        pending=true;lastAttempt=System.currentTimeMillis();JSONObject prefs=preferences;
        worker.execute(()->{List<MediaItem> found=new ArrayList<>();try{
            for(String source:new String[]{"youtube","soundcloud"}){try{
                JSONArray entries=new JSONObject(CatalogEngine.search(context,artist,source,UUID.randomUUID().toString())).getJSONArray("entries");
                for(int i=0;i<entries.length();i++){JSONObject e=entries.getJSONObject(i);String title=e.optString("title"),author=e.optString("uploader");
                    if(prefs.optBoolean("avoidLive")&&title.toLowerCase(Locale.ROOT).matches(".*\\blive\\b.*"))continue;
                    JSONArray blocked=prefs.optJSONArray("blockedArtists");boolean skip=false;if(blocked!=null)for(int b=0;b<blocked.length();b++)if(author.equalsIgnoreCase(blocked.optString(b)))skip=true;if(skip)continue;
                    String url=source.equals("youtube")?"https://www.youtube.com/watch?v="+e.getString("id"):e.getString("webpage_url");url=CatalogEngine.canonical(url);
                    String id;if(source.equals("youtube"))id="youtube_"+e.getString("id");else{StringBuilder hash=new StringBuilder();for(byte v:java.security.MessageDigest.getInstance("SHA-256").digest(url.getBytes(java.nio.charset.StandardCharsets.UTF_8)))hash.append(String.format("%02x",v));id="soundcloud_"+hash.substring(0,32);}
                    String image=e.optString("thumbnail");JSONArray thumbs=e.optJSONArray("thumbnails");if(image.isEmpty()&&thumbs!=null&&thumbs.length()>0)image=thumbs.getJSONObject(thumbs.length()-1).optString("url");
                    var metadata=new MediaMetadata.Builder().setTitle(title).setArtist(author).setGenre(e.optString("genre"));if(image.startsWith("https://"))metadata.setArtworkUri(Uri.parse(image));
                    found.add(new MediaItem.Builder().setMediaId(id).setUri(new Uri.Builder().scheme("pole").authority("audio").appendQueryParameter("url",url).build()).setMediaMetadata(metadata.build()).build());
                }
            }catch(Exception ignored){}}
        }finally{handler.post(()->{pending=false;if(closed)return;if(!preferences.optBoolean("autoplay")||player.getCurrentMediaItem()==null||!player.getCurrentMediaItem().mediaId.equals(seed.mediaId)||!player.getPlayWhenReady())return;Set<String> ids=new HashSet<>(),titles=new HashSet<>();for(int i=0;i<player.getMediaItemCount();i++){var m=player.getMediaItemAt(i);ids.add(m.mediaId);titles.add(String.valueOf(m.mediaMetadata.title).toLowerCase(Locale.ROOT));}List<MediaItem> additions=new ArrayList<>();for(var m:found)if(ids.add(m.mediaId)&&titles.add(String.valueOf(m.mediaMetadata.title).toLowerCase(Locale.ROOT))){additions.add(m);if(additions.size()==20)break;}player.addMediaItems(additions);});}});
    }
    void close(){closed=true;worker.shutdownNow();}
}
