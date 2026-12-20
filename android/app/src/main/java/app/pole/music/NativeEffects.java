package app.pole.music;
import android.content.Context;
import androidx.media3.common.Player;
import androidx.media3.common.PlaybackParameters;
import org.json.JSONObject;

/** Track overrides are available to the service while the WebView is suspended. */
final class NativeEffects {
    private static JSONObject defaults=new JSONObject(),tracks=new JSONObject();
    static synchronized void initialize(Context context){try{var prefs=context.getSharedPreferences("pole-audio",0);defaults=new JSONObject(prefs.getString("defaultEffects","{}"));tracks=new JSONObject(prefs.getString("trackEffects","{}"));}catch(Exception ignored){defaults=new JSONObject();tracks=new JSONObject();}}
    static synchronized void defaults(Context context,JSONObject value){if(value==null)return;defaults=value;context.getSharedPreferences("pole-audio",0).edit().putString("defaultEffects",value.toString()).apply();}
    static synchronized void remember(Context context,String id,JSONObject value){if(id==null||id.isEmpty()||(value==null&&!tracks.has(id))||(value!=null&&value.toString().equals(String.valueOf(tracks.optJSONObject(id)))))return;try{if(value==null)tracks.remove(id);else tracks.put(id,value);context.getSharedPreferences("pole-audio",0).edit().putString("trackEffects",tracks.toString()).apply();}catch(Exception ignored){}}
    private static double number(JSONObject data,String key,double fallback,double min,double max){double value=data.optDouble(key,fallback);return Double.isFinite(value)?Math.max(min,Math.min(max,value)):fallback;}
    static synchronized void apply(Player player,boolean primary){var item=player.getCurrentMediaItem();JSONObject effect=item==null?null:tracks.optJSONObject(item.mediaId);if(effect==null)effect=defaults;float rate=(float)number(effect,"rate",1,.5,2),pitch=(float)Math.pow(2,number(effect,"pitch",0,-12,12)/12);player.setPlaybackParameters(new PlaybackParameters(rate,pitch));if(!primary)return;
        PoleAudioProcessor.reverb=number(effect,"reverb",0,0,1);PoleAudioProcessor.room=number(effect,"room",1.5,.1,5);PoleAudioProcessor.spatial=number(effect,"spatial",0,0,1);PoleAudioProcessor.bassDb=number(effect,"bass",0,0,12);
    }
}
