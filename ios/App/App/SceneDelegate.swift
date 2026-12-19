import UIKit
import Capacitor
import CoreMotion
import CoreLocation
import UserNotifications

@objc(DeviceTelemetryPlugin)
public class DeviceTelemetryPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "DeviceTelemetryPlugin"
    public let jsName = "DeviceTelemetry"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getPermissionStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestActivityPermission", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openUsageAccessSettings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openAppSettings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getDailyStepCounter", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getDailyAppAndDataUsage", returnType: CAPPluginReturnPromise)
    ]

    private let pedometer = CMPedometer()

    @objc func getPermissionStatus(_ call: CAPPluginCall) {
        let motionStatus: String
        switch CMMotionActivityManager.authorizationStatus() {
        case .authorized:
            motionStatus = "granted"
        case .denied, .restricted:
            motionStatus = "denied"
        case .notDetermined:
            motionStatus = "prompt"
        @unknown default:
            motionStatus = "prompt"
        }

        let locStatus: String
        switch CLLocationManager().authorizationStatus {
        case .authorizedAlways, .authorizedWhenInUse:
            locStatus = "granted"
        case .denied, .restricted:
            locStatus = "denied"
        case .notDetermined:
            locStatus = "prompt"
        @unknown default:
            locStatus = "prompt"
        }

        UNUserNotificationCenter.current().getNotificationSettings { settings in
            let notifStatus: String
            switch settings.authorizationStatus {
            case .authorized, .provisional, .ephemeral:
                notifStatus = "granted"
            case .denied:
                notifStatus = "denied"
            case .notDetermined:
                notifStatus = "prompt"
            @unknown default:
                notifStatus = "prompt"
            }

            call.resolve([
                "platform": "ios",
                "activityRecognition": motionStatus,
                "usageAccess": "unsupported",
                "usageAccessSupported": false,
                "notifications": notifStatus,
                "location": locStatus,
                "hardwareStepSensorAvailable": CMPedometer.isStepCountingAvailable()
            ])
        }
    }

    @objc func requestActivityPermission(_ call: CAPPluginCall) {
        guard CMPedometer.isStepCountingAvailable() else {
            call.resolve(["granted": false, "status": "unsupported"])
            return
        }
        let now = Date()
        let startOfDay = Calendar.current.startOfDay(for: now)
        pedometer.queryPedometerData(from: startOfDay, to: now) { data, error in
            if let _ = error {
                let denied = CMMotionActivityManager.authorizationStatus() == .denied
                call.resolve([
                    "granted": !denied,
                    "status": denied ? "denied" : "prompt"
                ])
                return
            }
            let steps = data?.numberOfSteps.intValue ?? 0
            call.resolve([
                "granted": true,
                "status": "granted",
                "steps": steps
            ])
        }
    }

    @objc func getDailyStepCounter(_ call: CAPPluginCall) {
        guard CMPedometer.isStepCountingAvailable() else {
            call.resolve(["supported": false, "permissionGranted": false, "steps": 0])
            return
        }
        let now = Date()
        let startOfDay = Calendar.current.startOfDay(for: now)
        pedometer.queryPedometerData(from: startOfDay, to: now) { data, error in
            if let _ = error {
                call.resolve(["supported": true, "permissionGranted": false, "steps": 0])
                return
            }
            let steps = data?.numberOfSteps.intValue ?? 0
            let distMeters = data?.distance?.doubleValue ?? 0.0
            call.resolve([
                "supported": true,
                "permissionGranted": true,
                "steps": steps,
                "distanceKm": round((distMeters / 1000.0) * 100.0) / 100.0,
                "source": "ios_coremotion_cmpedometer"
            ])
        }
    }

    @objc func openUsageAccessSettings(_ call: CAPPluginCall) {
        openAppSettings(call)
    }

    @objc func openAppSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let url = URL(string: UIApplication.openSettingsURLString) {
                UIApplication.shared.open(url, options: [:]) { ok in
                    call.resolve(["opened": ok])
                }
            } else {
                call.resolve(["opened": false])
            }
        }
    }

    @objc func getDailyAppAndDataUsage(_ call: CAPPluginCall) {
        call.resolve([
            "usageAccessGranted": false,
            "usageAccessSupported": false,
            "platformNote": "Apple iOS sandboxes other apps' Screen Time and cellular data unless Apple grants the Family Controls entitlement; background steps run 24/7 via CoreMotion CMPedometer and Apple HealthKit.",
            "apps": []
        ])
    }
}

class TerraBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(DeviceTelemetryPlugin())
    }
}

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = TerraBridgeViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
