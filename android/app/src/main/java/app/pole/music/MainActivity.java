package app.pole.music;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PoleAudioPlugin.class);
        registerPlugin(PoleCatalogPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
