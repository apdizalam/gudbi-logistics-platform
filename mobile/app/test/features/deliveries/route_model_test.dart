import 'dart:math' as math;

import 'package:flutter_test/flutter_test.dart';
import 'package:gudbi/core/realtime/driver_position.dart';
import 'package:gudbi/features/deliveries/domain/delivery_route.dart';
import 'package:gudbi/features/deliveries/presentation/live_tracking_map.dart';
import 'package:gudbi/l10n/app_localizations_en.dart';
import 'package:gudbi/l10n/app_localizations_so.dart';
import 'package:latlong2/latlong.dart';

final en = AppLocalizationsEn();
final so = AppLocalizationsSo();

Map<String, Object?> position([String at = '2026-12-19T10:00:00.000Z']) => {
  'lat': 9.94,
  'lng': 43.186,
  'heading': 45,
  'recordedAt': at,
};

void main() {
  group('the route answer (GET /deliveries/:id/route)', () {
    test('an estimate is read with its leg, road path and progress', () {
      final r = DeliveryRoute.fromJson({
        'available': true,
        'leg': 'DROPOFF',
        'distanceM': 2450,
        'durationS': 430,
        'etaAt': '2026-12-19T10:07:10.000Z',
        'progress': 0.42,
        'path': [
          {'lat': 9.94, 'lng': 43.186},
          {'lat': 9.95, 'lng': 43.19},
        ],
        'position': position(),
        'routedAt': '2026-12-19T10:00:01.000Z',
        'rerouted': true,
      });
      expect(r, isA<RouteEstimate>());
      final e = r! as RouteEstimate;
      expect(e.leg, RouteLeg.dropoff);
      expect(e.duration, const Duration(seconds: 430));
      expect(e.path.last, const LatLng(9.95, 43.19));
      expect(e.progress, 0.42);
      expect(e.rerouted, isTrue);
    });

    test(
      'every reason for no estimate is kept, with the last known position',
      () {
        for (final (json, reason) in [
          ('NOT_ACTIVE', RouteUnavailable.notActive),
          ('NO_POSITION', RouteUnavailable.noPosition),
          ('STALE_POSITION', RouteUnavailable.stalePosition),
          ('ROUTING_UNAVAILABLE', RouteUnavailable.routingUnavailable),
          ('NO_ROUTE', RouteUnavailable.noRoute),
        ]) {
          final r = DeliveryRoute.fromJson({
            'available': false,
            'reason': json,
            'leg': 'PICKUP',
            'position': position(),
          });
          expect((r! as NoEstimate).reason, reason);
          expect(r.leg, RouteLeg.pickup);
          expect(r.position, isNotNull);
        }
      },
    );

    test('a broken answer is not turned into an estimate', () {
      expect(DeliveryRoute.fromJson(null), isNull);
      expect(
        DeliveryRoute.fromJson({'available': false, 'reason': 'NEW'}),
        isNull,
      );
      // A one-point "route" or a missing duration is not a route.
      expect(
        DeliveryRoute.fromJson({
          'available': true,
          'leg': 'DROPOFF',
          'distanceM': 10,
          'durationS': 5,
          'etaAt': '2026-12-19T10:00:05.000Z',
          'path': [
            {'lat': 9.94, 'lng': 43.186},
          ],
          'position': position(),
          'routedAt': '2026-12-19T10:00:00.000Z',
        }),
        isNull,
      );
    });
  });

  group('driver positions', () {
    test('a fix outside the globe or with a broken heading is rejected', () {
      expect(
        DriverPosition.fromJson({
          'lat': 91,
          'lng': 43,
          'recordedAt': '2026-12-19T10:00:00Z',
        }),
        isNull,
      );
      expect(
        DriverPosition.fromJson({
          'lat': 9,
          'lng': 181,
          'recordedAt': '2026-12-19T10:00:00Z',
        }),
        isNull,
      );
      final odd = DriverPosition.fromJson({
        'lat': 9.9,
        'lng': 43.1,
        'heading': 720,
        'recordedAt': '2026-12-19T10:00:00Z',
      });
      expect(odd!.heading, isNull);
    });

    test('only a newer fix replaces the current one', () {
      final a = DriverPosition.fromJson(position('2026-12-19T10:00:00Z'))!;
      final b = DriverPosition.fromJson(position('2026-12-19T10:00:05Z'))!;
      expect(b.isNewerThan(a), isTrue);
      expect(a.isNewerThan(b), isFalse);
      expect(a.isNewerThan(a), isFalse);
      expect(a.isNewerThan(null), isTrue);
    });
  });

  group('the van turns to the heading the phone reported', () {
    test('north is up, east is right', () {
      expect(headingToAngle(90), closeTo(0, 1e-9));
      expect(headingToAngle(0), closeTo(-math.pi / 2, 1e-9));
      expect(headingToAngle(180), closeTo(math.pi / 2, 1e-9));
    });

    test('distances between fixes decide glide or snap', () {
      final m = metresBetween(
        const LatLng(9.94, 43.18),
        const LatLng(9.94, 43.182),
      );
      expect(m, closeTo(219, 2));
      expect(m > snapBeyondMetres, isTrue);
    });
  });

  group('estimates read naturally in both languages', () {
    test('time left', () {
      expect(formatDuration(en, const Duration(seconds: 20)), 'Under a minute');
      expect(
        formatDuration(en, const Duration(minutes: 7, seconds: 10)),
        '7 min',
      );
      expect(formatDuration(en, const Duration(minutes: 75)), '1 h 15 min');
      expect(formatDuration(so, const Duration(minutes: 7)), '7 daqiiqo');
      expect(
        formatDuration(so, const Duration(minutes: 75)),
        '1 saac iyo 15 daqiiqo',
      );
    });

    test('road distance left', () {
      expect(formatRemaining(en, 2450), '2.5 km left by road');
      expect(formatRemaining(en, 347), '350 m left by road');
      expect(formatRemaining(so, 2450), '2.5 km oo waddo ah ayaa ka hadhay');
    });

    test('freshness of the position', () {
      expect(
        formatFreshness(en, const Duration(seconds: 4)),
        en.updatedJustNow,
      );
      expect(
        formatFreshness(en, const Duration(seconds: 35)),
        en.updatedSecondsAgo(35),
      );
      expect(
        formatFreshness(so, const Duration(minutes: 3)),
        so.updatedMinutesAgo(3),
      );
    });
  });
}
