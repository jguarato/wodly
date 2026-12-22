import UIKit
import Capacitor

/// View controller principal do FORJA: registra o plugin nativo local no bridge.
class MainViewController: CAPBridgeViewController {

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(WorkoutNativePlugin())
    }
}
