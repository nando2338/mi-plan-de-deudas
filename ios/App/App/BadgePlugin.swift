import UIKit
import UserNotifications
import Capacitor

/// Número del ícono. LocalNotifications solo sabe ponerlo en cero, y en iPhone quitar un aviso
/// entregado no baja el número; dist/native.js llama SolviBadge.set({ count }) con los pagos pendientes.
@objc(SolviBadgePlugin)
public class SolviBadgePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SolviBadgePlugin"
    public let jsName = "SolviBadge"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise)
    ]

    @objc func set(_ call: CAPPluginCall) {
        let count = max(0, call.getInt("count") ?? 0)
        DispatchQueue.main.async {
            if #available(iOS 16.0, *) {
                UNUserNotificationCenter.current().setBadgeCount(count) { error in
                    if let error = error { call.reject(error.localizedDescription) } else { call.resolve() }
                }
            } else {
                UIApplication.shared.applicationIconBadgeNumber = count
                call.resolve()
            }
        }
    }
}

/// Pantalla principal de la app: la de Capacitor más los plugins propios.
class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(SolviBadgePlugin())
    }
}
