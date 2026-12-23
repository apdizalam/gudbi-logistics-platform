import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/design/design_system.dart';
import '../../../core/l10n/l10n.dart';
import '../../../core/map/gaarsi_map.dart';

/// Full-screen map with a pin fixed in the middle: the customer moves the map (or taps a
/// spot) and confirms. Pops with the chosen [LatLng], or null when they go back.
class MapPickerScreen extends StatefulWidget {
  const MapPickerScreen({super.key, required this.title, this.initial});

  final String title;
  final LatLng? initial;

  @override
  State<MapPickerScreen> createState() => _MapPickerScreenState();
}

class _MapPickerScreenState extends State<MapPickerScreen> {
  final _map = MapController();

  @override
  void dispose() {
    _map.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Scaffold(
      key: const Key('map-picker'),
      appBar: AppBar(title: Text(widget.title)),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(GaarsiSpacing.md),
            child: Text(
              l10n.mapPickerHint,
              style: GaarsiTypography.bodySmall.copyWith(
                color: GaarsiColors.slate600,
              ),
            ),
          ),
          Expanded(
            child: Stack(
              alignment: Alignment.center,
              children: [
                GaarsiMap(
                  options: MapOptions(
                    initialCenter: widget.initial ?? defaultMapCenter,
                    initialZoom: widget.initial == null ? 13 : 16,
                    minZoom: 3,
                    maxZoom: 19,
                    onTap: (_, point) => _map.move(point, _map.camera.zoom),
                  ),
                  mapController: _map,
                ),
                // The tip of the pin marks the centre of the map.
                const IgnorePointer(
                  child: Padding(
                    padding: EdgeInsets.only(bottom: GaarsiSpacing.xxxl),
                    child: Icon(
                      LucideIcons.mapPin,
                      size: GaarsiSpacing.xxxl,
                      color: GaarsiColors.navy,
                    ),
                  ),
                ),
              ],
            ),
          ),
          SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.all(GaarsiSpacing.lg),
              child: GaarsiButton(
                key: const Key('map-confirm'),
                label: l10n.useThisSpot,
                icon: LucideIcons.check,
                onPressed: () => Navigator.of(context).pop(_map.camera.center),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
