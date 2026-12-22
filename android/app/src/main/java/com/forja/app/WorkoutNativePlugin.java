package com.forja.app;

import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.view.KeyEvent;
import android.view.WindowManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Plugin nativo do FORJA para Android.
 *
 * - setKeepAwake: mantém a tela acesa durante o treino (FLAG_KEEP_SCREEN_ON).
 * - setWorkoutAudio / duckAudio: pede foco de áudio transitório com ducking
 *   (AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK) para os bipes tocarem por cima da música
 *   sem pausá-la, devolvendo o foco depois.
 * - startVolumeButtons: botões de volume viram "+1 round" (Volume+) e "pausa"
 *   (Volume-) enquanto o treino está ativo; o evento é consumido para não alterar
 *   o volume durante a sessão.
 * - startProximity: sensor de proximidade vira "+1 round" (encostar/near).
 */
@CapacitorPlugin(name = "WorkoutNative")
public class WorkoutNativePlugin extends Plugin implements SensorEventListener {

    private static WorkoutNativePlugin instance;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final JSObject emptyPayload = new JSObject();

    private AudioManager audioManager;
    private AudioFocusRequest focusRequest;
    private Runnable releaseFocusRunnable;

    private SensorManager sensorManager;
    private Sensor proximitySensor;
    private boolean proximityActive = false;
    private boolean proximityWasNear = false;

    private boolean volumeActive = false;
    private boolean workoutAudioActive = false;

    @Override
    public void load() {
        instance = this;
        audioManager = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        sensorManager = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
    }

    /* ------------------------------ Tela acesa ------------------------------ */

    @PluginMethod
    public void setKeepAwake(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        if (getActivity() != null) {
            getActivity().runOnUiThread(() -> {
                if (getActivity() == null) return;
                if (enabled) {
                    getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        }
        call.resolve();
    }

    /* ------------------------------ Foco de áudio --------------------------- */

    @PluginMethod
    public void setWorkoutAudio(PluginCall call) {
        workoutAudioActive = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        if (!workoutAudioActive) {
            abandonFocus();
        }
        call.resolve();
    }

    @PluginMethod
    public void duckAudio(PluginCall call) {
        Double rawDuration = call.getDouble("durationMs", 400.0);
        long durationMs = rawDuration == null ? 400L : Math.max(120L, rawDuration.longValue());
        requestDuck(durationMs);
        call.resolve();
    }

    private void requestDuck(long durationMs) {
        if (audioManager == null) return;
        abandonFocus();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build();
                focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                    .setAudioAttributes(attrs)
                    .setAcceptsDelayedFocusGain(false)
                    .setWillPauseWhenDucked(false)
                    .setOnAudioFocusChangeListener(focusChange -> { /* ducking é transitório */ })
                    .build();
                audioManager.requestAudioFocus(focusRequest);
            } else {
                audioManager.requestAudioFocus(
                    focusChange -> { /* ducking é transitório */ },
                    AudioManager.STREAM_MUSIC,
                    AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK
                );
            }
        } catch (Exception ignored) {
            // Sem foco de áudio: o Web Audio ainda toca em paralelo na maioria dos aparelhos.
        }
        releaseFocusRunnable = this::abandonFocus;
        mainHandler.postDelayed(releaseFocusRunnable, durationMs + 220L);
    }

    private void abandonFocus() {
        if (releaseFocusRunnable != null) {
            mainHandler.removeCallbacks(releaseFocusRunnable);
            releaseFocusRunnable = null;
        }
        if (audioManager == null) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (focusRequest != null) {
                    audioManager.abandonAudioFocusRequest(focusRequest);
                    focusRequest = null;
                }
            } else {
                audioManager.abandonAudioFocus(focusChange -> { /* no-op */ });
            }
        } catch (Exception ignored) {
            // ignora
        }
    }

    /* ----------------------------- Botões de volume ------------------------- */

    @PluginMethod
    public void startVolumeButtons(PluginCall call) {
        volumeActive = true;
        JSObject result = new JSObject();
        result.put("available", true);
        call.resolve(result);
    }

    @PluginMethod
    public void stopVolumeButtons(PluginCall call) {
        volumeActive = false;
        call.resolve();
    }

    /** Chamado por MainActivity.dispatchKeyEvent; retorna true quando o evento foi consumido. */
    public static boolean handleVolumeKey(int keyCode) {
        WorkoutNativePlugin plugin = instance;
        if (plugin == null || !plugin.volumeActive) return false;
        if (keyCode == KeyEvent.KEYCODE_VOLUME_UP) {
            plugin.emit("volumeUp");
            return true;
        }
        if (keyCode == KeyEvent.KEYCODE_VOLUME_DOWN) {
            plugin.emit("volumeDown");
            return true;
        }
        return false;
    }

    private void emit(final String eventName) {
        mainHandler.post(() -> {
            try {
                notifyListeners(eventName, emptyPayload);
            } catch (Exception ignored) {
                // listener pode não estar registrado
            }
        });
    }

    /* ------------------------------- Proximidade ---------------------------- */

    @PluginMethod
    public void startProximity(PluginCall call) {
        JSObject result = new JSObject();
        boolean available = false;
        try {
            if (sensorManager != null && proximitySensor == null) {
                proximitySensor = sensorManager.getDefaultSensor(Sensor.TYPE_PROXIMITY);
            }
            if (sensorManager != null && proximitySensor != null) {
                proximityWasNear = false;
                available = sensorManager.registerListener(this, proximitySensor, SensorManager.SENSOR_DELAY_NORMAL);
                proximityActive = available;
            }
        } catch (Exception ignored) {
            available = false;
        }
        result.put("available", available);
        call.resolve(result);
    }

    @PluginMethod
    public void stopProximity(PluginCall call) {
        proximityActive = false;
        proximityWasNear = false;
        if (sensorManager != null) {
            try {
                sensorManager.unregisterListener(this);
            } catch (Exception ignored) {
                // ignora
            }
        }
        call.resolve();
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (!proximityActive || proximitySensor == null || event.sensor.getType() != Sensor.TYPE_PROXIMITY) return;
        float value = event.values.length > 0 ? event.values[0] : 1f;
        float maxRange = proximitySensor.getMaximumRange();
        boolean near = maxRange > 0f ? value < Math.min(maxRange, 5f) : value <= 0f;
        if (near && !proximityWasNear) {
            proximityWasNear = true;
            emit("proximityNear");
        } else if (!near) {
            proximityWasNear = false;
        }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
        // não usado
    }

    @Override
    protected void handleOnDestroy() {
        volumeActive = false;
        proximityActive = false;
        abandonFocus();
        if (sensorManager != null) {
            try {
                sensorManager.unregisterListener(this);
            } catch (Exception ignored) {
                // ignora
            }
        }
        if (instance == this) instance = null;
        super.handleOnDestroy();
    }
}
