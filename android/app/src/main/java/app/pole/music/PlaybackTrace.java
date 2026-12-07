package app.pole.music;

import android.os.SystemClock;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.util.ArrayDeque;

/** In-memory diagnostics only: requested track -> first audio output callback. */
final class PlaybackTrace {
    private static final ArrayDeque<JSObject> samples = new ArrayDeque<>();
    private static String current;
    private static long started;
    private static JSObject sample;
    static synchronized void begin(String id, long requestedAt) {
        current = id;
        long bridgeTime = Math.max(0, Math.min(30000, System.currentTimeMillis() - requestedAt));
        started = SystemClock.elapsedRealtime() - bridgeTime;
        sample = new JSObject().put("id",id).put("bridgeMs",bridgeTime);
        samples.add(sample); while (samples.size() > 50) samples.removeFirst();
    }
    static synchronized void audible(String id) {
        if (sample != null && id.equals(current) && !sample.has("firstAudioMs"))
            sample.put("firstAudioMs", SystemClock.elapsedRealtime() - started);
    }
    static synchronized JSArray read() { JSArray result = new JSArray(); for (JSObject row : samples) result.put(row); return result; }
}
