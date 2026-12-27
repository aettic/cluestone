# Home Screen widgets

Cluestone's widgets are a WidgetKit extension in `apps/mobile-web/targets/widget` (SwiftUI), linked into the Xcode project by `@bacons/apple-targets` at prebuild. iPhone and iPad only; the extension needs a new development or TestFlight build.

Sizes are named by grid cells (an app icon is 1x1): small 2x2, medium 2x4, large 4x4, full screen 6x4. WidgetKit has no 1x1 widget.

## Deck spotlight (2x4, iOS medium)

* Background: the deck's artwork (the chosen artwork, else the first commander's), under a dark fade for the text.
* Left: deck name with its color pips, the commander name, and at the bottom the artist's nib and name.
* Right: the same win ring as the app (green wins, red losses, win rate in the middle, draws not counted), with the trophy and crossed-swords counts underneath.
* Tap: opens that deck (`cluestone://decks/<id>`).
* Choosing the deck: press and hold the widget, Edit Widget, Deck. Until one is chosen it shows the most recently changed deck.

## How the data gets there

The widget can't open the app's database. `src/data/widget-sync.ts` writes a JSON snapshot of the decks (name, commander, colors, record, artwork address, artist) into the shared App Group `group.com.aettic.cluestone` and asks iOS to redraw. `WidgetSync` runs it on start, when sync brings changes, and when the app goes to the background. The widget downloads each artwork once into the App Group and reuses it.

The pips, trophy, swords, and nib are PNGs in `apps/mobile-web/assets/widget`, drawn from the same SVGs and Lucide icons the app uses.

## Building

EAS registers the widget's own app ID (`com.aettic.cluestone.CluestoneWidgets`) and the App Group, and asks to update the provisioning profiles: say yes. `ios.appleTeamId` is set in `app.json` so a local `expo prebuild` signs the app and the widget.
