package app.pole.music;
import android.Manifest;
import android.content.Intent;
import android.media.projection.MediaProjectionManager;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.net.*;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name="PoleRecognition",permissions={@Permission(alias="audio",strings={Manifest.permission.RECORD_AUDIO})})
public class PoleRecognitionPlugin extends Plugin {
    @Override protected void handleOnNewIntent(Intent intent) {
        if(intent.getBooleanExtra("recognize",false)) {
            intent.removeExtra("recognize");
            notifyListeners("recognize",new JSObject(),true);
        }
    }
    private volatile HttpURLConnection matching;
    private volatile PluginCall pendingCapture;
    @PluginMethod public void launchAction(PluginCall call){boolean requested=getActivity().getIntent().getBooleanExtra("recognize",false);getActivity().getIntent().removeExtra("recognize");call.resolve(new JSObject().put("recognize",requested));}
    @PluginMethod public void capture(PluginCall call){if(pendingCapture!=null||RecognitionService.result!=null){call.reject("Распознавание уже запущено");return;}pendingCapture=call;if(getPermissionState("audio")!=PermissionState.GRANTED){requestPermissionForAlias("audio",call,"audioPermission");return;}begin(call);}
    @PermissionCallback private void audioPermission(PluginCall call){if(call!=pendingCapture)return;if(getPermissionState("audio")!=PermissionState.GRANTED){pendingCapture=null;call.reject("Разреши доступ к микрофону для распознавания");return;}begin(call);}
    private void begin(PluginCall call){if(call.getBoolean("device",false)){if(android.os.Build.VERSION.SDK_INT<29){pendingCapture=null;call.reject("Нужен Android 10 или новее");return;}startActivityForResult(call,getContext().getSystemService(MediaProjectionManager.class).createScreenCaptureIntent(),"projectionPermission");}else start(call,null);}
    @ActivityCallback private void projectionPermission(PluginCall call,ActivityResult result){if(call==null||call!=pendingCapture)return;if(result.getResultCode()!=android.app.Activity.RESULT_OK){pendingCapture=null;call.reject("Захват звука отменён");return;}start(call,result);}
    private synchronized void start(PluginCall call,ActivityResult projection){
        if(pendingCapture!=call)return;
        RecognitionService.result=(pcm,error)->{if(pendingCapture!=call)return;pendingCapture=null;if(error!=null)call.reject(error);else call.resolve(new JSObject().put("pcm",android.util.Base64.encodeToString(pcm,android.util.Base64.NO_WRAP)));};
        Intent intent=new Intent(getContext(),RecognitionService.class).putExtra("device",projection!=null);
        if(projection!=null)intent.putExtra("code",projection.getResultCode()).putExtra("data",projection.getData());
        try{androidx.core.content.ContextCompat.startForegroundService(getContext(),intent);}catch(Exception e){RecognitionService.result=null;pendingCapture=null;call.reject(e.getMessage());}
    }
    @PluginMethod public synchronized void cancel(PluginCall call){PluginCall pending=pendingCapture;pendingCapture=null;if(pending!=null)pending.reject("Распознавание отменено");if(matching!=null)matching.disconnect();getContext().stopService(new Intent(getContext(),RecognitionService.class));call.resolve();}
    @PluginMethod public void match(PluginCall call){
        String uri=call.getString("uri","");double ms=call.getDouble("samplems",0.0);
        if(!uri.startsWith("data:audio/vnd.shazam.sig;base64,")||uri.length()>100000||ms<1000||ms>20000){call.reject("Некорректный отпечаток");return;}
        new Thread(()->{HttpURLConnection connection=null;try{
            String endpoint="https://amp.shazam.com/discovery/v5/en/US/android/-/tag/"+java.util.UUID.randomUUID()+"/"+java.util.UUID.randomUUID()+"?sync=true&webv3=true&sampling=true&shazamapiversion=v3";
            connection=(HttpURLConnection)new URL(endpoint).openConnection();matching=connection;connection.setConnectTimeout(10000);connection.setReadTimeout(20000);connection.setRequestMethod("POST");connection.setDoOutput(true);connection.setRequestProperty("Content-Type","application/json");connection.setRequestProperty("User-Agent","Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36");connection.setRequestProperty("X-Shazam-Platform","IPHONE");
            long timestamp=System.currentTimeMillis()/1000;
            var payload=new JSObject().put("signature",new JSObject().put("uri",uri).put("samplems",ms).put("timestamp",timestamp)).put("timestamp",timestamp).put("timezone","UTC");
            try(var out=connection.getOutputStream()){out.write(payload.toString().getBytes(StandardCharsets.UTF_8));}
            if(connection.getResponseCode()!=200)throw new java.io.IOException("Сервис распознавания временно недоступен");
            try(var in=connection.getInputStream()){byte[] data=BoundedInput.read(in,1024*1024+1);if(data.length>1024*1024)throw new java.io.IOException("Ответ слишком большой");call.resolve(new JSObject(new String(data,StandardCharsets.UTF_8)));}
        }catch(Exception e){call.reject(e.getMessage());}finally{if(connection!=null)connection.disconnect();if(matching==connection)matching=null;}},"pole-match").start();
    }
    @Override protected void handleOnDestroy(){getContext().stopService(new Intent(getContext(),RecognitionService.class));RecognitionService.result=null;}
}
