package app.pole.music;
import android.content.Context;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import org.json.*;
final class AudioProfiles {
    static volatile JSONObject profiles=new JSONObject();
    static volatile String current="";
    static String route(Context context){AudioDeviceInfo selected=null;int best=-1;for(var d:context.getSystemService(AudioManager.class).getDevices(AudioManager.GET_DEVICES_OUTPUTS)){int type=d.getType();int rank=(type==AudioDeviceInfo.TYPE_BLUETOOTH_A2DP||type==AudioDeviceInfo.TYPE_BLE_HEADSET)?3:(type==AudioDeviceInfo.TYPE_WIRED_HEADPHONES||type==AudioDeviceInfo.TYPE_WIRED_HEADSET||type==AudioDeviceInfo.TYPE_USB_HEADSET)?2:type==AudioDeviceInfo.TYPE_BUILTIN_SPEAKER?1:0;if(rank>best){best=rank;selected=d;}}return selected==null?"Default":selected.getType()+" · "+selected.getProductName();}
    static void tick(Context context){String next=route(context);if(next.equals(current))return;current=next;JSONObject profile=profiles.optJSONObject(next);if(profile==null)return;try{double[] eq=new double[10];JSONArray values=profile.getJSONArray("eq");for(int i=0;i<10;i++)eq[i]=Math.max(-12,Math.min(12,values.getDouble(i)));PoleAudioProcessor.settings=new PoleAudioProcessor.Config(eq,profile.optBoolean("eqEnabled"),profile.optBoolean("normalize"));}catch(Exception ignored){}}
}
