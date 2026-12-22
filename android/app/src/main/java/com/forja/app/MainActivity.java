package com.forja.app;

import android.os.Bundle;
import android.view.KeyEvent;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Registra o plugin local antes do super.onCreate (exigência do Capacitor).
        registerPlugin(WorkoutNativePlugin.class);
        super.onCreate(savedInstanceState);
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event.getAction() == KeyEvent.ACTION_DOWN) {
            int keyCode = event.getKeyCode();
            if (keyCode == KeyEvent.KEYCODE_VOLUME_UP || keyCode == KeyEvent.KEYCODE_VOLUME_DOWN) {
                if (WorkoutNativePlugin.handleVolumeKey(keyCode)) {
                    return true;
                }
            }
        }
        return super.dispatchKeyEvent(event);
    }
}
