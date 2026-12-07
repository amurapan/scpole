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
    }
}
