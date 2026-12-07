package app.pole.music;

import android.net.Uri;
import androidx.media3.datasource.DataSpec;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.net.ServerSocket;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class StreamPreloadTest {
    @Test public void preloaderStoresRealAudioAndPlaybackCanReadItWithNetworkUnavailable() throws Exception {
        var instrumentation = InstrumentationRegistry.getInstrumentation();
        var context = instrumentation.getTargetContext();
        instrumentation.startActivitySync(new android.content.Intent(context, MainActivity.class).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK));
        int bytes = 16000 * 12 * 2;
        ByteBuffer audio = ByteBuffer.allocate(44 + bytes).order(ByteOrder.LITTLE_ENDIAN);
        audio.put("RIFF".getBytes(StandardCharsets.US_ASCII)).putInt(bytes + 36).put("WAVEfmt ".getBytes(StandardCharsets.US_ASCII));
        audio.putInt(16).putShort((short)1).putShort((short)1).putInt(16000).putInt(32000).putShort((short)2).putShort((short)16);
        audio.put("data".getBytes(StandardCharsets.US_ASCII)).putInt(bytes);
        for(int i = 0; i < bytes / 2; i++) audio.putShort((short)(Math.sin(i * 440 * Math.PI * 2 / 16000) * 2000));
        String canonical = "https://www.youtube.com/watch?v=preload1234";
        var field = CatalogEngine.class.getDeclaredField("streams"); field.setAccessible(true);
        @SuppressWarnings("unchecked") Map<String,CatalogEngine.StreamInfo> streams = (Map<String,CatalogEngine.StreamInfo>)field.get(null);
        var readyField = StreamPreloader.class.getDeclaredField("ready"); readyField.setAccessible(true);
        AtomicInteger requests = new AtomicInteger();
        try (ServerSocket server = new ServerSocket(0)) {
            Thread endpoint = new Thread(() -> {
                while (!server.isClosed()) try (var socket = server.accept()) {
                    requests.incrementAndGet(); socket.setSoTimeout(3000);
                    var reader = new java.io.BufferedReader(new java.io.InputStreamReader(socket.getInputStream(), StandardCharsets.US_ASCII));
                    String line; while ((line = reader.readLine()) != null && !line.isEmpty()) {}
                    var out = socket.getOutputStream();
                    out.write(("HTTP/1.1 200 OK\r\nContent-Type: audio/wav\r\nContent-Length: " + audio.capacity() + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                    out.write(audio.array()); out.flush();
                } catch (Exception ignored) {}
            }); endpoint.setDaemon(true); endpoint.start();
            String url = "http://127.0.0.1:" + server.getLocalPort() + "/tone.wav";
            var info = new CatalogEngine.StreamInfo(url, "audio/wav", Map.of()); streams.put(canonical, info);
            StreamPreloader.warm(context, canonical);
            AtomicBoolean ready = new AtomicBoolean();
            long deadline = System.currentTimeMillis() + 25000;
            while (!ready.get() && System.currentTimeMillis() < deadline) {
                instrumentation.runOnMainSync(() -> { try { ready.set(((Map<?,?>)readyField.get(null)).containsKey(canonical)); } catch (Exception e) { throw new RuntimeException(e); } });
                Thread.sleep(100);
            }
            assertTrue("Actual audio reached the preload buffer", ready.get());
            assertTrue("Preloading made a real HTTP request", requests.get() > 0);
            server.close();
            var data = StreamCache.factory(context, info).createDataSource();
            try {
                data.open(new DataSpec.Builder().setUri(Uri.parse(url)).setLength(32768).build());
                byte[] cached = new byte[32768]; int at = 0, n;
                while (at < cached.length && (n = data.read(cached, at, cached.length - at)) > 0) at += n;
                assertEquals(32768, at);
                assertArrayEquals(java.util.Arrays.copyOf(audio.array(), 32768), cached);
            } finally { data.close(); }
        } finally { CatalogEngine.invalidateStream(canonical); }
    }
}
