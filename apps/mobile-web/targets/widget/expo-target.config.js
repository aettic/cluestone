/**
 * Cluestone's Home Screen widgets (WidgetKit). The app writes a snapshot of the decks into the
 * shared App Group; the widget reads it. See src/data/widget-sync.ts.
 *
 * @type {import('@bacons/apple-targets/app.plugin').ConfigFunction}
 */
module.exports = (config) => ({
  type: 'widget',
  name: 'CluestoneWidgets',
  displayName: 'Cluestone',
  deploymentTarget: '17.0',
  frameworks: ['SwiftUI', 'WidgetKit', 'AppIntents'],
  entitlements: {
    'com.apple.security.application-groups': config.ios.entitlements['com.apple.security.application-groups'],
  },
  images: {
    'pip-W': '../../assets/widget/pip-W.png',
    'pip-U': '../../assets/widget/pip-U.png',
    'pip-B': '../../assets/widget/pip-B.png',
    'pip-R': '../../assets/widget/pip-R.png',
    'pip-G': '../../assets/widget/pip-G.png',
    'pip-C': '../../assets/widget/pip-C.png',
    'icon-trophy': '../../assets/widget/icon-trophy.png',
    'icon-swords': '../../assets/widget/icon-swords.png',
    'icon-handshake': '../../assets/widget/icon-handshake.png',
    'icon-flag': '../../assets/widget/icon-flag.png',
    'icon-nib': '../../assets/widget/icon-nib.png',
  },
});
