import Capacitor
class PoleViewController: CAPBridgeViewController {
    override func capacitorDidLoad() { bridge?.registerPluginInstance(PoleAudioPlugin()) }
}
