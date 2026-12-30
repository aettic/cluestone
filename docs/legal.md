# Legal Notes

These notes are research to guide product decisions. They are not legal advice.

## Wizards of the Coast Fan Content Policy

Source: [Fan Content Policy](https://company.wizards.com/en/legal/fancontentpolicy), last updated November 15, 2017, read on 2026-12-13.

### What it says

* **Fan Content** is anything a fan makes that uses or is based on Wizards' intellectual property. The examples given are fan art, videos, podcasts, blogs, websites and streams. **Apps and software are not mentioned**, either way.
* **It must be free.** Fan Content cannot require payments, surveys, downloads, subscriptions, or email registration to access. It cannot be sold or licensed for money.
* **Some revenue is allowed.** Sponsorships, ads and donations (including Patreon) are fine as long as they do not get in the way of access. Sponsors must not be Wizards competitors or harm Wizards' reputation. Other paid licensing needs written permission in advance.
* **Logos and trademarks** cannot be used without written permission.
* **Verbatim copying** of Wizards' content does not count as Fan Content. Counterfeit or proxy cards are not allowed.
* **A disclaimer is required.** The policy gives a template: the work is unofficial Fan Content permitted under the Fan Content Policy, it is not approved or endorsed by Wizards, portions of the materials are the property of Wizards of the Coast, followed by the copyright line ©Wizards of the Coast LLC.
* It must be clear that the work is unofficial and not affiliated with Wizards.

### What this means for Cluestone

* **Keep the app free.** No price, no paid tier, no paid features, no ads. Optional donations may be accepted, which the policy allows as long as nothing is locked behind them. (Decided by Taylor, 2026-12-13.)
* **Donations on iOS.** Apple has its own rules for donations and tips inside an iOS app (App Review Guidelines, section 3.1). Check them before adding a donate button to the iOS app; a link on the website is the simplest option.
* **Keep sign-in optional.** Requiring an account to use the app would conflict with "no email registration". Requiring sign-in only for sync, as planned, is consistent with the policy.
* **Show the disclaimer.** Put the policy's disclaimer in the app's About screen, on the website footer, and in the App Store description.
* **Name and icon.** Do not use "Magic: The Gathering", "MTG", the Magic logo, or the planeswalker symbol in the app's name, icon or screenshots' branding. Describing the app as "for Magic: The Gathering Commander players" in the description is normal practice for companion apps, but avoid anything that looks official.
* **Card images and text.** Cluestone shows card images and rules text fetched from Scryfall, as many established companion apps do, to help players manage their own decks. It is not reposting Wizards' content for its own sake, and it never prints proxies. The playtest mode should not offer printing or exporting card images.
* **Mana and set symbols.** Researched 2026-12-26. What the app uses: the mana and card symbols in `mana-symbol-data.ts` and `card-symbol-data.ts` are SVGs from Scryfall's symbology (copied from the Obsidian plugin), and card text symbols load from `svgs.scryfall.io/card-symbols/`. Nothing in the app code or docs names MTG Vectors, so it does not appear to be used here. What the sources say:
  * Scryfall's API docs describe the symbol SVGs (`svg_uri`) but give no license or usage terms for them, and its "Use of Scryfall Data and Images" rules (no cropping the copyright or artist line, no distorting or recoloring card images, no watermarks, no paywalling Scryfall data, no Scryfall logos or implied endorsement) don't mention symbols.
  * The symbols are Wizards of the Coast's artwork, so no one else can license them. They fall under the same footing as the card images: unofficial fan use under the Fan Content Policy, with the disclaimer already shown in Settings.
  * MTG Vectors (github.com/Investigamer/mtg-vectors) is MPL-2.0 licensed per its repository page, and it gives no Wizards ownership disclaimer. If it is ever bundled, keep its license file and attribution with it. (Its license file itself could not be read during the research; check it before using.)
  * Decision for Taylor: the lowest-risk path is to keep the Fan Content disclaimer, keep the symbols at their natural look (no recoloring beyond the plain black glyph on colored bars), and optionally ask Scryfall (via their contact page) whether bundling copies of the symbol SVGs is fine. Asking is not required to ship.
* **App downloads.** The rule against requiring "downloads" was written with downloadable fan files in mind. A free App Store app is a gray area that the policy does not address. Shipping a free web app alongside the iOS app helps, because anyone can use Cluestone without installing anything.

### Remaining uncertainty

The policy does not explicitly cover software, so no reading of it is certain. Many free deck-building and life-tracking apps operate on this basis without a separate agreement. Because Cluestone is free and non-commercial, it sits well within the policy's intent. For full certainty, Wizards can be asked for written permission through the contact listed on the policy page.

## Scryfall

Checked by Taylor on 2026-12-13: Scryfall's API may be used by free apps that add their own service rather than recreating Scryfall. Cluestone qualifies. The app must still follow their rate limits and image-use guidelines (see `database/api_calls.md`).

## Set symbols

The set symbol on card spotlight is Scryfall's own set icon (`svgs.scryfall.io/sets/<name>.svg`), fetched when needed and drawn in the text color. Which icon a set code uses comes from `icon_svg_uri` in Scryfall's sets list (`set-icon-names.ts`). The symbols are Wizards of the Coast trademarks. Keyrune was tried first and dropped: its single-color redraws lose inner detail.

## Fonts

* **Bebas Neue** (Dharma Type, © 2010) sets the life counter and commander damage numbers in the life tracker. It is licensed under the SIL Open Font License 1.1. The license and the font's readme are kept next to the font file in `apps/mobile-web/assets/fonts/BebasNeue/` and must stay with it.
* **Galata Sans** has its license beside it in `apps/mobile-web/assets/fonts/`.
