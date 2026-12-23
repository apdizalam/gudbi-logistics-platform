import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;
import 'package:http/retry.dart';
import 'package:latlong2/latlong.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../config/env.dart';
import '../design/tokens.dart';
import '../design/typography.dart';
import '../l10n/l10n.dart';

/// Where maps open when there is no better point: central Hargeisa.
const defaultMapCenter = LatLng(9.5624, 44.0770);

/// The attribution the OSM tile policy requires on every map. The same in every language.
const osmAttribution = '© OpenStreetMap contributors';

/// Highest zoom the tile server draws (OSM: 19). The map may zoom one level past it.
const tileMaxNativeZoom = 19;
const mapMaxZoom = 20.0;

/// Tiles kept on the phone (flutter_map's built-in cache, which honours the tile server's
/// cache headers as the OSM tile policy asks). 200 MB is several cities at street level.
const tileCacheBytes = 200 * 1000 * 1000;

/// The tile layer. Tests replace it so they never call the tile server.
final tileLayerProvider = Provider<Widget>((ref) => const GudbiTileLayer());

/// Map options with GUDBI's defaults: quiet land colour behind tiles that are still on
/// their way (never flutter_map's grey grid) and the zoom range the tiles support.
MapOptions gudbiMapOptions({
  LatLng? initialCenter,
  double initialZoom = 13,
  CameraFit? initialCameraFit,
  InteractionOptions interactionOptions = const InteractionOptions(),
  VoidCallback? onMapReady,
  void Function(MapCamera camera, bool hasGesture)? onPositionChanged,
  double minZoom = 3,
  void Function(TapPosition tap, LatLng point)? onTap,
}) => MapOptions(
  onTap: onTap,
  initialCenter: initialCenter ?? defaultMapCenter,
  initialZoom: initialZoom,
  initialCameraFit: initialCameraFit,
  interactionOptions: interactionOptions,
  onMapReady: onMapReady,
  onPositionChanged: onPositionChanged,
  minZoom: minZoom,
  maxZoom: mapMaxZoom,
  backgroundColor: GudbiColors.mapLand,
  backgroundGridOptions: null,
);

/// A map with GUDBI's tiles and the OSM attribution always visible. [bottomInset] keeps
/// the attribution above a sheet drawn over the map's lower part.
class GudbiMap extends ConsumerWidget {
  const GudbiMap({
    super.key,
    required this.options,
    this.mapController,
    this.children = const [],
    this.bottomInset,
  });

  final MapOptions options;
  final MapController? mapController;

  /// Layers drawn above the tiles (markers and so on).
  final List<Widget> children;

  final ValueListenable<double>? bottomInset;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    Widget attribution(double bottom) => Positioned(
      right: 0,
      bottom: bottom,
      child: Semantics(
        key: const Key('osm-attribution'),
        label: osmAttribution,
        child: ExcludeSemantics(
          child: DecoratedBox(
            decoration: const BoxDecoration(
              color: GudbiColors.white,
              borderRadius: BorderRadius.only(
                topLeft: Radius.circular(GudbiRadius.xs),
              ),
            ),
            child: Padding(
              padding: const EdgeInsets.symmetric(
                horizontal: GudbiSpacing.xs,
                vertical: GudbiSpacing.xxs,
              ),
              child: Text(
                osmAttribution,
                style: GudbiTypography.caption.copyWith(
                  color: GudbiColors.slate900,
                ),
              ),
            ),
          ),
        ),
      ),
    );
    return FlutterMap(
      options: options,
      mapController: mapController,
      children: [
        ref.watch(tileLayerProvider),
        ...children,
        Stack(
          children: [
            if (bottomInset case final inset?)
              ValueListenableBuilder(
                valueListenable: inset,
                builder: (_, bottom, _) =>
                    Stack(children: [attribution(bottom)]),
              )
            else
              attribution(0),
          ],
        ),
      ],
    );
  }
}

/// What the tiles are doing, for the loading and error states.
enum TileState { loading, ready, failing, offline }

/// The OSM tiles, with what the map says while they load or when they cannot: a quiet
/// "Loading map" note, and after repeated failures an explanation and Retry (it also retries
/// by itself every [_autoRetry]). Errors are logged in debug builds.
class GudbiTileLayer extends StatefulWidget {
  const GudbiTileLayer({super.key});

  @override
  State<GudbiTileLayer> createState() => _GudbiTileLayerState();
}

class _GudbiTileLayerState extends State<GudbiTileLayer> {
  static const _showLoadingAfter = Duration(milliseconds: 1200);
  static const _autoRetry = Duration(seconds: 20);
  static const _failuresBeforeError = 4;

  /// One HTTP client for every map, never closed. flutter_map shares a tile's download
  /// between all maps that show it (images are cached by URL), so a download belongs to
  /// whichever map asked first. If that map closed its client when it went away, or
  /// aborted the download when the tile left its view, every other map showing the tile
  /// would get a transparent image and no error. A client passed in is never closed by
  /// flutter_map, and downloads are left to finish (they also fill the disk cache).
  static final http.Client _client = RetryClient(http.Client());

  /// This layer's tile provider: a new one for each retry, on the shared client.
  late NetworkTileProvider _provider;

  final _state = ValueNotifier(TileState.loading);
  var _generation = 0;
  var _failures = 0;
  var _loaded = 0;
  bool _loadingVisible = false;
  Timer? _loadingTimer;
  Timer? _retryTimer;

  @override
  void initState() {
    super.initState();
    _start();
  }

  void _start() {
    _provider = NetworkTileProvider(
      httpClient: _client,
      abortObsoleteRequests: false,
      cachingProvider: BuiltInMapCachingProvider.getOrCreateInstance(
        maxCacheSize: tileCacheBytes,
      ),
    );
    _failures = 0;
    _loaded = 0;
    _loadingVisible = false;
    _state.value = TileState.loading;
    _loadingTimer?.cancel();
    _loadingTimer = Timer(_showLoadingAfter, () {
      if (mounted && _loaded == 0) setState(() => _loadingVisible = true);
    });
  }

  void _retry() {
    _retryTimer?.cancel();
    setState(() {
      _generation++;
      _start();
    });
  }

  void _onTile(TileImage tile) {
    if (!tile.readyToDisplay || tile.loadError) return;
    _loaded++;
    if (_state.value != TileState.ready) {
      // Not during the tile's own build.
      scheduleMicrotask(() {
        if (!mounted) return;
        _failures = 0;
        _retryTimer?.cancel();
        _loadingTimer?.cancel();
        _state.value = TileState.ready;
        if (_loadingVisible) setState(() => _loadingVisible = false);
      });
    }
  }

  void _onError(TileImage tile, Object error, StackTrace? stack) {
    _failures++;
    if (kDebugMode && _failures <= 3) {
      debugPrint('GUDBI map tile ${tile.coordinates} failed: $error');
    }
    if (_failures < _failuresBeforeError) return;
    final next = _loaded == 0 ? TileState.offline : TileState.failing;
    if (_state.value == next) return;
    scheduleMicrotask(() {
      if (!mounted) return;
      _state.value = next;
      _retryTimer?.cancel();
      _retryTimer = Timer(_autoRetry, _retry);
    });
  }

  @override
  void dispose() {
    _loadingTimer?.cancel();
    _retryTimer?.cancel();
    _state.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Stack(
      children: [
        TileLayer(
          key: ValueKey(_generation),
          urlTemplate: Env.tileUrl,
          userAgentPackageName: Env.tileUserAgentPackage,
          tileProvider: _provider,
          maxNativeZoom: tileMaxNativeZoom,
          maxZoom: mapMaxZoom,
          keepBuffer: 3,
          evictErrorTileStrategy:
              EvictErrorTileStrategy.notVisibleRespectMargin,
          errorTileCallback: _onError,
          tileBuilder: (context, child, tile) {
            _onTile(tile);
            return child;
          },
        ),
        ValueListenableBuilder(
          valueListenable: _state,
          builder: (context, state, _) => switch (state) {
            TileState.offline => Positioned.fill(
              child: ColoredBox(
                color: GudbiColors.mapLand,
                child: Center(
                  child: Padding(
                    padding: const EdgeInsets.all(GudbiSpacing.lg),
                    child: Column(
                      key: const Key('map-tiles-error'),
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(
                          LucideIcons.mapPinOff,
                          color: GudbiColors.slate600,
                          size: GudbiSizes.iconLarge,
                        ),
                        const SizedBox(height: GudbiSpacing.sm),
                        Text(
                          l10n.mapTilesFailed,
                          textAlign: TextAlign.center,
                          style: GudbiTypography.bodyMedium.copyWith(
                            color: GudbiColors.slate900,
                          ),
                        ),
                        const SizedBox(height: GudbiSpacing.sm),
                        _RetryButton(onPressed: _retry),
                      ],
                    ),
                  ),
                ),
              ),
            ),
            TileState.failing => Positioned(
              top: GudbiSpacing.sm,
              left: 0,
              right: 0,
              child: Center(
                child: _MapNote(
                  key: const Key('map-tiles-partial'),
                  text: l10n.mapTilesPartial,
                  trailing: _RetryButton(onPressed: _retry),
                ),
              ),
            ),
            TileState.loading when _loadingVisible => Positioned(
              top: GudbiSpacing.sm,
              left: 0,
              right: 0,
              child: Center(
                child: _MapNote(
                  key: const Key('map-tiles-loading'),
                  text: l10n.mapLoading,
                  leading: const SizedBox.square(
                    dimension: GudbiSizes.iconSmall,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  ),
                ),
              ),
            ),
            _ => const SizedBox.shrink(),
          },
        ),
      ],
    );
  }
}

class _MapNote extends StatelessWidget {
  const _MapNote({super.key, required this.text, this.leading, this.trailing});

  final String text;
  final Widget? leading;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) => Material(
    color: GudbiColors.white,
    elevation: 2,
    borderRadius: BorderRadius.circular(GudbiRadius.full),
    child: Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: GudbiSpacing.md,
        vertical: GudbiSpacing.xs,
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (leading != null) ...[
            leading!,
            const SizedBox(width: GudbiSpacing.sm),
          ],
          Text(
            text,
            style: GudbiTypography.bodySmall.copyWith(
              color: GudbiColors.slate900,
            ),
          ),
          if (trailing != null) ...[
            const SizedBox(width: GudbiSpacing.xs),
            trailing!,
          ],
        ],
      ),
    ),
  );
}

class _RetryButton extends StatelessWidget {
  const _RetryButton({required this.onPressed});

  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) => TextButton.icon(
    key: const Key('map-tiles-retry'),
    onPressed: onPressed,
    style: TextButton.styleFrom(
      foregroundColor: GudbiColors.navy,
      minimumSize: const Size(0, GudbiSizes.minTouchTarget),
    ),
    icon: const Icon(LucideIcons.refreshCw, size: GudbiSizes.iconSmall),
    label: Text(context.l10n.tryAgain),
  );
}
