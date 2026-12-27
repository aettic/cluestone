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
      deck: WidgetDeck(id: "", name: "Your deck", commander: "Commander", colors: "WUBRG", wins: 6, losses: 4, art: nil, artist: "Artist"),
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
    .description("A deck's artwork, record, and commander.")
    .supportedFamilies([.systemMedium])
    .contentMarginsDisabled()
  }
}

struct DeckSpotlightView: View {
  let entry: DeckEntry

  var body: some View {
    Group {
      if let deck = entry.deck {
        content(deck)
          // Tapping opens the deck's page in the app (the route is /decks/<id>).
          .widgetURL(URL(string: "cluestone://decks/\(deck.id)"))
      } else {
        VStack(spacing: 4) {
          Text("No decks yet").font(.headline)
          Text("Add a deck in Cluestone").font(.caption).foregroundStyle(.secondary)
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
      // Darker under the text on the left, lighter toward the ring.
      LinearGradient(
        colors: [Color.black.opacity(0.78), Color.black.opacity(0.35)],
        startPoint: .leading, endPoint: .trailing)
    }
  }

  private func content(_ deck: WidgetDeck) -> some View {
    HStack(alignment: .top, spacing: 8) {
      VStack(alignment: .leading, spacing: 3) {
        HStack(spacing: 5) {
          Text(deck.name)
            .font(.system(size: 17, weight: .bold))
            .lineLimit(1)
            .minimumScaleFactor(0.6)
          pips(deck.colors)
        }
        if let commander = deck.commander {
          Text(commander)
            .font(.system(size: 12))
            .foregroundStyle(.white.opacity(0.85))
            .lineLimit(2)
        }
        Spacer(minLength: 0)
        if let artist = deck.artist {
          HStack(spacing: 4) {
            Image("icon-nib").resizable().scaledToFit().frame(width: 11, height: 11)
            Text(artist).font(.system(size: 11)).lineLimit(1)
          }
          .foregroundStyle(.white.opacity(0.85))
        }
      }
      .foregroundStyle(.white)
      .shadow(color: .black.opacity(0.6), radius: 2)
      .frame(maxWidth: .infinity, alignment: .leading)

      VStack(spacing: 8) {
        WinRing(wins: deck.wins, losses: deck.losses, size: 84)
        HStack(spacing: 14) {
          count(icon: "icon-trophy", value: deck.wins)
          count(icon: "icon-swords", value: deck.losses)
        }
      }
      .frame(width: 96)
    }
    .padding(16)
  }

  private func pips(_ colors: String) -> some View {
    let letters = colors.isEmpty ? ["C"] : colors.map { String($0) }
    return HStack(spacing: 2) {
      ForEach(letters, id: \.self) { letter in
        Image("pip-\(letter)").resizable().scaledToFit().frame(width: 14, height: 14)
      }
    }
  }

  private func count(icon: String, value: Int) -> some View {
    HStack(spacing: 3) {
      Image(icon).resizable().scaledToFit().frame(width: 14, height: 14)
      Text("\(value)").font(.system(size: 14, weight: .semibold)).foregroundStyle(.white)
    }
  }
}
