package app.pole.music;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
public class MainActivity extends BridgeActivity {
    @Override protected void onNewIntent(android.content.Intent intent) { super.onNewIntent(intent); setIntent(intent); }
    @Override public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PoleAudioPlugin.class);
        registerPlugin(PoleCatalogPlugin.class);
        registerPlugin(PoleRecognitionPlugin.class);
        super.onCreate(savedInstanceState);
        applySystemSurface(getSharedPreferences("pole-ui", 0).getInt("surface", android.graphics.Color.rgb(16, 18, 16)));
    }
    public void applySystemSurface(int color) {
        // On older WebView, Capacitor consumes the system insets as native
        // padding. The window behind that padding must follow the app theme.
        getWindow().getDecorView().setBackgroundColor(color);
        getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(color));
        boolean lightSurface = androidx.core.graphics.ColorUtils.calculateLuminance(color) > 0.5;
        var bars = androidx.core.view.WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setAppearanceLightStatusBars(lightSurface);
        bars.setAppearanceLightNavigationBars(lightSurface);
        if (android.os.Build.VERSION.SDK_INT < 35) {
            getWindow().setStatusBarColor(color);
            getWindow().setNavigationBarColor(color);
        }
        if (android.os.Build.VERSION.SDK_INT >= 29) {
            getWindow().setStatusBarContrastEnforced(false);
            getWindow().setNavigationBarContrastEnforced(false);
        }
    }
}
