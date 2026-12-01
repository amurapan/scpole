package app.pole.music;

import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;

@CapacitorPlugin(name = "PoleCatalog")
public class PoleCatalogPlugin extends Plugin {
    private final ExecutorService workers = Executors.newFixedThreadPool(3);
    @Override public void load() {
        workers.execute(() -> {
            try { CatalogEngine.init(getContext()); }
            catch (Exception error) { android.util.Log.w("PoleCatalog", "Provider warmup failed; will retry on search", error); }
        });
    }
    private interface Work { JSObject run() throws Exception; }
    private void run(PluginCall call, Work work) {
        workers.execute(() -> {
            try { call.resolve(work.run()); }
            catch (Exception e) { call.reject(e.getMessage() == null ? "Источник недоступен" : e.getMessage()); }
        });
    }
    @PluginMethod public void search(PluginCall call) {
        run(call, () -> new JSObject().put("data", CatalogEngine.search(getContext(), call.getString("query"), call.getString("source"), call.getString("requestId", UUID.randomUUID().toString()))));
    }
    @PluginMethod public void resolve(PluginCall call) {
        run(call, () -> new JSObject().put("data", CatalogEngine.resolve(getContext(), call.getString("url"), call.getString("requestId", UUID.randomUUID().toString()))));
    }
    @PluginMethod public void prepare(PluginCall call) {
        run(call, () -> new JSObject().put("uri", Uri.fromFile(CatalogEngine.prepare(getContext(), call.getString("url"))).toString()));
    }
    @PluginMethod public void cancel(PluginCall call) { CatalogEngine.cancel(call.getString("requestId", "")); call.resolve(); }
    @Override protected void handleOnDestroy() { workers.shutdownNow(); }
}
