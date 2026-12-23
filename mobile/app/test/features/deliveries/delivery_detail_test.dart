import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gaarsi/app.dart';
import 'package:flutter_map/flutter_map.dart' show MarkerLayer;
import 'package:gaarsi/core/design/widgets/status_pill.dart';
import 'package:gaarsi/core/realtime/realtime.dart';
import 'package:latlong2/latlong.dart';
import 'package:gaarsi/features/auth/domain/auth_models.dart';
import 'package:gaarsi/features/deliveries/domain/delivery.dart';
import 'package:gaarsi/l10n/app_localizations_en.dart';
import 'package:gaarsi/l10n/app_localizations_so.dart';

import '../../support/fakes.dart';

final en = AppLocalizationsEn();
final so = AppLocalizationsSo();

Finder key(String k) => find.byKey(Key(k));

/// A full delivery as GET /deliveries/{id} returns it.
Delivery full(String status, {bool demo = false, bool withDriver = true}) =>
    Delivery.fromJson({
      'id': 'd-1',
      'trackingCode': 'GK7M2P9QX4TB',
      'status': status,
      'company': {'id': 'c-1', 'name': 'Borama Express'},
      'pickupText': 'Borama, Sheikh Ali Jowhar road',
      'dropoffText': 'Borama, Amoud University gate',
      'pickup': {'lat': 9.9361, 'lng': 43.1828},
      'dropoff': {'lat': 9.9530, 'lng': 43.2020},
      'pickupLandmark': 'Opposite the central market',
      'dropoffLandmark': null,
      'recipientName': 'Ayaan Warsame',
      'recipientPhone': '+252634111222',
      'customer': {'fullName': 'Amina Customer', 'phone': '+252634000001'},
      'driver': withDriver
          ? {
              'id': 'dr-1',
              'fullName': 'Omar Driver',
              'phone': '+252634000002',
              'vehicleType': 'Motorbike',
              'plateNumber': 'SL-12345',
            }
          : null,
      'parcelDescription': 'Textbooks',
      'sizeCategory': 'MEDIUM',
      'notes': 'Call on arrival',
      'distanceM': 2830,
      'feeAmount': '3.92',
      'currency': 'USD',
      'paymentMethod': 'CASH',
      'failureReason': null,
      'cancelledBy': null,
      'createdAt': '2026-12-17T07:00:00.000Z',
      'updatedAt': '2026-12-17T07:05:00.000Z',
      'isDemo': demo,
    });

/// Opens the app signed in as [user], with the delivery list showing [d]; taps it.
Future<void> openDetail(
  WidgetTester tester,
  AppUser user,
  Delivery d, {
  FakeDeliveriesRepository? deliveries,
  FakeDriverRepository? driverRepo,
  String? language,
  FakeRealtime? realtime,
}) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.5;
  addTearDown(tester.view.reset);
  // A fresh app (and provider container) for every launch.
  await tester.pumpWidget(const SizedBox());
  final store = (deliveries ?? FakeDeliveriesRepository())..next = [d];
  store.byId[d.id] = d;
  store.eventsById[d.id] = [
    DeliveryEvent(
      id: 'e-1',
      toStatus: DeliveryStatus.pending,
      createdAt: DateTime.utc(2026, 12, 17, 7),
      actorName: 'Amina Customer',
    ),
    if (d.status != DeliveryStatus.pending)
      DeliveryEvent(
        id: 'e-2',
        fromStatus: DeliveryStatus.pending,
        toStatus: DeliveryStatus.assigned,
        createdAt: DateTime.utc(2026, 12, 17, 7, 5),
        actorName: 'Hodan Admin',
      ),
  ];
  final isDriver = user.role == AppRole.driver;
  final drivers = driverRepo ?? FakeDriverRepository([d]);
  await tester.pumpWidget(
    ProviderScope(
      overrides: appOverrides(
        FakeAuthRepository({
          isDriver ? '+252634000002' : '+252634000001': ('passphrase 1', user),
        }),
        MemoryTokenStore(isDriver ? 'refresh:u-driver' : 'refresh:u-customer'),
        deliveries: store,
        driver: drivers,
        language: MemoryLocaleStore(language),
        realtime: realtime,
      ),
      child: const GaarsiApp(),
    ),
  );
  await tester.pumpAndSettle();
  await tester.tap(key('delivery-${d.id}'));
  await tester.pumpAndSettle();
}

Future<void> tapKey(WidgetTester tester, String k) async {
  await tester.ensureVisible(key(k));
  await tester.pumpAndSettle();
  await tester.tap(key(k));
  await tester.pumpAndSettle();
}

void main() {
  group('live tracking (FR-CUS-04)', () {
    final seen = DateTime.utc(2026, 12, 17, 7, 10);
    DriverPosition at(double lat, double lng) =>
        DriverPosition(point: LatLng(lat, lng), recordedAt: seen, heading: 90);
    LatLng? driverPoint(WidgetTester tester) {
      for (final layer in tester.widgetList<MarkerLayer>(
        find.byType(MarkerLayer),
      )) {
        for (final m in layer.markers) {
          if (m.key == const Key('driver-marker')) return m.point;
        }
      }
      return null;
    }

    testWidgets('shows the driver on the map and follows each push', (
      tester,
    ) async {
      final store = FakeDeliveriesRepository()
        ..positions['d-1'] = at(9.940, 43.186);
      final realtime = FakeRealtime();
      await openDetail(
        tester,
        customer(),
        full('IN_TRANSIT'),
        deliveries: store,
        realtime: realtime,
      );
      expect(realtime.joined, contains('d-1'));
      expect(driverPoint(tester), const LatLng(9.940, 43.186));
      expect(key('live-badge'), findsOneWidget);
      expect(find.textContaining('Driver position at'), findsOneWidget);

      realtime.push(DeliveryLocationChanged('d-1', at(9.945, 43.190)));
      await tester.pumpAndSettle();
      expect(driverPoint(tester), const LatLng(9.945, 43.190));
      // Another delivery's position is ignored.
      realtime.push(DeliveryLocationChanged('d-9', at(1, 1)));
      await tester.pumpAndSettle();
      expect(driverPoint(tester), const LatLng(9.945, 43.190));
    });

    testWidgets('a pushed status change reloads the delivery', (tester) async {
      final store = FakeDeliveriesRepository();
      final realtime = FakeRealtime();
      await openDetail(
        tester,
        customer(),
        full('ACCEPTED'),
        deliveries: store,
        realtime: realtime,
      );
      expect(key('action-cancel'), findsOneWidget);
      store.byId['d-1'] = full('PICKED_UP');
      realtime.push(const DeliveryStatusChanged('d-1', 'PICKED_UP'));
      await tester.pumpAndSettle();
      expect(key('action-cancel'), findsNothing);
    });

    testWidgets('waits for the first position, and polls while disconnected', (
      tester,
    ) async {
      final store = FakeDeliveriesRepository();
      final realtime = FakeRealtime(connected: false);
      await openDetail(
        tester,
        customer(),
        full('ACCEPTED'),
        deliveries: store,
        realtime: realtime,
      );
      expect(driverPoint(tester), isNull);
      expect(find.text(en.liveConnectionLost), findsOneWidget);
      expect(key('live-badge'), findsNothing);
      final calls = store.locationCalls;
      store.positions['d-1'] = at(9.941, 43.187);
      await tester.pump(const Duration(seconds: 11));
      await tester.pumpAndSettle();
      expect(store.locationCalls, greaterThan(calls));
      expect(driverPoint(tester), const LatLng(9.941, 43.187));

      // Back online: the badge returns and the position is reloaded.
      realtime.connected = true;
      realtime.push(const RealtimeReconnected());
      await tester.pumpAndSettle();
      expect(key('live-badge'), findsOneWidget);
    });

    testWidgets('no live map before acceptance or after the end (PRV-02)', (
      tester,
    ) async {
      final store = FakeDeliveriesRepository()
        ..positions['d-1'] = at(9.940, 43.186);
      for (final status in ['PENDING', 'ASSIGNED']) {
        await openDetail(
          tester,
          customer(),
          full(status, withDriver: status != 'PENDING'),
          deliveries: store,
          realtime: FakeRealtime(),
        );
        expect(key('route-map'), findsOneWidget);
        expect(driverPoint(tester), isNull, reason: status);
        expect(key('live-caption'), findsNothing);
      }
      expect(store.locationCalls, 0);

      // Delivered while watching: the driver leaves the map and the room.
      final realtime = FakeRealtime();
      await openDetail(
        tester,
        customer(),
        full('IN_TRANSIT'),
        deliveries: store,
        realtime: realtime,
      );
      expect(driverPoint(tester), isNotNull);
      store.byId['d-1'] = full('DELIVERED');
      realtime.push(const DeliveryStatusChanged('d-1', 'DELIVERED'));
      await tester.pumpAndSettle();
      expect(driverPoint(tester), isNull);
      expect(key('live-caption'), findsNothing);
      expect(realtime.joined, isEmpty);
    });
  });

  group('customer', () {
    testWidgets('shows the map, progress, driver, route, parcel and timeline', (
      tester,
    ) async {
      await openDetail(tester, customer(), full('ACCEPTED'));
      expect(key('delivery-detail'), findsOneWidget);
      expect(find.text('GK7M2P9QX4TB'), findsWidgets);
      expect(key('route-map'), findsOneWidget);
      expect(key('progress-card'), findsOneWidget);
      expect(find.text('Omar Driver'), findsOneWidget);
      expect(find.text('Motorbike · SL-12345'), findsOneWidget);
      expect(find.text('Opposite the central market'), findsOneWidget);
      expect(find.text(en.distanceKm('2.8')), findsOneWidget);
      await tester.scrollUntilVisible(
        find.text('3.92 USD'),
        200,
        scrollable: find
            .descendant(
              of: key('delivery-detail'),
              matching: find.byType(Scrollable),
            )
            .first,
      );
      expect(find.text('3.92 USD'), findsOneWidget);
      expect(find.text(en.cashOnDelivery), findsOneWidget);
      await tester.scrollUntilVisible(
        key('timeline'),
        300,
        scrollable: find
            .descendant(
              of: key('delivery-detail'),
              matching: find.byType(Scrollable),
            )
            .first,
      );
      expect(find.text(en.timelineBy('Hodan Admin')), findsNothing);
      expect(find.textContaining(en.timelineBy('Hodan Admin')), findsOneWidget);
      expect(key('demo-banner'), findsNothing);
    });

    testWidgets('a pending delivery says a driver is coming', (tester) async {
      await openDetail(tester, customer(), full('PENDING', withDriver: false));
      expect(find.text(en.noDriverYet), findsOneWidget);
      expect(key('action-cancel'), findsOneWidget);
    });

    testWidgets('cancels before pickup after confirming (BR-06)', (
      tester,
    ) async {
      final store = FakeDeliveriesRepository();
      await openDetail(tester, customer(), full('ASSIGNED'), deliveries: store);
      await tapKey(tester, 'action-cancel');
      expect(find.text(en.cancelConfirmTitle), findsOneWidget);
      await tester.tap(key('dialog-no'));
      await tester.pumpAndSettle();
      expect(store.cancelled, isEmpty);

      await tapKey(tester, 'action-cancel');
      await tester.tap(key('dialog-yes'));
      await tester.pumpAndSettle();
      expect(store.cancelled, ['d-1']);
      expect(find.text(en.deliveryCancelledToast), findsOneWidget);
      expect(key('progress-ended'), findsOneWidget);
      expect(find.text(en.deliveryCancelledBody), findsOneWidget);
      expect(key('action-cancel'), findsNothing);
    });

    testWidgets('no cancel once the parcel is picked up', (tester) async {
      await openDetail(tester, customer(), full('IN_TRANSIT'));
      expect(key('action-cancel'), findsNothing);
    });

    testWidgets('demo records are marked as demo', (tester) async {
      await openDetail(tester, customer(), full('IN_TRANSIT', demo: true));
      expect(find.text(en.demoBadge), findsNothing, reason: 'list is gone');
      expect(key('demo-banner'), findsOneWidget);
      expect(find.text(en.demoRecordBanner), findsOneWidget);
    });

    testWidgets('speaks Somali', (tester) async {
      await openDetail(tester, customer(), full('ACCEPTED'), language: 'so');
      expect(find.text(so.progressTitle), findsOneWidget);
      expect(find.text(so.cancelDelivery), findsOneWidget);
    });
  });

  group('driver', () {
    testWidgets('accepts, picks up, starts the trip and delivers', (
      tester,
    ) async {
      final store = FakeDeliveriesRepository();
      final drivers = FakeDriverRepository([full('ASSIGNED')])..store = store;
      await openDetail(
        tester,
        driver(),
        full('ASSIGNED'),
        deliveries: store,
        driverRepo: drivers,
      );
      expect(find.text('Amina Customer'), findsOneWidget);
      expect(key('action-decline'), findsOneWidget);

      await tapKey(tester, 'action-accept');
      expect(drivers.accepted, ['d-1']);
      expect(find.text(en.jobAccepted), findsOneWidget);

      await tapKey(tester, 'action-picked-up');
      await tapKey(tester, 'action-in-transit');
      expect(key('action-failed'), findsOneWidget);

      await tapKey(tester, 'action-delivered');
      expect(find.text(en.receivedByTitle), findsOneWidget);
      await tester.enterText(key('dialog-field'), 'Ayaan');
      await tester.tap(key('dialog-yes'));
      await tester.pumpAndSettle();

      expect(drivers.statusUpdates.map((u) => u.$2), [
        DeliveryStatus.pickedUp,
        DeliveryStatus.inTransit,
        DeliveryStatus.delivered,
      ]);
      expect(drivers.statusUpdates.last.$4, 'Ayaan');
      expect(find.text(en.deliveredBody), findsOneWidget);
      expect(key('action-delivered'), findsNothing);
    });

    testWidgets('a failure needs a reason of 3 or more characters', (
      tester,
    ) async {
      final store = FakeDeliveriesRepository();
      final drivers = FakeDriverRepository([full('PICKED_UP')])..store = store;
      await openDetail(
        tester,
        driver(),
        full('PICKED_UP'),
        deliveries: store,
        driverRepo: drivers,
      );
      await tapKey(tester, 'action-failed');
      await tester.enterText(key('dialog-field'), 'no');
      await tester.tap(key('dialog-yes'));
      await tester.pumpAndSettle();
      expect(find.text(en.failReasonTooShort), findsOneWidget);
      expect(drivers.statusUpdates, isEmpty);

      await tester.enterText(key('dialog-field'), 'Nobody at the gate');
      await tester.tap(key('dialog-yes'));
      await tester.pumpAndSettle();
      expect(drivers.statusUpdates.single.$2, DeliveryStatus.failed);
      expect(drivers.statusUpdates.single.$3, 'Nobody at the gate');
    });

    testWidgets('a stale action explains and refreshes', (tester) async {
      final store = FakeDeliveriesRepository();
      final drivers = FakeDriverRepository([full('ASSIGNED')])
        ..store = store
        ..nextActionError = const ApiException(
          statusCode: 409,
          code: 'INVALID_TRANSITION',
          message: 'Not allowed',
        );
      await openDetail(
        tester,
        driver(),
        full('ASSIGNED'),
        deliveries: store,
        driverRepo: drivers,
      );
      await tapKey(tester, 'action-accept');
      expect(find.text(en.errorStatusChanged), findsOneWidget);
    });

    testWidgets('declines after confirming and returns to the list', (
      tester,
    ) async {
      final store = FakeDeliveriesRepository();
      final drivers = FakeDriverRepository([full('ASSIGNED')])..store = store;
      await openDetail(
        tester,
        driver(),
        full('ASSIGNED'),
        deliveries: store,
        driverRepo: drivers,
      );
      await tapKey(tester, 'action-decline');
      await tester.tap(key('dialog-yes'));
      await tester.pumpAndSettle();
      expect(drivers.declined, ['d-1']);
      expect(key('delivery-detail'), findsNothing);
    });

    testWidgets('meets tap target and contrast guidelines', (tester) async {
      final handle = tester.ensureSemantics();
      await openDetail(tester, driver(), full('IN_TRANSIT'));
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(textContrastGuideline));
      handle.dispose();
    });
  });
}
