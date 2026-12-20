package app.pole.music;
import android.content.Context;
import androidx.media3.common.Player;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.UUID;

/** Durable scrobbles counted by the playback service, including screen-off playback. */
final class NativeScrobbles {
    private static String current="";
    private static double heard;
    private static long clock,previousPosition,startedAt;
    private static boolean sent,transition=true;
    static synchronized void transition(){transition=true;}
    static synchronized void configure(Context c,boolean listenbrainz,boolean lastfm){c.getSharedPreferences("pole-scrobbles",0).edit().putBoolean("listenbrainz",listenbrainz).putBoolean("lastfm",lastfm).apply();}
    static synchronized void sample(Context c,Player p){
        long now=android.os.SystemClock.elapsedRealtime(),position=p.getCurrentPosition();double elapsed=clock==0?0:(now-clock)/1000.0;clock=now;var item=p.getCurrentMediaItem();if(item==null||item.mediaId.startsWith("pole_take_"))return;
        if(transition||!current.equals(item.mediaId)){current=item.mediaId;heard=0;sent=false;startedAt=System.currentTimeMillis()/1000;previousPosition=position;transition=false;}
        double advanced=(position-previousPosition)/1000.0;previousPosition=position;
        if(p.isPlaying()&&elapsed>0&&elapsed<=5&&advanced>0&&advanced<=elapsed*p.getPlaybackParameters().speed+1)heard+=elapsed;
        long duration=p.getDuration();if(sent||duration<=30000||heard<Math.min(240,duration/2000.0))return;sent=true;
        var settings=c.getSharedPreferences("pole-scrobbles",0);String artist=item.mediaMetadata.artist==null?"":item.mediaMetadata.artist.toString();if(artist.isEmpty())return;
        try{JSONArray queue=read(c);for(String provider:new String[]{"listenbrainz","lastfm"})if(settings.getBoolean(provider,false))queue.put(new JSONObject().put("id",UUID.randomUUID().toString()+"-"+provider).put("provider",provider).put("title",item.mediaMetadata.title==null?"":item.mediaMetadata.title.toString()).put("artist",artist).put("album",item.mediaMetadata.albumTitle==null?"":item.mediaMetadata.albumTitle.toString()).put("duration",duration/1000.0).put("timestamp",startedAt));settings.edit().putString("pending",queue.toString()).commit();}catch(Exception ignored){}
    }
    static synchronized JSONArray read(Context c){try{return new JSONArray(c.getSharedPreferences("pole-scrobbles",0).getString("pending","[]"));}catch(Exception ignored){return new JSONArray();}}
    static synchronized void acknowledge(Context c,JSONArray ids)throws Exception{java.util.HashSet<String> accepted=new java.util.HashSet<>();for(int i=0;i<ids.length();i++)accepted.add(ids.getString(i));JSONArray old=read(c),next=new JSONArray();for(int i=0;i<old.length();i++){JSONObject item=old.getJSONObject(i);if(!accepted.contains(item.getString("id")))next.put(item);}c.getSharedPreferences("pole-scrobbles",0).edit().putString("pending",next.toString()).commit();}
}
