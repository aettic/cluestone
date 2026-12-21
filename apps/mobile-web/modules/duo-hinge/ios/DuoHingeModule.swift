import ExpoModulesCore
import UIKit

/**
 Reports the iPhone Duo hinge: its status ("closed", "partial", "open" or "unknown") and angle in
 radians. It adds an invisible view to the key window and holds a UIHingeInteraction on it
 (UIKit, iOS 27.1). Built with an older SDK, or on any other device, it reports "unknown".

 The hinge API is compiled only when the SDK has it. If this file fails to build on a new Xcode,
 the names inside the `canImport` block are the place to look.
 */
public class DuoHingeModule: Module {
  private var status = "unknown"
  private var angle = 0.0
  private var probe: UIView?

  public func definition() -> ModuleDefinition {
    Name("DuoHinge")
    Events("onHinge")

    Function("current") { () -> [String: Any] in
      return ["status": self.status, "angle": self.angle]
    }

    OnStartObserving { self.start() }
    OnStopObserving { self.stop() }
  }

  private func report(_ newStatus: String, _ newAngle: Double) {
    if newStatus == status && abs(newAngle - angle) < 0.01 { return }
    status = newStatus
    angle = newAngle
    sendEvent("onHinge", ["status": status, "angle": angle])
  }

  private func start() {
    #if canImport(UIKit, _version: 9127.0.85)
    DispatchQueue.main.async {
      guard #available(iOS 27.1, *), self.probe == nil else { return }
      let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
      guard let window = scene?.windows.first(where: { $0.isKeyWindow }) ?? scene?.windows.first else { return }
      let view = UIView(frame: window.bounds)
      view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
      view.isUserInteractionEnabled = false
      view.backgroundColor = .clear
      let interaction = UIHingeInteraction { [weak self] _, update in
        guard let self = self else { return }
        guard let hinge = update.hinge else {
          self.report("unknown", 0)
          return
        }
        let name: String
        switch hinge.status {
        case .closed: name = "closed"
        case .partiallyOpen: name = "partial"
        case .fullyOpen: name = "open"
        default: name = "unknown"
        }
        self.report(name, Double(hinge.angle))
      }
      view.addInteraction(interaction)
      window.addSubview(view)
      self.probe = view
    }
    #endif
  }

  private func stop() {
    DispatchQueue.main.async {
      self.probe?.removeFromSuperview()
      self.probe = nil
    }
  }
}
