# mobile/app

The **single GAARSI Flutter application** (package `gaarsi`, Android and iOS).

- One app serves both **Customer** and **Driver**; the role comes from the authenticated user and selects the navigation shell (added with authentication).
- Stack: Riverpod (state), GoRouter (navigation), Dio (HTTP). flutter_map and Geolocator arrive with the tracking tasks.
- This folder is intentionally **not** part of the pnpm workspace.
- The logo is not approved yet, so the app shows a text wordmark only.

## Structure

```
lib/
  main.dart                 ProviderScope + app entry
  app.dart                  MaterialApp.router
  core/
    config/env.dart         API_BASE_URL (--dart-define)
    network/api_client.dart Shared Dio client
    router/app_router.dart  GoRouter routes
    theme/                  GaarsiColors + Material 3 theme
  features/<feature>/       Feature-first: data/, presentation/
test/                       Widget and unit tests
```

## Prerequisites

Flutter stable (3.50+), Android SDK at `C:\Android\Sdk`, emulator `gaarsi_galaxy_lite`
(Android 15 Google APIs x86_64 without Play Store, 720×1560 at 280 dpi, 4 cores, hardware
GPU). Its settings are in `C:\Android\avd\gaarsi_galaxy_lite.avd\config.ini`; keep
`hw.gpu.mode = host`, because the `auto` mode picks software rendering on this laptop and
makes the emulator freeze.

## Commands (run in `mobile/app`)

```powershell
flutter emulators --launch gaarsi_galaxy_lite
flutter pub get
flutter analyze
flutter test
flutter run -d emulator-5554
```

The app checks the backend's `GET /health`. On the Android emulator the default
`API_BASE_URL` is `http://10.0.2.2:4000` (the host machine's `localhost:4000`), so
start the backend first with `pnpm --filter backend dev` from the repo root.
Override it with `flutter run --dart-define=API_BASE_URL=https://...`.

Plain HTTP is allowed in **debug builds only** (`android/app/src/debug/AndroidManifest.xml`);
release builds stay HTTPS-only.
