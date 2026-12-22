import Foundation
import Capacitor
import AVFoundation
import MediaPlayer
import UIKit

/// Plugin nativo do FORJA para iOS.
///
/// - setKeepAwake: mantém a tela acesa durante o treino (`isIdleTimerDisabled`).
/// - setWorkoutAudio / duckAudio: configura a sessão de áudio para tocar os bipes
///   por cima da música do usuário e faz "ducking" temporário enquanto o bipe toca.
/// - startVolumeButtons: botões de volume físico viram "+1 round" (Volume+) e
///   "pausa" (Volume-) usando KVO em `AVAudioSession.outputVolume`.
/// - startProximity: sensor de proximidade vira "+1 round" (encostar no topo).
@objc(WorkoutNativePlugin)
public class WorkoutNativePlugin: CAPPlugin, CAPBridgedPlugin {

    public let identifier = "WorkoutNativePlugin"
    public let jsName = "WorkoutNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setKeepAwake", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setWorkoutAudio", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "duckAudio", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startVolumeButtons", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopVolumeButtons", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startProximity", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopProximity", returnType: CAPPluginReturnPromise)
    ]

    private var workoutAudioActive = false
    private var duckResetWorkItem: DispatchWorkItem?

    private var volumeActive = false
    private var volumeObserver: NSKeyValueObservation?
    private var lastVolume: Float = 0
    private var restoringVolume = false
    private var volumeView: MPVolumeView?

    private var proximityActive = false
    private var proximityObserver: NSObjectProtocol?

    // MARK: - Tela acesa

    @objc func setKeepAwake(_ call: CAPPluginCall) {
        let enabled = call.getBool("enabled") ?? false
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = enabled
        }
        call.resolve()
    }

    // MARK: - Áudio (ducking sem pausar a música)

    @objc func setWorkoutAudio(_ call: CAPPluginCall) {
        let enabled = call.getBool("enabled") ?? false
        workoutAudioActive = enabled
        let session = AVAudioSession.sharedInstance()
        DispatchQueue.main.async {
            do {
                if enabled {
                    try session.setCategory(.playback, mode: .default, options: [.mixWithOthers, .duckOthers])
                } else {
                    self.duckResetWorkItem?.cancel()
                    self.duckResetWorkItem = nil
                    try session.setActive(false, options: .notifyOthersOnDeactivation)
                }
            } catch {
                // Sessão de áudio indisponível: o Web Audio ainda tenta tocar.
            }
        }
        call.resolve()
    }

    @objc func duckAudio(_ call: CAPPluginCall) {
        let raw = call.getDouble("durationMs") ?? 400.0
        let seconds = max(0.12, raw / 1000.0)
        let session = AVAudioSession.sharedInstance()
        DispatchQueue.main.async {
            self.duckResetWorkItem?.cancel()
            do {
                // Categoria playback + duckOthers reduz a música do usuário só enquanto o bipe toca.
                try session.setCategory(.playback, mode: .default, options: [.mixWithOthers, .duckOthers])
                try session.setActive(true)
            } catch {
                // ignora
            }
            let work = DispatchWorkItem { [weak self] in
                guard let self = self else { return }
                if !self.workoutAudioActive {
                    try? session.setActive(false, options: .notifyOthersOnDeactivation)
                }
            }
            self.duckResetWorkItem = work
            DispatchQueue.main.asyncAfter(deadline: .now() + seconds + 0.25, execute: work)
        }
        call.resolve()
    }

    // MARK: - Botões de volume

    @objc func startVolumeButtons(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.volumeActive = true
            let session = AVAudioSession.sharedInstance()
            // Categoria ambient permite ler outputVolume sem interromper a música do usuário.
            try? session.setCategory(.ambient, mode: .default, options: [.mixWithOthers])
            try? session.setActive(true)
            self.lastVolume = session.outputVolume

            if self.volumeView == nil, let window = self.bridge?.viewController?.view.window {
                let view = MPVolumeView(frame: CGRect(x: -2000, y: -2000, width: 1, height: 1))
                view.alpha = 0.01
                view.isUserInteractionEnabled = false
                window.addSubview(view)
                self.volumeView = view
            }

            if self.volumeObserver == nil {
                self.volumeObserver = session.observe(\.outputVolume, options: [.new]) { [weak self] _, change in
                    guard let self = self, self.volumeActive, let newVolume = change.newValue else { return }
                    if self.restoringVolume {
                        self.lastVolume = newVolume
                        return
                    }
                    let delta = newVolume - self.lastVolume
                    if abs(delta) < 0.0001 { return }
                    let baseline = self.lastVolume
                    self.lastVolume = newVolume
                    if delta > 0 {
                        self.notifyListeners("volumeUp", data: [:])
                    } else {
                        self.notifyListeners("volumeDown", data: [:])
                    }
                    // Devolve o volume ao nível anterior para que o próximo toque seja detectado
                    // e para não alterar o volume real do aparelho durante o treino.
                    DispatchQueue.main.async {
                        self.restoreVolume(baseline)
                    }
                }
            }
            call.resolve(["available": self.volumeObserver != nil])
        }
    }

    private func restoreVolume(_ value: Float) {
        guard let slider = volumeSlider() else {
            restoringVolume = false
            return
        }
        restoringVolume = true
        slider.setValue(max(0, min(1, value)), animated: false)
        slider.sendActions(for: .touchUpInside)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.08) { [weak self] in
            self?.restoringVolume = false
        }
    }

    private func volumeSlider() -> UISlider? {
        guard let view = volumeView else { return nil }
        if let slider = view.subviews.compactMap({ $0 as? UISlider }).first { return slider }
        return nil
    }

    @objc func stopVolumeButtons(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.volumeActive = false
            self.volumeObserver?.invalidate()
            self.volumeObserver = nil
            self.volumeView?.removeFromSuperview()
            self.volumeView = nil
        }
        call.resolve()
    }

    // MARK: - Sensor de proximidade

    @objc func startProximity(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.proximityActive = true
            if self.proximityObserver == nil {
                self.proximityObserver = NotificationCenter.default.addObserver(
                    forName: UIDevice.proximityStateDidChangeNotification,
                    object: nil,
                    queue: .main
                ) { [weak self] _ in
                    guard let self = self, self.proximityActive else { return }
                    if UIDevice.current.proximityState {
                        self.notifyListeners("proximityNear", data: [:])
                    }
                }
            }
            UIDevice.current.isProximityMonitoringEnabled = true
            let available = UIDevice.current.isProximityMonitoringEnabled
            if !available {
                self.proximityActive = false
            }
            call.resolve(["available": available])
        }
    }

    @objc func stopProximity(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.proximityActive = false
            UIDevice.current.isProximityMonitoringEnabled = false
            if let observer = self.proximityObserver {
                NotificationCenter.default.removeObserver(observer)
                self.proximityObserver = nil
            }
        }
        call.resolve()
    }

    // Observadores e volume view vivem enquanto o app está aberto; stopVolumeButtons/stopProximity
    // fazem a limpeza ao final de cada treino. O plugin não é destruído durante a sessão do app.
}
