import 'package:flutter_test/flutter_test.dart';
import 'package:geolocator/geolocator.dart';
import 'package:gudbi/core/location/location_source.dart';

Position position({required double speed, required double heading}) => Position(
  latitude: 9.9356,
  longitude: 43.1834,
  timestamp: DateTime.utc(2026, 12, 19, 10),
  accuracy: 5,
  altitude: 0,
  altitudeAccuracy: 0,
  heading: heading,
  headingAccuracy: 0,
  speed: speed,
  speedAccuracy: 0,
);

void main() {
  test('a moving phone shares its heading', () {
    final fix = fixFromPosition(position(speed: 8, heading: 135));
    expect(fix.heading, 135);
    expect(fix.speed, 8);
  });

  test('a phone standing still shares no heading (Android reports 0)', () {
    expect(fixFromPosition(position(speed: 0, heading: 0)).heading, isNull);
    expect(fixFromPosition(position(speed: 0.2, heading: 90)).heading, isNull);
  });

  test('an unknown speed or out-of-range heading is dropped', () {
    final fix = fixFromPosition(position(speed: -1, heading: 400));
    expect(fix.speed, isNull);
    expect(fix.heading, isNull);
  });
}
