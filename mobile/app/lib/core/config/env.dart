/// Build-time configuration. Override with --dart-define=API_BASE_URL=...
abstract final class Env {
  /// Default reaches the host machine's localhost from the Android emulator.
  static const apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://10.0.2.2:4000',
  );

  /// Map tiles (doc 08, OSM tile policy): a configuration value, so another provider can be
  /// swapped in with --dart-define=TILE_URL=... The OSM servers are for development and
  /// demos only; a public launch needs a tile provider or a self-hosted tile server.
  static const tileUrl = String.fromEnvironment(
    'TILE_URL',
    defaultValue: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  );

  /// Identifies the app to the tile server, as the OSM tile policy requires.
  static const tileUserAgentPackage = 'so.gaarsi.gaarsi';
}
