import 'package:latlong2/latlong.dart';

/// A driver's position as the backend shares it (doc 12, `delivery:location`).
class DriverPosition {
  const DriverPosition({
    required this.point,
    required this.recordedAt,
    this.heading,
  });

  final LatLng point;
  final DateTime recordedAt;
  final double? heading;

  static DriverPosition? fromJson(Object? json) {
    if (json is! Map) return null;
    final lat = json['lat'], lng = json['lng'];
    final at = DateTime.tryParse('${json['recordedAt']}');
    if (lat is! num || lng is! num || at == null) return null;
    // A position outside the globe is a broken fix, not a place to show.
    if (lat.abs() > 90 || lng.abs() > 180 || !lat.isFinite || !lng.isFinite) {
      return null;
    }
    final heading = json['heading'];
    return DriverPosition(
      point: LatLng(lat.toDouble(), lng.toDouble()),
      recordedAt: at,
      heading: heading is num && heading >= 0 && heading <= 360
          ? heading.toDouble()
          : null,
    );
  }

  /// True when this fix was recorded after [other]: an older fix arriving late (for example
  /// a REST poll answered after a live push) must not move the driver backwards.
  bool isNewerThan(DriverPosition? other) =>
      other == null || recordedAt.isAfter(other.recordedAt);
}
