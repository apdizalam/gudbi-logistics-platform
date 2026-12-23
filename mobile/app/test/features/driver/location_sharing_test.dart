import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gudbi/app.dart';
import 'package:gudbi/core/location/location_source.dart';
import 'package:gudbi/features/auth/domain/auth_models.dart';
import 'package:gudbi/features/deliveries/domain/delivery.dart';
import 'package:gudbi/features/driver/application/driver_dashboard.dart';
import 'package:gudbi/features/driver/application/location_sharing.dart';
import 'package:gudbi/l10n/app_localizations_en.dart';
import 'package:latlong2/latlong.dart';

import '../../support/fakes.dart';

final en = AppLocalizationsEn();
final now = DateTime(2026, 12, 17, 10);
Finder key(String k) => find.byKey(Key(k));

const market = LatLng(9.9356, 43.1834);

/// Opens the driver app with [jobs], goes online when [online], and returns the fakes.
Future<
  ({FakeDriverRepository repo, FakeRealtime realtime, FakeLocationSource gps})
>
launch(
  WidgetTester tester,
  List<Delivery> jobs, {
  bool online = true,
  LocationAccess access = LocationAccess.granted,
  FakeRealtime? realtime,
}) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.5;
  addTearDown(tester.view.reset);
  // A fresh app (and provider container) for every launch.
  await tester.pumpWidget(const SizedBox());
  final repo = FakeDriverRepository(jobs);
  final rt = realtime ?? FakeRealtime();
  final gps = FakeLocationSource(current: access);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        ...appOverrides(
          FakeAuthRepository({'+252634000002': ('passphrase 1', driver())}),
          MemoryTokenStore('refresh:u-driver'),
          driver: repo,
          realtime: rt,
          location: gps,
        ),
        clockProvider.overrideWithValue(() => now),
      ],
      child: const GudbiApp(),
    ),
  );
  await tester.pumpAndSettle();
  if (online) {
    await tester.tap(key('availability-switch'));
    await tester.pumpAndSettle();
  }
  return (repo: repo, realtime: rt, gps: gps);
}

Delivery job(String id, String status) =>
    delivery(id, status, code: 'GA-$id', at: now);

void main() {
  testWidgets('shares the position of the accepted job over the socket', (
    tester,
  ) async {
    final f = await launch(tester, [job('1', 'ACCEPTED')]);
    expect(key('sharing-on'), findsOneWidget);
    expect(find.text(en.sharingOnBody('GA-1')), findsOneWidget);
    expect(f.gps.listeners, 1);

    f.gps.emit(market);
    await tester.pumpAndSettle();
    expect(f.realtime.sent, hasLength(1));
    expect(f.realtime.sent.single, containsPair('deliveryId', '1'));
    expect(f.realtime.sent.single, containsPair('lat', market.latitude));
    expect(f.repo.sentLocations, isEmpty);

    // PERF-03: a burst of fixes is not a burst of uploads.
    f.gps.emit(const LatLng(9.936, 43.184));
    await tester.pumpAndSettle();
    expect(f.realtime.sent, hasLength(1));
    expect(find.textContaining('Last sent at'), findsOneWidget);
  });

  testWidgets('shares the in-transit job before an accepted one', (
    tester,
  ) async {
    final f = await launch(tester, [
      job('1', 'ACCEPTED'),
      job('2', 'IN_TRANSIT'),
    ]);
    f.gps.emit(market);
    await tester.pumpAndSettle();
    expect(f.realtime.sent.single, containsPair('deliveryId', '2'));
  });

  testWidgets('falls back to REST when the socket is down (NFR-04)', (
    tester,
  ) async {
    final f = await launch(tester, [
      job('1', 'PICKED_UP'),
    ], realtime: FakeRealtime(connected: false));
    f.gps.emit(market);
    await tester.pumpAndSettle();
    expect(f.realtime.sent, isEmpty);
    expect(f.repo.sentLocations.single, containsPair('deliveryId', '1'));
  });

  testWidgets(
    'nothing is shared while offline or without an accepted job (BR-07)',
    (tester) async {
      var f = await launch(tester, [job('1', 'ACCEPTED')], online: false);
      expect(key('sharing-on'), findsNothing);
      expect(f.gps.listeners, 0);

      f = await launch(tester, [job('1', 'ASSIGNED'), job('2', 'DELIVERED')]);
      expect(key('sharing-on'), findsNothing);
      expect(f.gps.listeners, 0);
    },
  );

  testWidgets('going offline stops sharing at once', (tester) async {
    final f = await launch(tester, [job('1', 'IN_TRANSIT')]);
    expect(key('sharing-on'), findsOneWidget);
    await tester.tap(key('availability-switch'));
    await tester.pumpAndSettle();
    expect(key('sharing-on'), findsNothing);
    f.gps.emit(market);
    await tester.pumpAndSettle();
    expect(f.realtime.sent, isEmpty);
    expect(f.repo.sentLocations, isEmpty);
  });

  testWidgets('explains why before asking for permission (PRV-01)', (
    tester,
  ) async {
    final f = await launch(tester, [
      job('1', 'ACCEPTED'),
    ], access: LocationAccess.denied);
    expect(key('sharing-blocked'), findsOneWidget);
    expect(find.text(en.sharingPermissionBody), findsOneWidget);
    expect(
      f.gps.requests,
      0,
      reason: 'no system dialog before the explanation',
    );
    await tester.tap(key('sharing-allow'));
    await tester.pumpAndSettle();
    expect(f.gps.requests, 1);
    expect(key('sharing-on'), findsOneWidget);
  });

  testWidgets('sends the driver to Settings when location is blocked', (
    tester,
  ) async {
    final f = await launch(tester, [
      job('1', 'ACCEPTED'),
    ], access: LocationAccess.blocked);
    expect(find.text(en.sharingBlockedBody), findsOneWidget);
    expect(find.text(en.openSettings), findsOneWidget);
    await tester.tap(key('sharing-allow'));
    await tester.pumpAndSettle();
    expect(f.gps.settingsOpened, 1);
    expect(f.gps.requests, 0);
  });

  testWidgets('a delivery that ended reloads the jobs, which stops sharing', (
    tester,
  ) async {
    final f = await launch(tester, [
      job('1', 'IN_TRANSIT'),
    ], realtime: FakeRealtime(connected: false));
    final before = f.repo.jobTokens.length;
    f.repo
      ..nextLocationError = const ApiException(
        statusCode: 409,
        code: 'NO_ACTIVE_DELIVERY',
        message: 'ended',
      )
      ..nextJobs = [job('1', 'DELIVERED')];
    f.gps.emit(market);
    await tester.pumpAndSettle();
    expect(f.repo.jobTokens.length, greaterThan(before));
    expect(key('sharing-on'), findsNothing);
  });

  testWidgets(
    'status changes keep one GPS subscription running; the end of the delivery stops it',
    (tester) async {
      final f = await launch(tester, [job('1', 'ACCEPTED')]);
      final container = ProviderScope.containerOf(
        tester.element(find.byType(GudbiApp)),
      );
      expect(f.gps.listeners, 1);

      // Picked up, then in transit, in quick succession (two reloads of the jobs).
      f.repo.nextJobs = [job('1', 'PICKED_UP')];
      container.invalidate(driverJobsProvider);
      await tester.pump();
      f.repo.nextJobs = [job('1', 'IN_TRANSIT')];
      container.invalidate(driverJobsProvider);
      await tester.pumpAndSettle();
      expect(key('sharing-on'), findsOneWidget);
      expect(f.gps.listeners, 1, reason: 'the GPS was never restarted');
      expect(f.gps.listening, isTrue);

      f.gps.emit(market);
      await tester.pumpAndSettle();
      expect(f.realtime.sent.single, containsPair('deliveryId', '1'));

      f.repo.nextJobs = [job('1', 'DELIVERED')];
      container.invalidate(driverJobsProvider);
      await tester.pumpAndSettle();
      expect(key('sharing-on'), findsNothing);
      expect(f.gps.listening, isFalse);
    },
  );

  testWidgets(
    'sharing starts and keeps going while a job screen covers the home tab',
    (tester) async {
      final f = await launch(tester, [job('1', 'ASSIGNED')]);
      final container = ProviderScope.containerOf(
        tester.element(find.byType(GudbiApp)),
      );
      expect(f.gps.listening, isFalse);

      // The driver opens the job; the home tab (and its shell) are now hidden.
      await tester.tap(find.text('GA-1'));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('driver-shell')), findsNothing);

      // Accepted from the job screen: sharing starts there and then.
      f.repo.nextJobs = [job('1', 'ACCEPTED')];
      container.invalidate(driverJobsProvider);
      await tester.pumpAndSettle();
      expect(f.gps.listening, isTrue);
      f.gps.emit(market);
      await tester.pumpAndSettle();
      expect(f.realtime.sent.single, containsPair('deliveryId', '1'));

      // Status changes on the same screen keep the same GPS subscription running.
      f.repo.nextJobs = [job('1', 'IN_TRANSIT')];
      container.invalidate(driverJobsProvider);
      await tester.pumpAndSettle();
      expect(f.gps.listening, isTrue);
      expect(f.gps.listeners, 1);
    },
  );

  test('sharedDelivery picks the furthest-along job', () {
    expect(sharedDelivery([job('a', 'PENDING')]), isNull);
    expect(
      sharedDelivery([job('a', 'ACCEPTED'), job('b', 'PICKED_UP')])!.id,
      'b',
    );
  });
}
