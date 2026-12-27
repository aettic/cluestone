import ExpoModulesCore
import UIKit

struct SidebarItemRecord: Record {
  @Field var id: String = ""
  @Field var title: String = ""
  @Field var subtitle: String?
  @Field var image: String?
  @Field var pinned: Bool?
}

struct SidebarSectionRecord: Record {
  @Field var id: String = ""
  @Field var title: String = ""
  @Field var collapsed: Bool = false
  @Field var items: [SidebarItemRecord] = []
}

struct SidebarButtonRecord: Record {
  @Field var id: String = ""
  @Field var title: String = ""
  @Field var symbol: String = ""
}

/**
 Adds sections of links (Pinned, Recent games, Decks) under the tabs, and buttons at the bottom, in the iPad's system sidebar. The tabs
 themselves belong to react-native-screens, which has no way to add anything else, so this finds its
 tab bar controller and appends `UITabGroup`s that show only in the sidebar.

 The links aren't real tabs: a tap is refused as a selection and sent to JavaScript, which opens
 the page. react-native-screens only expects its own tabs in the delegate calls, so a proxy
 (SidebarTabs) handles ours and passes on everything else.
 */
public class TabSidebarModule: Module {
  private var tabs: Any?

  public func definition() -> ModuleDefinition {
    Name("TabSidebar")
    Events("onSelect", "onTogglePin", "onButton")

    AsyncFunction("setSections") { (sections: [SidebarSectionRecord], buttons: [SidebarButtonRecord]) in
      // react-native-screens uses UITab from iOS 26.1; before that the two ways of setting tabs can't mix.
      guard #available(iOS 26.1, *) else { return }
      let current: SidebarTabs
      if let existing = self.tabs as? SidebarTabs {
        current = existing
      } else {
        current = SidebarTabs(
          onSelect: { [weak self] section, id in self?.sendEvent("onSelect", ["section": section, "id": id]) },
          onTogglePin: { [weak self] id in self?.sendEvent("onTogglePin", ["id": id]) },
          onButton: { [weak self] id in self?.sendEvent("onButton", ["id": id]) }
        )
        self.tabs = current
      }
      current.update(sections, buttons: buttons)
    }.runOnQueue(.main)
  }
}

@available(iOS 26.1, *)
private final class SidebarTabs: NSObject, UITabBarControllerDelegate, UITabBarController.Sidebar.Delegate {
  private static let prefix = "cluestone.sidebar."
  private static let thumbnailSize: CGFloat = 28

  private struct Link {
    let section: String
    let id: String
    /// Nil for a link that can't be pinned, such as a game.
    let pinned: Bool?
  }

  private let onSelect: (String, String) -> Void
  private let onTogglePin: (String) -> Void
  private let onButton: (String) -> Void
  private weak var controller: UITabBarController?
  /// The delegate react-native-screens set (the controller itself).
  private weak var original: UITabBarControllerDelegate?
  private var sections: [SidebarSectionRecord] = []
  private var buttons: [SidebarButtonRecord] = []
  private var groups: [String: UITabGroup] = [:]
  private var links: [String: UITab] = [:]
  private var details: [String: Link] = [:]
  /// The picture each link shows, by address, so an update doesn't load it again.
  private var shown: [String: String] = [:]
  private var thumbnails: [String: UIImage] = [:]
  private var applying = false
  private var retries = 0

  init(onSelect: @escaping (String, String) -> Void, onTogglePin: @escaping (String) -> Void, onButton: @escaping (String) -> Void) {
    self.onSelect = onSelect
    self.onTogglePin = onTogglePin
    self.onButton = onButton
  }

  func update(_ sections: [SidebarSectionRecord], buttons: [SidebarButtonRecord]) {
    self.sections = sections
    self.buttons = buttons
    retries = 0
    apply()
  }

  // MARK: Installing

  private func apply() {
    guard let controller = findController() else {
      // The tabs may not be on screen yet when JavaScript first sends the sections (a development build
      // shows its launcher first). Look every tenth of a second for five seconds, then every second.
      guard retries < 170 else { return }
      retries += 1
      DispatchQueue.main.asyncAfter(deadline: .now() + (retries <= 50 ? 0.1 : 1)) { [weak self] in self?.apply() }
      return
    }
    attach(to: controller)

    // A narrow window has no sidebar, and there the groups would crowd the tab bar.
    let wide = controller.traitCollection.horizontalSizeClass == .regular
    let wanted = wide ? sections.filter { !$0.items.isEmpty }.map(group) : []
    let own = controller.tabs.filter { !isOurs($0) }
    let next: [UITab] = own + wanted
    if controller.tabs.map(ObjectIdentifier.init) != next.map(ObjectIdentifier.init) {
      let selected = controller.selectedTab
      applying = true
      controller.tabs = next
      if let selected, controller.selectedTab !== selected { controller.selectedTab = selected }
      applying = false
    }
  }

  private func attach(to controller: UITabBarController) {
    if controller !== self.controller {
      self.controller = controller
      groups = [:]
      links = [:]
      shown = [:]
      controller.registerForTraitChanges([UITraitHorizontalSizeClass.self]) { [weak self] (_: UITabBarController, _: UITraitCollection) in
        self?.apply()
      }
    }
    if controller.delegate !== self {
      original = controller.delegate
      controller.delegate = self
    }
    controller.sidebar.delegate = self
    if controller.sidebar.bottomBarView == nil { controller.sidebar.bottomBarView = bottomBar(for: controller) }
  }

  private func findController() -> UITabBarController? {
    let windows = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap(\.windows)
    for window in windows {
      if let root = window.rootViewController, let found = find(in: root) { return found }
    }
    return nil
  }

  private func find(in parent: UIViewController) -> UITabBarController? {
    // Only the one on screen: a development build's launcher keeps a hidden tab bar controller of its own.
    if let tabs = parent as? UITabBarController, !tabs.tabs.isEmpty, tabs.viewIfLoaded?.window != nil { return tabs }
    for child in parent.children {
      if let found = find(in: child) { return found }
    }
    return nil
  }

  // MARK: Building

  /// The buttons under the list. They stay in view however long the list is and whichever sections are folded.
  private func bottomBar(for controller: UITabBarController) -> UIView {
    // The color of the tab icons above.
    let tint = controller.tabBar.tintColor
    let bar = UIStackView(arrangedSubviews: buttons.map { item in
      var look = UIButton.Configuration.plain()
      look.title = item.title
      look.image = Self.icon(item.symbol)
      look.imagePadding = 11
      look.baseForegroundColor = tint
      look.contentInsets = NSDirectionalEdgeInsets(top: 12, leading: 12, bottom: 12, trailing: 12)
      let button = UIButton(configuration: look, primaryAction: UIAction { [weak self] _ in self?.onButton(item.id) })
      button.contentHorizontalAlignment = .leading
      button.tintColor = tint
      return button
    })
    bar.axis = .vertical
    // Lines up with the rows above, and keeps clear of the screen's corner and the home indicator.
    let container = UIView()
    container.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 8, leading: 21, bottom: 28, trailing: 16)
    bar.translatesAutoresizingMaskIntoConstraints = false
    container.addSubview(bar)
    NSLayoutConstraint.activate([
      bar.topAnchor.constraint(equalTo: container.layoutMarginsGuide.topAnchor),
      bar.bottomAnchor.constraint(equalTo: container.layoutMarginsGuide.bottomAnchor),
      bar.leadingAnchor.constraint(equalTo: container.layoutMarginsGuide.leadingAnchor),
      bar.trailingAnchor.constraint(equalTo: container.layoutMarginsGuide.trailingAnchor),
    ])
    return container
  }

  /// A symbol centered in a box of one size, so every button's title starts at the same place, as the rows' do.
  private static func icon(_ name: String) -> UIImage? {
    guard let symbol = UIImage(systemName: name) else { return nil }
    let size = CGSize(width: 25, height: 22)
    return UIGraphicsImageRenderer(size: size).image { _ in
      let box = symbol.size
      let scale = min(1, min(size.width / box.width, size.height / box.height))
      let drawn = CGSize(width: box.width * scale, height: box.height * scale)
      symbol.draw(in: CGRect(x: (size.width - drawn.width) / 2, y: (size.height - drawn.height) / 2, width: drawn.width, height: drawn.height))
    }.withRenderingMode(.alwaysTemplate)
  }

  private func group(for section: SidebarSectionRecord) -> UITabGroup {
    let identifier = Self.prefix + section.id
    let children = section.items.map { link(for: $0, in: section.id) }
    let group = groups[identifier] ?? {
      let made = UITabGroup(title: section.title, image: nil, identifier: identifier, children: children) { _ in UIViewController() }
      made.sidebarAppearance = .rootSection
      made.isCollapsedByDefault = section.collapsed
      made.preferredPlacement = .sidebarOnly
      groups[identifier] = made
      return made
    }()
    if group.title != section.title { group.title = section.title }
    if group.children.map(ObjectIdentifier.init) != children.map(ObjectIdentifier.init) { group.children = children }
    return group
  }

  private func link(for item: SidebarItemRecord, in section: String) -> UITab {
    let identifier = Self.prefix + section + "." + item.id
    details[identifier] = Link(section: section, id: item.id, pinned: item.pinned)
    let tab = links[identifier] ?? {
      let made = UITab(title: item.title, image: UIImage(systemName: "rectangle.stack"), identifier: identifier) { _ in UIViewController() }
      made.preferredPlacement = .sidebarOnly
      links[identifier] = made
      return made
    }()
    if tab.title != item.title { tab.title = item.title }
    if tab.subtitle != item.subtitle { tab.subtitle = item.subtitle }
    if shown[identifier] != item.image {
      shown[identifier] = item.image
      showThumbnail(item.image, on: tab)
    }
    return tab
  }

  private func isOurs(_ tab: UITab) -> Bool { tab.identifier.hasPrefix(Self.prefix) }

  // MARK: Thumbnails

  private func showThumbnail(_ address: String?, on tab: UITab) {
    guard let address, let url = URL(string: address) else {
      tab.image = UIImage(systemName: "rectangle.stack")
      return
    }
    if let ready = thumbnails[address] {
      tab.image = ready
      return
    }
    let request = URLRequest(url: url, cachePolicy: .returnCacheDataElseLoad)
    URLSession.shared.dataTask(with: request) { [weak self, weak tab] data, _, _ in
      guard let data, let picture = UIImage(data: data) else { return }
      let thumbnail = Self.square(picture)
      DispatchQueue.main.async {
        guard let self, let tab else { return }
        self.thumbnails[address] = thumbnail
        // The deck's art may have changed while this one loaded.
        guard self.shown[tab.identifier] == address else { return }
        tab.image = thumbnail
      }
    }.resume()
  }

  /// The middle of a picture as a small square with rounded corners, in its own colors rather than the tint.
  private static func square(_ picture: UIImage) -> UIImage {
    let size = CGSize(width: thumbnailSize, height: thumbnailSize)
    let format = UIGraphicsImageRendererFormat()
    format.scale = 3
    let scale = max(size.width / picture.size.width, size.height / picture.size.height)
    let drawn = CGSize(width: picture.size.width * scale, height: picture.size.height * scale)
    let origin = CGPoint(x: (size.width - drawn.width) / 2, y: (size.height - drawn.height) / 2)
    return UIGraphicsImageRenderer(size: size, format: format).image { _ in
      UIBezierPath(roundedRect: CGRect(origin: .zero, size: size), cornerRadius: 6).addClip()
      picture.draw(in: CGRect(origin: origin, size: drawn))
    }.withRenderingMode(.alwaysOriginal)
  }

  // MARK: UITabBarControllerDelegate

  func tabBarController(_ tabBarController: UITabBarController, shouldSelectTab tab: UITab) -> Bool {
    if isOurs(tab) {
      if let link = details[tab.identifier] { onSelect(link.section, link.id) }
      return false
    }
    return original?.tabBarController?(tabBarController, shouldSelectTab: tab) ?? true
  }

  func tabBarController(_ tabBarController: UITabBarController, didSelectTab selectedTab: UITab, previousTab: UITab?) {
    // Putting the groups in isn't the person choosing a tab.
    if applying || isOurs(selectedTab) { return }
    original?.tabBarController?(tabBarController, didSelectTab: selectedTab, previousTab: previousTab)
  }

  /// Every other delegate call goes to react-native-screens as before.
  override func responds(to selector: Selector!) -> Bool {
    super.responds(to: selector) || (original?.responds(to: selector) ?? false)
  }

  override func forwardingTarget(for selector: Selector!) -> Any? {
    if let original, original.responds(to: selector) { return original }
    return super.forwardingTarget(for: selector)
  }

  // MARK: UITabBarController.Sidebar.Delegate

  func tabBarController(
    _ tabBarController: UITabBarController,
    sidebar: UITabBarController.Sidebar,
    contextMenuConfigurationFor tab: UITab
  ) -> UIContextMenuConfiguration? {
    guard let link = details[tab.identifier], let pinned = link.pinned else { return nil }
    return UIContextMenuConfiguration(actionProvider: { [weak self] _ in
      let pin = UIAction(title: pinned ? "Unpin" : "Pin", image: UIImage(systemName: pinned ? "pin.slash" : "pin")) { _ in
        self?.onTogglePin(link.id)
      }
      return UIMenu(children: [pin])
    })
  }
}
