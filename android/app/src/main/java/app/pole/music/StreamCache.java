package app.pole.music;

import android.content.Context;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.database.StandaloneDatabaseProvider;
import androidx.media3.datasource.DataSource;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.datasource.cache.CacheDataSource;
import androidx.media3.datasource.cache.LeastRecentlyUsedCacheEvictor;
import androidx.media3.datasource.cache.SimpleCache;
import java.io.File;

/** Shared by preloading and playback. Eviction never touches offline downloads. */
@UnstableApi
final class StreamCache {
    private static SimpleCache cache;
    static synchronized SimpleCache get(Context context) {
        if (cache == null) cache = new SimpleCache(new File(context.getCacheDir(), "stream-buffer-v1"),
            new LeastRecentlyUsedCacheEvictor(192L * 1024 * 1024), new StandaloneDatabaseProvider(context.getApplicationContext()));
        return cache;
    }
    static DataSource.Factory factory(Context context, CatalogEngine.StreamInfo info) {
        var http = new DefaultHttpDataSource.Factory().setDefaultRequestProperties(info.headers)
            .setConnectTimeoutMs(10000).setReadTimeoutMs(15000);
        return new CacheDataSource.Factory().setCache(get(context))
            .setUpstreamDataSourceFactory(new DefaultDataSource.Factory(context, http))
            .setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR);
    }
}
