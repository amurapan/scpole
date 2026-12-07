package app.pole.music;
import android.content.*;
import android.net.Uri;
import androidx.media3.common.*;
import androidx.media3.common.audio.AudioProcessor;
import androidx.media3.session.*;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.*;
import org.junit.runner.RunWith;
import java.nio.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;
import static org.junit.Assert.*;
@RunWith(AndroidJUnit4.class)
public class AudioFeaturesTest {
    static byte[] tone(int seconds,int amplitude){ByteBuffer b=ByteBuffer.allocate(16000*seconds*2).order(ByteOrder.LITTLE_ENDIAN);for(int i=0;i<16000*seconds;i++)b.putShort((short)(Math.sin(i*2*Math.PI*440/16000)*amplitude));return b.array();}
    @Test public void disabledProcessingIsBitExactAndNormalizationIsBounded() throws Exception {
        PoleAudioProcessor p=new PoleAudioProcessor();PoleAudioProcessor.settings=new PoleAudioProcessor.Config(new double[10],false,false);p.configure(new AudioProcessor.AudioFormat(16000,1,C.ENCODING_PCM_16BIT));p.flush();byte[] original=tone(1,30000);p.queueInput(ByteBuffer.wrap(original).order(ByteOrder.LITTLE_ENDIAN));ByteBuffer output=p.getOutput();byte[] actual=new byte[output.remaining()];output.get(actual);assertArrayEquals(original,actual);p.queueInput(AudioProcessor.EMPTY_BUFFER);
        PoleAudioProcessor.settings=new PoleAudioProcessor.Config(new double[10],false,true);p.flush();p.queueInput(ByteBuffer.wrap(tone(3,30000)).order(ByteOrder.LITTLE_ENDIAN));output=p.getOutput().order(ByteOrder.LITTLE_ENDIAN);double energy=0;int count=0;while(output.hasRemaining()){short v=output.getShort();assertTrue(Math.abs((int)v)<=32113);if(output.remaining()<32000){energy+=(double)v*v;count++;}}assertTrue("Loud input attenuated",Math.sqrt(energy/count)<10000);p.reset();PoleAudioProcessor.settings=new PoleAudioProcessor.Config(new double[10],false,false);
    }
    private java.io.File wav(Context context,String name,int seconds)throws Exception{byte[] pcm=tone(seconds,2000);ByteBuffer header=ByteBuffer.allocate(44+pcm.length).order(ByteOrder.LITTLE_ENDIAN);header.put("RIFF".getBytes()).putInt(36+pcm.length).put("WAVEfmt ".getBytes()).putInt(16).putShort((short)1).putShort((short)1).putInt(16000).putInt(32000).putShort((short)2).putShort((short)16).put("data".getBytes()).putInt(pcm.length).put(pcm);java.io.File file=new java.io.File(context.getFilesDir(),name);Files.write(file.toPath(),header.array());return file;}
    @Test public void crossfadeAdvancesEarlyAndPauseStopsBothPlayers() throws Exception {
        var instrumentation=InstrumentationRegistry.getInstrumentation();var context=instrumentation.getTargetContext();instrumentation.startActivitySync(new Intent(context,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));instrumentation.waitForIdleSync();
        var first=wav(context,"fade-first.wav",12);var second=wav(context,"fade-second.wav",20);MediaController[] controller=new MediaController[1];CountDownLatch ready=new CountDownLatch(1),playing=new CountDownLatch(1),advanced=new CountDownLatch(1);long[] time=new long[2];NativeCrossfade.seconds=2;
        instrumentation.runOnMainSync(()->{var future=new MediaController.Builder(context,new SessionToken(context,new ComponentName(context,PlaybackService.class))).buildAsync();future.addListener(()->{try{controller[0]=future.get();controller[0].addListener(new Player.Listener(){@Override public void onIsPlayingChanged(boolean p){if(p&&time[0]==0){time[0]=android.os.SystemClock.elapsedRealtime();playing.countDown();}}@Override public void onMediaItemTransition(MediaItem item,int reason){if(item!=null&&item.mediaId.equals("local_second")){time[1]=android.os.SystemClock.elapsedRealtime();advanced.countDown();}}});controller[0].setMediaItems(List.of(new MediaItem.Builder().setMediaId("local_first").setUri(Uri.fromFile(first)).build(),new MediaItem.Builder().setMediaId("local_second").setUri(Uri.fromFile(second)).build()));NativeCrossfade.seconds=2;controller[0].prepare();controller[0].play();ready.countDown();}catch(Exception e){throw new RuntimeException(e);}},androidx.core.content.ContextCompat.getMainExecutor(context));});
        try{assertTrue("Connected",ready.await(15,TimeUnit.SECONDS));assertTrue("Playing",playing.await(15,TimeUnit.SECONDS));assertTrue("Advanced",advanced.await(20,TimeUnit.SECONDS));android.util.Log.i("PoleTransitionTest","Elapsed="+(time[1]-time[0])+", setting="+NativeCrossfade.seconds);assertTrue("Incoming song begins before the first ends",time[1]-time[0]<11800);instrumentation.runOnMainSync(()->controller[0].pause());Thread.sleep(300);instrumentation.runOnMainSync(()->assertFalse(controller[0].isPlaying()));}finally{NativeCrossfade.seconds=0;instrumentation.runOnMainSync(()->{if(controller[0]!=null){controller[0].stop();controller[0].clearMediaItems();controller[0].release();}});first.delete();second.delete();}
    }
}
