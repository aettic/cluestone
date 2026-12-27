import AppIntents
import SwiftUI
import UIKit
import WidgetKit

/// The App Group the app and the widget share (also set in app.json, ios.entitlements).
let appGroup = "group.com.aettic.cluestone"

/// One of a deck's latest games.
struct WidgetGame: Codable, Identifiable, Hashable {
  let id: String
  /// "win", "loss", "draw" or "abandoned".
  let result: String
  /// Already written out in the device's language.
  let date: String
  /// Who else played, such as "Sam, Alex"; empty when nobody is recorded.
  let opponents: String
}

/// One deck as the app writes it for the widget (src/data/widget-sync.ts).
struct WidgetDeck: Codable, Identifiable, Hashable {
  let id: String
  let name: String
  /// Commander names joined with " & "; nil when the deck has none yet.
  let commander: String?
  /// Color identity letters in WUBRG order, such as "WUB". Empty is colorless.
  let colors: String
  let wins: Int
  let losses: Int
  /// The artwork's image address (Scryfall's art crop) and its artist.
  let art: String?
  let artist: String?
  /// Newest first. Missing in a snapshot from before the large widget.
  let recent: [WidgetGame]?
}

struct DeckSnapshot: Codable {
  let decks: [WidgetDeck]
}

enum DeckStore {
  static let key = "deckSnapshot"

  static func load() -> [WidgetDeck] {
    guard
      let json = UserDefaults(suiteName: appGroup)?.string(forKey: key),
      let data = json.data(using: .utf8),
      let snapshot = try? JSONDecoder().decode(DeckSnapshot.self, from: data)
    else { return [] }
    return snapshot.decks
  }

  /// The chosen deck, or the first one (the most recently changed) before one is chosen or after it is deleted.
  static func deck(id: String?) -> WidgetDeck? {
    let decks = load()
    return decks.first(where: { $0.id == id }) ?? decks.first
  }
}

/// Downloads a deck's artwork once and keeps it in the App Group, so the widget redraws offline.
enum ArtCache {
  private static var folder: URL? {
    guard let base = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup) else { return nil }
    let folder = base.appendingPathComponent("widget-art", isDirectory: true)
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    return folder
  }

  private static func fileName(for address: String) -> String {
    let safe = address.unicodeScalars.map { CharacterSet.alphanumerics.contains($0) ? Character($0) : "_" }
    return String(safe.suffix(120)) + ".img"
  }

  static func image(for address: String?) async -> UIImage? {
    guard let address, let url = URL(string: address), let folder else { return nil }
    let file = folder.appendingPathComponent(fileName(for: address))
    if let data = try? Data(contentsOf: file), let image = UIImage(data: data) { return image }
    var request = URLRequest(url: url)
    request.timeoutInterval = 15
    guard
      let (data, response) = try? await URLSession.shared.data(for: request),
      (response as? HTTPURLResponse)?.statusCode == 200,
      let image = UIImage(data: data)
    else { return nil }
    try? data.write(to: file)
    return image
  }
}

// MARK: - Choosing the deck (the widget's edit screen)

struct DeckEntity: AppEntity {
  static var typeDisplayRepresentation = TypeDisplayRepresentation(name: "Deck")
  static var defaultQuery = DeckQuery()

  let id: String
  let name: String

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(name)")
  }
}

struct DeckQuery: EntityQuery {
  func entities(for identifiers: [String]) async throws -> [DeckEntity] {
    DeckStore.load().filter { identifiers.contains($0.id) }.map { DeckEntity(id: $0.id, name: $0.name) }
  }

  func suggestedEntities() async throws -> [DeckEntity] {
    DeckStore.load().map { DeckEntity(id: $0.id, name: $0.name) }
  }
}

struct SelectDeckIntent: WidgetConfigurationIntent {
  static var title: LocalizedStringResource = "Deck spotlight"
  static var description = IntentDescription("Choose the deck this widget shows.")

  @Parameter(title: "Deck")
  var deck: DeckEntity?
}
