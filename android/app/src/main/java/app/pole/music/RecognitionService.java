package app.pole.music;

import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.media.*;
import android.media.projection.*;
import android.os.*;
import androidx.core.app.NotificationCompat;

/** One explicit, bounded recording. No continuous background listening. */
public class RecognitionService extends Service {
    interface Result { void complete(byte[] pcm, String error); }
    static volatile Result result;
    private volatile boolean cancelled;
    private Result callback;
    private final java.util.concurrent.atomic.AtomicBoolean finished=new java.util.concurrent.atomic.AtomicBoolean();
    private AudioRecord recorder;
    private MediaProjection projection;
    private Thread worker;
    @Override public int onStartCommand(Intent intent,int flags,int id) {
        if(intent==null){stopSelf();return START_NOT_STICKY;}
        if("cancel".equals(intent.getAction())){cancelled=true;finish(null,"Распознавание отменено");return START_NOT_STICKY;}
        if(worker!=null)return START_NOT_STICKY;
        callback=result;
        boolean device=intent.getBooleanExtra("device",false);
        NotificationManager manager=getSystemService(NotificationManager.class);
        if(Build.VERSION.SDK_INT>=26)manager.createNotificationChannel(new NotificationChannel("recognition",getString(R.string.recognition_title),NotificationManager.IMPORTANCE_LOW));
        Intent cancel=new Intent(this,RecognitionService.class).setAction("cancel");
        var notification=new NotificationCompat.Builder(this,"recognition").setSmallIcon(R.drawable.ic_recognition).setContentTitle(getString(R.string.recognition_title)).setContentText(getString(R.string.recognition_listening)).setOngoing(true).addAction(0,getString(R.string.recognition_stop),PendingIntent.getService(this,7,cancel,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT)).build();
        try {
            int type=device?ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION:ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE;
            if(Build.VERSION.SDK_INT>=30||(device&&Build.VERSION.SDK_INT>=29))startForeground(47,notification,type);
            else startForeground(47,notification);
            if(device){
                if(Build.VERSION.SDK_INT<29)throw new IllegalStateException("Для записи звука устройства нужен Android 10 или новее");
                Intent data=intent.getParcelableExtra("data");
                projection=getSystemService(MediaProjectionManager.class).getMediaProjection(intent.getIntExtra("code",0),data);
                projection.registerCallback(new MediaProjection.Callback(){@Override public void onStop(){cancelled=true;}},new Handler(getMainLooper()));
            }
            worker=new Thread(()->record(device),"pole-recognition");worker.start();
        } catch(Exception e){finish(null,e.getMessage());}
        return START_NOT_STICKY;
    }
    private void record(boolean device){
        byte[] pcm=new byte[16000*2*12];int offset=0;
        try {
            var format=new AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(16000).setChannelMask(AudioFormat.CHANNEL_IN_MONO).build();
            var builder=new AudioRecord.Builder().setAudioFormat(format).setBufferSizeInBytes(Math.max(8192,AudioRecord.getMinBufferSize(16000,AudioFormat.CHANNEL_IN_MONO,AudioFormat.ENCODING_PCM_16BIT)*2));
            if(device)builder.setAudioPlaybackCaptureConfig(new AudioPlaybackCaptureConfiguration.Builder(projection).addMatchingUsage(AudioAttributes.USAGE_MEDIA).addMatchingUsage(AudioAttributes.USAGE_GAME).build());
            else builder.setAudioSource(MediaRecorder.AudioSource.VOICE_RECOGNITION);
            recorder=builder.build();recorder.startRecording();
            long deadline=SystemClock.elapsedRealtime()+16000;
            while(!cancelled&&offset<pcm.length&&SystemClock.elapsedRealtime()<deadline){int n=recorder.read(pcm,offset,Math.min(4096,pcm.length-offset),AudioRecord.READ_NON_BLOCKING);if(n<0)throw new IllegalStateException("Не удалось записать звук");if(n==0){Thread.sleep(20);continue;}offset+=n;}
            if(cancelled)throw new IllegalStateException("Распознавание отменено");
            if(offset<32000)throw new IllegalStateException("Недостаточно звука для распознавания");
            finish(java.util.Arrays.copyOf(pcm,offset),null);
        }catch(Exception e){finish(null,e.getMessage());}
        finally{if(recorder!=null){try{recorder.stop();}catch(Exception ignored){}recorder.release();recorder=null;}if(projection!=null){projection.stop();projection=null;}}
    }
    private void finish(byte[] pcm,String error){if(!finished.compareAndSet(false,true))return;if(result==callback)result=null;if(callback!=null)callback.complete(pcm,error);stopForeground(STOP_FOREGROUND_REMOVE);stopSelf();}
    @Override public void onDestroy(){cancelled=true;super.onDestroy();}
    @Override public IBinder onBind(Intent intent){return null;}
}
