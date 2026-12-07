package app.pole.music;
import java.nio.ByteBuffer;
import androidx.media3.common.C;
import androidx.media3.common.audio.BaseAudioProcessor;
import androidx.media3.common.audio.AudioProcessor;
import androidx.media3.common.util.UnstableApi;

/** Ten peaking filters and conservative RMS gain control, before player volume. */
@UnstableApi
final class PoleAudioProcessor extends BaseAudioProcessor {
    static volatile Config settings=new Config(new double[10],false,false);
    static final class Config {final double[] gains;final boolean eq,normalize;Config(double[] g,boolean e,boolean n){gains=g.clone();eq=e;normalize=n;}}
    private Config applied;
    private double[][] coefficients=new double[10][5];
    private double[][][] memory;
    private double[] frame;
    private double power=.015,level=1,preamp=1;
    @Override protected AudioFormat onConfigure(AudioFormat format) throws AudioProcessor.UnhandledAudioFormatException {
        if(format.encoding!=C.ENCODING_PCM_16BIT)throw new AudioProcessor.UnhandledAudioFormatException(format);
        memory=new double[format.channelCount][10][2];frame=new double[format.channelCount];applied=null;return format;
    }
    private void configure(){Config c=settings;if(applied==c)return;double max=0;int[] frequencies={32,64,125,250,500,1000,2000,4000,8000,16000};
        for(int i=0;i<10;i++){double gain=c.eq?c.gains[i]:0;max=Math.max(max,gain);double a=Math.pow(10,gain/40),w=2*Math.PI*Math.min(frequencies[i],inputAudioFormat.sampleRate*.45)/inputAudioFormat.sampleRate,alpha=Math.sin(w)/2,cos=Math.cos(w),a0=1+alpha/a;coefficients[i]=new double[]{(1+alpha*a)/a0,-2*cos/a0,(1-alpha*a)/a0,-2*cos/a0,(1-alpha/a)/a0};}
        preamp=Math.pow(10,-max/20);applied=c;
    }
    @Override public void queueInput(ByteBuffer input){if(!input.hasRemaining())return;configure();ByteBuffer output=replaceOutputBuffer(input.remaining());if(!applied.eq&&!applied.normalize){output.put(input);output.flip();return;}int channels=inputAudioFormat.channelCount;double smooth=Math.exp(-1.0/(inputAudioFormat.sampleRate*.35));
        while(input.remaining()>=channels*2){double energy=0;for(int ch=0;ch<channels;ch++){double v=input.getShort()/32768.0*preamp;for(int b=0;b<10;b++){double[] c=coefficients[b],m=memory[ch][b];double y=c[0]*v+m[0];m[0]=c[1]*v-c[3]*y+m[1];m[1]=c[2]*v-c[4]*y;v=y;}frame[ch]=v;energy+=v*v;}
            power=smooth*power+(1-smooth)*energy/channels;
            double desired=applied.normalize?Math.max(.25,Math.min(2,.12/Math.sqrt(Math.max(.00001,power)))):1;
            if(power<.00001&&applied.normalize)desired=Math.min(1,desired);
            double speed=desired<level?.001:.00002;level+=speed*(desired-level);
            for(double v:frame)output.putShort((short)Math.round(Math.max(-.98,Math.min(.98,v*level))*32767));
        }output.flip();
    }
    @Override protected void onFlush(){power=.015;level=1;if(memory!=null)for(var channel:memory)for(var band:channel)java.util.Arrays.fill(band,0);}
}
