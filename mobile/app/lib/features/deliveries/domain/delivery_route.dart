import 'package:latlong2/latlong.dart';

import '../../../core/realtime/driver_position.dart';

/// Which stop the driver is heading for: the pickup until the parcel is collected, then the
/// recipient.
enum RouteLeg { pickup, dropoff }

/// Why there is no arrival estimate right now. Each is shown as it is: GUDBI never estimates
/// from a straight line, a fixed speed or an old position.
enum RouteUnavailable {
  /// The delivery is not accepted yet, or has ended.
  notActive,

  /// The driver has not sent a position for this delivery yet.
  noPosition,

  /// The last position is too old to estimate from.
  stalePosition,

  /// Road routing is not available on the server.
  routingUnavailable,

  /// The driver or the stop is off the mapped roads.
  noRoute,
}

/// The road route and arrival estimate for an active delivery (GET /deliveries/:id/route).
sealed class DeliveryRoute {
  const DeliveryRoute({required this.leg, required this.position});

  final RouteLeg? leg;

  /// The driver position the answer is based on.
  final DriverPosition? position;

  static DeliveryRoute? fromJson(Object? json) {
    if (json is! Map) return null;
    final leg = switch (json['leg']) {
      'PICKUP' => RouteLeg.pickup,
      'DROPOFF' => RouteLeg.dropoff,
      _ => null,
    };
    final position = DriverPosition.fromJson(json['position']);
    if (json['available'] == true) {
      final distance = json['distanceM'], duration = json['durationS'];
      final eta = DateTime.tryParse('${json['etaAt']}');
      final routedAt = DateTime.tryParse('${json['routedAt']}');
      final path = <LatLng>[
        for (final p in (json['path'] as List?) ?? const [])
          if (p is Map && p['lat'] is num && p['lng'] is num)
            LatLng((p['lat'] as num).toDouble(), (p['lng'] as num).toDouble()),
      ];
      if (leg == null ||
          position == null ||
          distance is! num ||
          duration is! num ||
          eta == null ||
          routedAt == null ||
          path.length < 2) {
        return null;
      }
      final progress = json['progress'];
      return RouteEstimate(
        leg: leg,
        position: position,
        distanceM: distance.toDouble(),
        duration: Duration(seconds: duration.round()),
        etaAt: eta,
        progress: progress is num ? progress.toDouble().clamp(0, 1) : null,
        path: path,
        routedAt: routedAt,
        rerouted: json['rerouted'] == true,
      );
    }
    final reason = switch (json['reason']) {
      'NOT_ACTIVE' => RouteUnavailable.notActive,
      'NO_POSITION' => RouteUnavailable.noPosition,
      'STALE_POSITION' => RouteUnavailable.stalePosition,
      'ROUTING_UNAVAILABLE' => RouteUnavailable.routingUnavailable,
      'NO_ROUTE' => RouteUnavailable.noRoute,
      _ => null,
    };
    if (reason == null) return null;
    return NoEstimate(leg: leg, position: position, reason: reason);
  }
}

/// A road route from the driver's latest position to the next stop.
final class RouteEstimate extends DeliveryRoute {
  const RouteEstimate({
    required RouteLeg super.leg,
    required DriverPosition super.position,
    required this.distanceM,
    required this.duration,
    required this.etaAt,
    required this.progress,
    required this.path,
    required this.routedAt,
    required this.rerouted,
  });

  /// Road distance left on this leg.
  final double distanceM;

  /// Driving time left at typical road speeds.
  final Duration duration;
  final DateTime etaAt;

  /// Share of this leg already driven, when known.
  final double? progress;

  /// The road ahead, from the driver to the stop.
  final List<LatLng> path;
  final DateTime routedAt;

  /// The server worked out a new route because the driver left the previous one.
  final bool rerouted;

  @override
  RouteLeg get leg => super.leg!;
}

/// No estimate, and why.
final class NoEstimate extends DeliveryRoute {
  const NoEstimate({
    required super.leg,
    required super.position,
    required this.reason,
  });

  final RouteUnavailable reason;
}
