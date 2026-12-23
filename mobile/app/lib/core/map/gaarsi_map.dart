import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';
import 'package:material_ui/material_ui.dart';

import '../config/env.dart';
import '../design/tokens.dart';

/// Where maps open when there is no better point: central Hargeisa.
const defaultMapCenter = LatLng(9.5624, 44.0770);

/// The attribution the OSM tile policy requires on every map. The same in every language.
const osmAttribution = '© OpenStreetMap contributors';

/// The tile layer. Tests replace it so they never call the tile server.
final tileLayerProvider = Provider<Widget>(
  (ref) => TileLayer(
    urlTemplate: Env.tileUrl,
    userAgentPackageName: Env.tileUserAgentPackage,
  ),
);

/// A map with GAARSI's tiles and the OSM attribution always visible.
class GaarsiMap extends ConsumerWidget {
  const GaarsiMap({
    super.key,
    required this.options,
    this.mapController,
    this.children = const [],
  });

  final MapOptions options;
  final MapController? mapController;

  /// Layers drawn above the tiles (markers and so on).
  final List<Widget> children;

  @override
  Widget build(BuildContext context, WidgetRef ref) => FlutterMap(
    options: options,
    mapController: mapController,
    children: [
      ref.watch(tileLayerProvider),
      ...children,
      SimpleAttributionLayer.singleLink(
        key: const Key('osm-attribution'),
        text: osmAttribution,
        backgroundColor: GaarsiColors.white,
        foregroundColor: GaarsiColors.slate900,
      ),
    ],
  );
}
