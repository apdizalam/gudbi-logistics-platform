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
    final heading = json['heading'];
    return DriverPosition(
      point: LatLng(lat.toDouble(), lng.toDouble()),
      recordedAt: at,
      heading: heading is num ? heading.toDouble() : null,
    );
  }
}
