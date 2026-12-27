import SwiftUI
import WidgetKit

struct DeckEntry: TimelineEntry {
  let date: Date
  let deck: WidgetDeck?
  let art: UIImage?
}

struct DeckSpotlightProvider: AppIntentTimelineProvider {
  func placeholder(in context: Context) -> DeckEntry {
    DeckEntry(
      date: .now,
      deck: WidgetDeck(
        id: "", name: "Your deck", commander: "Commander", colors: "WUBRG", wins: 6, losses: 4, art: nil, artist: "Artist",
        recent: [
          WidgetGame(id: "1", result: "win", date: "Friday", opponents: "Friends"),
          WidgetGame(id: "2", result: "loss", date: "Friday", opponents: "Friends"),
        ]),
      art: nil)
  }

  func snapshot(for configuration: SelectDeckIntent, in context: Context) async -> DeckEntry {
    await entry(for: configuration)
  }

  func timeline(for configuration: SelectDeckIntent, in context: Context) async -> Timeline<DeckEntry> {
    // The app asks for a reload whenever its decks change; this is only a fallback.
    Timeline(entries: [await entry(for: configuration)], policy: .after(.now.addingTimeInterval(6 * 3600)))
  }

  private func entry(for configuration: SelectDeckIntent) async -> DeckEntry {
    let deck = DeckStore.deck(id: configuration.deck?.id)
    return DeckEntry(date: .now, deck: deck, art: await ArtCache.image(for: deck?.art))
  }
}

struct DeckSpotlightWidget: Widget {
  let kind = "DeckSpotlight"

  var body: some WidgetConfiguration {
    AppIntentConfiguration(kind: kind, intent: SelectDeckIntent.self, provider: DeckSpotlightProvider()) { entry in
      DeckSpotlightView(entry: entry)
    }
    .configurationDisplayName("Deck spotlight")
    .description("A deck's artwork, commander and record. The large size adds recent games and a New game button.")
    .supportedFamilies([.systemMedium, .systemLarge])
    .contentMarginsDisabled()
  }
}

/// Cluestone's brand teal, as in the app (src/theme/colors.ts).
private let brandTeal = Color(red: 0x01 / 255, green: 0xb6 / 255, blue: 0xbc / 255)

struct DeckSpotlightView: View {
  @Environment(\.widgetFamily) private var family
  let entry: DeckEntry

  var body: some View {
    Group {
      if let deck = entry.deck {
        Group {
          if family == .systemLarge {
            LargeDeck(deck: deck)
          } else {
            MediumDeck(deck: deck)
          }
        }
        .padding(16)
        // Tapping opens the deck's page in the app (the route is /decks/<id>).
        .widgetURL(URL(string: "cluestone://decks/\(deck.id)"))
      } else {
        VStack(spacing: 4) {
          Text("No decks yet").font(.headline)
          Text("Add a deck in Cluestone").font(.caption).opacity(0.7)
        }
        .foregroundStyle(.white)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
      }
    }
    .containerBackground(for: .widget) { background }
  }

  private var background: some View {
    ZStack {
      Color(red: 0x1e / 255, green: 0x1e / 255, blue: 0x1f / 255)
      if let art = entry.art {
        GeometryReader { proxy in
          Image(uiImage: art)
            .resizable()
            .scaledToFill()
            .frame(width: proxy.size.width, height: proxy.size.height)
            .clipped()
        }
      }
      if family == .systemLarge {
        // Darker behind the text at the top and the games at the bottom; the art shows between them.
        LinearGradient(
          colors: [.black.opacity(0.6), .black.opacity(0.2), .black.opacity(0.5)],
          startPoint: .top, endPoint: .bottom)
      } else {
        // Darker under the text on the left, lighter toward the ring.
        LinearGradient(
          colors: [.black.opacity(0.62), .black.opacity(0.24)],
          startPoint: .leading, endPoint: .trailing)
      }
    }
  }
}

/// 2x4: the deck on the left; the ring and counts fill the right side from top to bottom.
private struct MediumDeck: View {
  let deck: WidgetDeck

  var body: some View {
    GeometryReader { proxy in
      let ring = min(proxy.size.height - RecordColumn.countsHeight - RecordColumn.spacing, proxy.size.width * 0.42)
      HStack(alignment: .top, spacing: 12) {
        VStack(alignment: .leading, spacing: 3) {
          DeckHeading(deck: deck)
          Spacer(minLength: 0)
          ArtistCredit(artist: deck.artist)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        RecordColumn(deck: deck, ringSize: max(ring, 0))
      }
      .frame(width: proxy.size.width, height: proxy.size.height)
    }
  }
}

/// 4x4: the deck and its record on top; recent games and New game at the bottom.
private struct LargeDeck: View {
  let deck: WidgetDeck

  var body: some View {
    // As many games as fit: the large size is much shorter on some devices.
    ViewThatFits(in: .vertical) {
      layout(games: 3)
      layout(games: 2)
      layout(games: 1)
    }
  }

  private func layout(games count: Int) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack(alignment: .top, spacing: 12) {
        VStack(alignment: .leading, spacing: 3) {
          DeckHeading(deck: deck)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        RecordColumn(deck: deck, ringSize: 100)
      }
      Spacer(minLength: 10)
      games(count)
      HStack(spacing: 12) {
        ArtistCredit(artist: deck.artist)
          .frame(maxWidth: .infinity, alignment: .leading)
        newGame
      }
      .padding(.top, 10)
    }
  }

  @ViewBuilder
  private func games(_ count: Int) -> some View {
    let recent = Array((deck.recent ?? []).prefix(count))
    if recent.isEmpty {
      Text("No games yet")
        .font(.system(size: 13, weight: .medium))
        .foregroundStyle(.white.opacity(0.85))
        .shadow(color: .black.opacity(0.7), radius: 2)
    } else {
      VStack(spacing: 6) {
        ForEach(recent) { game in
          OptionalLink(address: "cluestone://games/\(game.id)") { GameRow(game: game) }
        }
      }
    }
  }

  private var newGame: some View {
    // The tracker seats this deck, and asks first if a game is still being played.
    OptionalLink(address: "cluestone://tracker?new=widget&deck=\(deck.id)") {
      HStack(spacing: 5) {
        Image(systemName: "plus").font(.system(size: 13, weight: .bold))
        Text("New game").font(.system(size: 14, weight: .semibold))
      }
      .foregroundStyle(.white)
      .padding(.horizontal, 14)
      .frame(height: 34)
      .background(brandTeal, in: Capsule())
    }
    .fixedSize()
  }
}

/// A link to a place in the app; just its label if the address is no good.
private struct OptionalLink<Label: View>: View {
  let address: String
  @ViewBuilder let label: () -> Label

  var body: some View {
    if let url = URL(string: address) {
      Link(destination: url, label: label)
    } else {
      label()
    }
  }
}

/// A recent game, as on the deck's page: the result as an icon and a colored edge, the date, and who else played.
private struct GameRow: View {
  let game: WidgetGame

  private var look: (label: String, icon: String, edge: Color) {
    switch game.result {
    case "win": return ("Win", "icon-trophy", winColor)
    case "loss": return ("Loss", "icon-swords", lossColor)
    case "draw": return ("Draw", "icon-handshake", .white.opacity(0.4))
    default: return ("Abandoned", "icon-flag", .white.opacity(0.4))
    }
  }

  var body: some View {
    HStack(spacing: 9) {
      Image(look.icon).resizable().scaledToFit().frame(width: 17, height: 17)
      Text(game.date)
        .font(.system(size: 13, weight: .semibold))
        .layoutPriority(1)
      Text(game.opponents.isEmpty ? "" : "vs \(game.opponents)")
        .font(.system(size: 12))
        .foregroundStyle(.white.opacity(0.8))
        .frame(maxWidth: .infinity, alignment: .leading)
    }
    .lineLimit(1)
    .foregroundStyle(.white)
    .padding(.leading, 13)
    .padding(.trailing, 10)
    .frame(height: 34)
    .background(Color.black.opacity(0.45))
    .overlay(alignment: .leading) { look.edge.frame(width: 4) }
    .clipShape(RoundedRectangle(cornerRadius: 9, style: .continuous))
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("\(look.label), \(game.date)\(game.opponents.isEmpty ? "" : ", against \(game.opponents)")")
  }
}

/// The deck's name with its color pips, and its commander. Both names wrap; the pips follow the
/// last word, or move to the next line together.
private struct DeckHeading: View {
  let deck: WidgetDeck

  /// Deck names can have 64 characters: a long one is smaller, so it and the pips always fit.
  private var nameSize: CGFloat { deck.name.count > 32 ? 14 : 17 }

  var body: some View {
    Group {
      Text("\(Text(verbatim: deck.name)) \(pips)")
        .font(.system(size: nameSize, weight: .bold))
        .lineLimit(4)
        .accessibilityLabel(Text(verbatim: deck.name))
      if let commander = deck.commander {
        Text(verbatim: commander)
          .font(.system(size: 12))
          .opacity(0.9)
          .lineLimit(2)
      }
    }
    .multilineTextAlignment(.leading)
    .foregroundStyle(.white)
    .shadow(color: .black.opacity(0.7), radius: 2)
  }

  /// All the pips drawn into one image, which a line break can't split.
  private var pips: Text {
    let size: CGFloat = 14
    let gap: CGFloat = 2
    let letters = deck.colors.isEmpty ? ["C"] : deck.colors.map { String($0) }
    let width = CGFloat(letters.count) * (size + gap) - gap
    let format = UIGraphicsImageRendererFormat()
    format.scale = 3
    format.opaque = false
    let strip = UIGraphicsImageRenderer(size: CGSize(width: width, height: size), format: format).image { _ in
      for (index, letter) in letters.enumerated() {
        UIImage(named: "pip-\(letter)")?.draw(in: CGRect(x: CGFloat(index) * (size + gap), y: 0, width: size, height: size))
      }
    }
    return Text(Image(uiImage: strip).renderingMode(.original)).baselineOffset(-1.5)
  }
}

private struct ArtistCredit: View {
  let artist: String?

  var body: some View {
    if let artist {
      HStack(spacing: 4) {
        Image("icon-nib").resizable().scaledToFit().frame(width: 11, height: 11)
        Text(artist).font(.system(size: 11)).lineLimit(1)
      }
      .foregroundStyle(.white)
      .opacity(0.9)
      .shadow(color: .black.opacity(0.7), radius: 2)
    }
  }
}

/// The win ring with the number of wins and losses under it.
private struct RecordColumn: View {
  static let countsHeight: CGFloat = 22
  static let spacing: CGFloat = 8

  let deck: WidgetDeck
  let ringSize: CGFloat

  var body: some View {
    VStack(spacing: Self.spacing) {
      WinRing(wins: deck.wins, losses: deck.losses, size: ringSize)
      HStack(spacing: 14) {
        count(icon: "icon-trophy", value: deck.wins)
        count(icon: "icon-swords", value: deck.losses)
      }
      .frame(height: Self.countsHeight)
      .fixedSize()
    }
    .shadow(color: .black.opacity(0.5), radius: 2)
  }

  private func count(icon: String, value: Int) -> some View {
    HStack(spacing: 4) {
      Image(icon).resizable().scaledToFit().frame(width: 19, height: 19)
      Text("\(value)").font(.system(size: 18, weight: .semibold)).foregroundStyle(.white)
    }
  }
}
