package app.terradaily.mobile;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(DeviceTelemetryPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
