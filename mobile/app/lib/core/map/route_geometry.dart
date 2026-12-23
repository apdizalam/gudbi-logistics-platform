import 'dart:math' as math;

import 'package:latlong2/latlong.dart';

/// Metres per degree of latitude (and of longitude at the equator).
const _metresPerDegree = 111320.0;

/// Metres between two points (equirectangular; exact enough within a city).
double metresBetween(LatLng a, LatLng b) {
  final north = (b.latitude - a.latitude) * _metresPerDegree;
  final east =
      (b.longitude - a.longitude) *
      _metresPerDegree *
      math.cos(a.latitude * math.pi / 180);
  return math.sqrt(north * north + east * east);
}

/// Compass bearing from [a] to [b], in degrees clockwise from north.
double bearingDegrees(LatLng a, LatLng b) {
  final north = b.latitude - a.latitude;
  final east =
      (b.longitude - a.longitude) * math.cos(a.latitude * math.pi / 180);
  final degrees = math.atan2(east, north) * 180 / math.pi;
  return (degrees + 360) % 360;
}

LatLng lerpLatLng(LatLng a, LatLng b, double t) => LatLng(
  a.latitude + (b.latitude - a.latitude) * t,
  a.longitude + (b.longitude - a.longitude) * t,
);

/// Where a point falls on a polyline.
class PathFix {
  const PathFix({
    required this.along,
    required this.offset,
    required this.point,
  });

  /// Metres from the start of the polyline to the nearest point on it.
  final double along;

  /// Metres between the point and the polyline.
  final double offset;

  /// The nearest point on the polyline.
  final LatLng point;
}

/// A road polyline with its cumulative lengths, for placing a vehicle on the road.
class RoadPath {
  RoadPath(this.points)
    : assert(points.length >= 2),
      _cumulative = _cumulate(points);

  final List<LatLng> points;
  final List<double> _cumulative;

  double get length => _cumulative.last;

  static List<double> _cumulate(List<LatLng> points) {
    final out = <double>[0];
    for (var i = 1; i < points.length; i++) {
      out.add(out.last + metresBetween(points[i - 1], points[i]));
    }
    return out;
  }

  /// The nearest place on the road to [p].
  PathFix locate(LatLng p) {
    var best = PathFix(along: 0, offset: double.infinity, point: points.first);
    final cos = math.cos(p.latitude * math.pi / 180);
    for (var i = 1; i < points.length; i++) {
      final a = points[i - 1], b = points[i];
      // Local metres, with a at the origin.
      final bx = (b.longitude - a.longitude) * _metresPerDegree * cos;
      final by = (b.latitude - a.latitude) * _metresPerDegree;
      final px = (p.longitude - a.longitude) * _metresPerDegree * cos;
      final py = (p.latitude - a.latitude) * _metresPerDegree;
      final len2 = bx * bx + by * by;
      final t = len2 == 0 ? 0.0 : ((px * bx + py * by) / len2).clamp(0.0, 1.0);
      final dx = px - bx * t, dy = py - by * t;
      final offset = math.sqrt(dx * dx + dy * dy);
      if (offset < best.offset) {
        best = PathFix(
          along: _cumulative[i - 1] + (_cumulative[i] - _cumulative[i - 1]) * t,
          offset: offset,
          point: lerpLatLng(a, b, t),
        );
      }
    }
    return best;
  }

  int _segmentAt(double along) {
    var i = 1;
    while (i < _cumulative.length - 1 && _cumulative[i] < along) {
      i++;
    }
    return i;
  }

  /// The point [along] metres from the start (clamped to the road).
  LatLng pointAt(double along) {
    final d = along.clamp(0.0, length);
    final i = _segmentAt(d);
    final span = _cumulative[i] - _cumulative[i - 1];
    final t = span == 0 ? 0.0 : (d - _cumulative[i - 1]) / span;
    return lerpLatLng(points[i - 1], points[i], t);
  }

  /// Direction of travel at [along], degrees clockwise from north.
  double bearingAt(double along) {
    final i = _segmentAt(along.clamp(0.0, length));
    return bearingDegrees(points[i - 1], points[i]);
  }

  /// The road from [along] metres to the end: what is left to drive.
  List<LatLng> remainingFrom(double along) {
    final d = along.clamp(0.0, length);
    final i = _segmentAt(d);
    return [pointAt(d), ...points.sublist(i)];
  }
}
