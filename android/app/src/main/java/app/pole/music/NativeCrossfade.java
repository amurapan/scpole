package app.pole.music;
import android.os.Handler;
import android.os.SystemClock;
import androidx.media3.common.*;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.session.MediaSession;
import java.util.function.Supplier;

/** Two decoded players, with the MediaSession following the incoming track. */
final class NativeCrossfade {
    static volatile double seconds;
    private final Handler handler;
    private final MediaSession session;
    private final Supplier<ExoPlayer> create;
    private ExoPlayer prepared,tail;
    private String expected="";
    private long started;
    private double duration;
    private float volume;
    private boolean closed;
    NativeCrossfade(Handler handler,MediaSession session,Supplier<ExoPlayer> create){this.handler=handler;this.session=session;this.create=create;handler.post(tick);}
    private String key(Player player){StringBuilder s=new StringBuilder();for(int i=0;i<player.getMediaItemCount();i++)s.append(player.getMediaItemAt(i).mediaId).append('|');return s.append(player.getCurrentMediaItemIndex()).toString();}
    private void clearPrepared(){if(prepared!=null){prepared.release();prepared=null;}}
    private void finishTail(){if(tail!=null){tail.release();tail=null;}if(!closed)session.getPlayer().setVolume(volume);}
    private final Runnable tick=new Runnable(){@Override public void run(){if(closed)return;try{update();}finally{if(!closed)handler.postDelayed(this,50);}}};
    private void update(){ExoPlayer player=(ExoPlayer)session.getPlayer();
        if(PlaybackService.sleepSoon()){if(tail!=null)finishTail();clearPrepared();return;}
        if(tail!=null){double elapsed=(SystemClock.elapsedRealtime()-started)/1000.0;if(!player.getPlayWhenReady()||Math.abs(player.getCurrentPosition()/1000.0-elapsed)>2||seconds<=0){finishTail();return;}double fraction=Math.min(1,elapsed/duration);tail.setVolume(volume*(float)Math.cos(fraction*Math.PI/2));player.setVolume(volume*(float)Math.sin(fraction*Math.PI/2));if(fraction>=1)finishTail();return;}
        if(seconds<=0||!player.isPlaying()||player.getPauseAtEndOfMediaItems()||player.getRepeatMode()!=Player.REPEAT_MODE_OFF||!player.hasNextMediaItem()){clearPrepared();return;}
        long length=player.getDuration(),left=length-player.getCurrentPosition();if(length==C.TIME_UNSET||length<seconds*2000||left>30000)return;
        String current=key(player);if(prepared!=null&&!current.equals(expected))clearPrepared();
        if(prepared==null){android.util.Log.i("PoleTransition","Preparing overlap, seconds="+seconds);expected=current;prepared=create.get();prepared.setAudioAttributes(player.getAudioAttributes(),false);prepared.setVolume(0);java.util.List<MediaItem> items=new java.util.ArrayList<>();for(int i=0;i<player.getMediaItemCount();i++)items.add(player.getMediaItemAt(i));prepared.setMediaItems(items,player.getCurrentMediaItemIndex()+1,0);prepared.prepare();}
        if(left>seconds*1000||prepared.getPlaybackState()!=Player.STATE_READY)return;
        android.util.Log.i("PoleTransition","Starting overlap, remaining="+left);ExoPlayer incoming=prepared;prepared=null;volume=player.getVolume();duration=Math.max(.1,Math.min(seconds,left/1000.0));started=SystemClock.elapsedRealtime();
        player.setAudioAttributes(player.getAudioAttributes(),false);incoming.setAudioAttributes(player.getAudioAttributes(),true);tail=player;session.setPlayer(incoming);NativeEffects.apply(incoming,true);incoming.play();ListeningStats.transition();NativeScrobbles.transition();
    }
    void close(){closed=true;handler.removeCallbacks(tick);clearPrepared();if(tail!=null){tail.release();tail=null;}}
}
