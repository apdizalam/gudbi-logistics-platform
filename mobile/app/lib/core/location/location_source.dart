import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';

/// Slowest speed (m/s, about 2 km/h) at which the phone's heading is trusted.
const movingSpeed = 0.5;

/// Whether the app may read the phone's position.
enum LocationAccess { granted, denied, blocked, serviceOff }

/// One reading from the phone's GPS.
class LocationFix {
  const LocationFix({
    required this.point,
    required this.at,
    this.accuracy,
    this.speed,
    this.heading,
  });

  final LatLng point;
  final DateTime at;
  final double? accuracy;
  final double? speed;
  final double? heading;
}

/// The phone's GPS, behind an interface so tests can drive it.
abstract class LocationSource {
  Future<LocationAccess> access();

  /// Shows the system permission dialog (after the app has explained why, PRV-01).
  Future<LocationAccess> request();

  /// Positions while moving: about every 5 s, and only after 10 m of movement, so a
  /// stationary phone sends nothing (PERF-03).
  Stream<LocationFix> watch();

  Future<void> openAppSettings();
  Future<void> openLocationSettings();
}

class GeolocatorSource implements LocationSource {
  const GeolocatorSource();

  static LocationAccess _map(LocationPermission p) => switch (p) {
    LocationPermission.always ||
    LocationPermission.whileInUse => LocationAccess.granted,
    LocationPermission.deniedForever => LocationAccess.blocked,
    _ => LocationAccess.denied,
  };

  @override
  Future<LocationAccess> access() async {
    if (!await Geolocator.isLocationServiceEnabled()) {
      return LocationAccess.serviceOff;
    }
    return _map(await Geolocator.checkPermission());
  }

  @override
  Future<LocationAccess> request() async {
    if (!await Geolocator.isLocationServiceEnabled()) {
      return LocationAccess.serviceOff;
    }
    return _map(await Geolocator.requestPermission());
  }

  @override
  Stream<LocationFix> watch() {
    final settings = defaultTargetPlatform == TargetPlatform.android
        // No distance filter on Android: a driver waiting at a stop keeps reporting real
        // fixes, so the customer sees a fresh position rather than "no recent update".
        ? AndroidSettings(
            accuracy: LocationAccuracy.high,
            distanceFilter: 0,
            intervalDuration: const Duration(seconds: 10),
          )
        : const LocationSettings(
            accuracy: LocationAccuracy.high,
            distanceFilter: 10,
          );
    return Geolocator.getPositionStream(locationSettings: settings)
        .map(fixFromPosition);
  }

  @override
  Future<void> openAppSettings() => Geolocator.openAppSettings();

  @override
  Future<void> openLocationSettings() => Geolocator.openLocationSettings();
}

final locationSourceProvider = Provider<LocationSource>(
  (ref) => const GeolocatorSource(),
);

/// One phone position as GUDBI shares it. Android reports a heading of 0 when it has no
/// bearing (standing still), so a heading counts only while moving: otherwise the map
/// turns the vehicle by its track instead of pointing it north.
LocationFix fixFromPosition(Position p) => LocationFix(
  point: LatLng(p.latitude, p.longitude),
  at: p.timestamp,
  accuracy: p.accuracy >= 0 ? p.accuracy : null,
  speed: p.speed >= 0 ? p.speed : null,
  heading: p.speed >= movingSpeed && p.heading >= 0 && p.heading < 360
      ? p.heading
      : null,
);
