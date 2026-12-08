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
    @PluginMethod public void warm(PluginCall call) {
        run(call, () -> { StreamPreloader.warm(getContext(),call.getString("url")); return new JSObject(); });
    }
    @PluginMethod public void prepare(PluginCall call) {
        run(call, () -> new JSObject().put("uri", Uri.fromFile(CatalogEngine.prepare(getContext(), call.getString("url"))).toString()));
    }
    @PluginMethod public void playlist(PluginCall call) {
        run(call, () -> new JSObject().put("data", CatalogEngine.playlist(getContext(), call.getString("url"), call.getInt("offset",0), call.getString("requestId", UUID.randomUUID().toString()))));
    }
    @PluginMethod public void getPalette(PluginCall call) {
        JSObject colors = new JSObject();
        if (android.os.Build.VERSION.SDK_INT >= 31) {
            boolean dark = call.getBoolean("dark",true);
            String[] names={"primary","on-primary","primary-container","on-primary-container","secondary","secondary-container","tertiary","tertiary-container","surface","surface-container","on-surface","on-surface-variant","outline","outline-variant"};
            int[] darkIds={android.R.color.system_accent1_200,android.R.color.system_accent1_800,android.R.color.system_accent1_700,android.R.color.system_accent1_100,android.R.color.system_accent2_200,android.R.color.system_accent2_700,android.R.color.system_accent3_200,android.R.color.system_accent3_700,android.R.color.system_neutral1_900,android.R.color.system_neutral1_800,android.R.color.system_neutral1_100,android.R.color.system_neutral2_200,android.R.color.system_neutral2_400,android.R.color.system_neutral2_700};
            int[] lightIds={android.R.color.system_accent1_600,android.R.color.system_accent1_0,android.R.color.system_accent1_100,android.R.color.system_accent1_900,android.R.color.system_accent2_600,android.R.color.system_accent2_100,android.R.color.system_accent3_600,android.R.color.system_accent3_100,android.R.color.system_neutral1_10,android.R.color.system_neutral1_50,android.R.color.system_neutral1_900,android.R.color.system_neutral2_700,android.R.color.system_neutral2_500,android.R.color.system_neutral2_200};
            for(int i=0;i<names.length;i++) colors.put(names[i],String.format("#%06x",getContext().getColor((dark?darkIds:lightIds)[i])&0xffffff));
        }
        call.resolve(new JSObject().put("colors",colors));
    }
    @PluginMethod public void setSystemSurface(PluginCall call) {
        String value = call.getString("color", "");
        if (!value.matches("#[a-fA-F0-9]{6}")) { call.reject("Invalid surface color"); return; }
        int color = android.graphics.Color.parseColor(value);
        getActivity().runOnUiThread(() -> {
            ((MainActivity) getActivity()).applySystemSurface(color);
            getContext().getSharedPreferences("pole-ui", 0).edit().putInt("surface", color).apply();
            call.resolve();
        });
    }
    @PluginMethod public void cancel(PluginCall call) { CatalogEngine.cancel(call.getString("requestId", "")); call.resolve(); }
    @Override protected void handleOnDestroy() { workers.shutdownNow(); }
}
