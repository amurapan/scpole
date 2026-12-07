package app.pole.music;

import android.content.ComponentName;
import android.net.Uri;
import androidx.media3.common.MediaItem;
import androidx.media3.common.Player;
import androidx.media3.session.MediaController;
import androidx.media3.session.SessionToken;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.net.ServerSocket;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import static org.junit.Assert.*;

/** Real MediaSession + real extractor, with exactly one injected expired CDN URL. */
@RunWith(AndroidJUnit4.class)
public class CatalogRecoveryTest {
    @Test public void expiredStreamIsResolvedAgainWithoutLosingCatalogUri() throws Exception {
        var instrumentation = InstrumentationRegistry.getInstrumentation();
        var context = instrumentation.getTargetContext();
        // Android 15+ grants audio focus only to a foreground app/service.
        // Instrumentation restarts the process, so the Activity must be opened here.
        instrumentation.startActivitySync(new android.content.Intent(context, MainActivity.class).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK));
        instrumentation.waitForIdleSync();
        String canonical = "https://www.youtube.com/watch?v=BB49x_uMlGA";
        String durable = "pole://audio?url=" + Uri.encode(canonical);
        var field = CatalogEngine.class.getDeclaredField("streams"); field.setAccessible(true);
        @SuppressWarnings("unchecked") Map<String,CatalogEngine.StreamInfo> streams = (Map<String,CatalogEngine.StreamInfo>)field.get(null);
        AtomicInteger requests = new AtomicInteger();
        try (ServerSocket server = new ServerSocket(0)) {
            server.setSoTimeout(60000);
            Thread endpoint = new Thread(() -> {
                try (var socket = server.accept()) {
                    requests.incrementAndGet();
                    android.util.Log.i("PoleRecoveryTest", "Expired stream requested");
                    socket.setSoTimeout(5000);
                    var input = new java.io.BufferedReader(new java.io.InputStreamReader(socket.getInputStream(), StandardCharsets.US_ASCII));
                    String line; while ((line = input.readLine()) != null && !line.isEmpty()) { }
                    socket.getOutputStream().write("HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".getBytes(StandardCharsets.US_ASCII));
                    socket.getOutputStream().flush();
                    android.util.Log.i("PoleRecoveryTest", "Returned HTTP 403");
                } catch (Exception error) { android.util.Log.w("PoleRecoveryTest", "Test endpoint failed", error); }
            }); endpoint.setDaemon(true); endpoint.start();
            streams.put(canonical, new CatalogEngine.StreamInfo("http://127.0.0.1:" + server.getLocalPort() + "/expired", "audio/mpeg", Map.of()));
            MediaController[] controller = new MediaController[1];
            CountDownLatch connected = new CountDownLatch(1), played = new CountDownLatch(1);
            instrumentation.runOnMainSync(() -> {
                var future = new MediaController.Builder(context, new SessionToken(context, new ComponentName(context, PlaybackService.class))).buildAsync();
                future.addListener(() -> {
                    try {
                        controller[0] = future.get();
                        controller[0].addListener(new Player.Listener() {
                            @Override public void onIsPlayingChanged(boolean playing) { if (playing) played.countDown(); }
                        });
                        controller[0].setMediaItem(new MediaItem.Builder().setMediaId("youtube_BB49x_uMlGA").setUri(durable).build());
                        controller[0].prepare(); controller[0].play();
                    } catch (Exception error) { throw new RuntimeException(error); }
                    connected.countDown();
                }, androidx.core.content.ContextCompat.getMainExecutor(context));
            });
            try {
                assertTrue("Session connected", connected.await(15, TimeUnit.SECONDS));
                assertTrue("Automatically recovered from HTTP 403", played.await(110, TimeUnit.SECONDS));
                assertEquals("Expired URL requested once", 1, requests.get());
                instrumentation.runOnMainSync(() -> assertEquals(durable, controller[0].getCurrentMediaItem().localConfiguration.uri.toString()));
            } finally {
                instrumentation.runOnMainSync(() -> { if (controller[0] != null) { controller[0].stop(); controller[0].clearMediaItems(); controller[0].release(); } });
                CatalogEngine.invalidateStream(canonical);
            }
        }
    }
}
