package app.pole.music;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import androidx.annotation.Nullable;
import androidx.media3.common.MediaItem;
import androidx.media3.common.Timeline;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.datasource.TransferListener;
import androidx.media3.exoplayer.source.CompositeMediaSource;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.exoplayer.source.MediaSource;
import androidx.media3.exoplayer.source.MediaPeriod;
import androidx.media3.exoplayer.source.ForwardingTimeline;
import androidx.media3.exoplayer.upstream.Allocator;
import java.io.IOException;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Future;

/** Resolve only metadata, then let Media3 stream/range-seek the source directly. */
@UnstableApi
final class CatalogMediaSource extends CompositeMediaSource<Void> {
    private static final ExecutorService workers = Executors.newFixedThreadPool(2);
    private final Context context;
    private final MediaItem original;
    private MediaSource child;
    private IOException failure;
    private Future<?> pending;
    private int generation;
    CatalogMediaSource(Context context, MediaItem item) { this.context = context.getApplicationContext(); original = item; }
    @Override public MediaItem getMediaItem() { return original; }
    @Override protected void prepareSourceInternal(@Nullable TransferListener listener) {
        super.prepareSourceInternal(listener);
        final int ticket = ++generation; failure = null;
        Handler handler = new Handler(Looper.myLooper());
        pending = workers.submit(() -> {
            try {
                var info = CatalogEngine.stream(context, original.localConfiguration.uri.getQueryParameter("url"));
                handler.post(() -> {
                    if (ticket != generation) return;
                    var http = new DefaultHttpDataSource.Factory().setDefaultRequestProperties(info.headers).setConnectTimeoutMs(15000).setReadTimeoutMs(20000);
                    var data = new DefaultDataSource.Factory(context, http);
                    MediaItem item = original.buildUpon().setUri(info.url).setMimeType(info.mime).build();
                    var policy = new androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy() {
                        @Override public long getRetryDelayMsFor(androidx.media3.exoplayer.upstream.LoadErrorHandlingPolicy.LoadErrorInfo error) {
                            // Retrying an expired signed URL cannot repair it. Let
                            // the service re-resolve immediately, including HLS segments.
                            if (error.exception instanceof androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException) {
                                int code = ((androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException)error.exception).responseCode;
                                if (code == 401 || code == 403 || code == 410) return androidx.media3.common.C.TIME_UNSET;
                            }
                            return super.getRetryDelayMsFor(error);
                        }
                    };
                    child = new DefaultMediaSourceFactory(data).setLoadErrorHandlingPolicy(policy).createMediaSource(item);
                    prepareChildSource(null, child);
                });
            } catch (Exception error) { handler.post(() -> { if (ticket == generation) failure = new IOException(error.getMessage(), error); }); }
        });
    }
    @Override public void maybeThrowSourceInfoRefreshError() throws IOException { if (failure != null) throw failure; super.maybeThrowSourceInfoRefreshError(); }
    @Override protected void onChildSourceInfoRefreshed(Void id, MediaSource source, Timeline timeline) {
        // Keep the durable catalog URI in the queue/session. CDN URLs expire and
        // must never replace the item used to resolve a fresh stream on retry.
        refreshSourceInfo(new ForwardingTimeline(timeline) {
            @Override public Timeline.Window getWindow(int index, Timeline.Window window, long projectionUs) {
                super.getWindow(index, window, projectionUs);
                window.mediaItem = original;
                return window;
            }
        });
    }
    @Override public MediaPeriod createPeriod(MediaPeriodId id, Allocator allocator, long startPositionUs) { return child.createPeriod(id, allocator, startPositionUs); }
    @Override public void releasePeriod(MediaPeriod period) { child.releasePeriod(period); }
    @Override protected void releaseSourceInternal() { generation++; if (pending != null) pending.cancel(true); super.releaseSourceInternal(); child = null; }
}
