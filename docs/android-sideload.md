# Android: building an APK to sideload

Cluestone's Android build uses the same code as the web app: the toolbar runs along the top (as on desktop web), dialogs are in-app modals, and the iOS-only parts (widgets, iPad sidebar, Duo hinge and bar, swipe rows, Apple sign-in) switch themselves off. An Android build of this code bundles and prebuilds cleanly, but it has **not yet been run on a device or emulator**; expect some polish.

## Build the APK

From `apps/mobile-web`, once `eas login` is done:

```bash
eas build --profile android-apk --platform android
```

The `android-apk` profile makes an installable `.apk` (not a Play Store bundle) using the production Supabase and PowerSync values. The first run asks EAS to create an Android signing key; say yes and let it manage it. Expo's free plan counts Android builds separately from iOS ones.

For a build that connects to `npm start` (like the iOS development build), use `--profile android-dev`.

## Install it

Open the link EAS prints on the phone, download the APK and tap it. Android asks you to allow installs from that browser or file manager once. Or with a cable and USB debugging: `adb install cluestone.apk`.

## Known gaps

- **Sign-in:** email codes work. Google and Apple buttons are hidden on Android. Google needs an Android OAuth client in the `aettic-cluestone` Google Cloud project, tied to the app's package name (`com.aettic.cluestone`) and the signing key's SHA-1 (`eas credentials`), plus enabling it in `social-sign-in.ts`.
- **Widgets:** iOS only.
- **Tracker:** no swipe gestures yet (iOS only), and the system navigation bar is not hidden.
- **Sharing:** Google's developer verification for sideloaded apps rolls out in 2027; see <https://developer.android.com/developer-verification/guides> (there is a hobbyist option for up to 20 devices).
