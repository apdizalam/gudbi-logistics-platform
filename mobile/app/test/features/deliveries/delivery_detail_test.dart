import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:material_ui/material_ui.dart' show IconButton;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gudbi/app.dart';
import 'package:flutter_map/flutter_map.dart' show MarkerLayer, PolylineLayer;
import 'package:gudbi/core/design/widgets/status_pill.dart';
import 'package:gudbi/core/realtime/realtime.dart';
import 'package:latlong2/latlong.dart';
import 'package:gudbi/features/auth/domain/auth_models.dart';
import 'package:gudbi/features/deliveries/application/live_route.dart';
import 'package:gudbi/features/deliveries/domain/delivery.dart';
import 'package:gudbi/features/deliveries/domain/delivery_route.dart';
import 'package:gudbi/features/deliveries/presentation/live_tracking_map.dart'
    show staleAfter;
import 'package:gudbi/l10n/app_localizations_en.dart';
import 'package:gudbi/l10n/app_localizations_so.dart';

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
      child: const GudbiApp(),
    ),
  );
  await tester.pumpAndSettle();
  await tester.tap(key('delivery-${d.id}'));
  await tester.pumpAndSettle();
}

/// Scrolls the delivery's list (or the tracking sheet, pulled up first) until [finder] is
/// built and shown.
Future<void> scrollTo(WidgetTester tester, Finder finder) async {
  final handle = find.byKey(const Key('progress-card')).hitTestable();
  if (find.byKey(const Key('tracking-sheet')).evaluate().isNotEmpty &&
      handle.evaluate().isNotEmpty) {
    await tester.drag(handle, const Offset(0, -700));
    await tester.pumpAndSettle();
  }
  await tester.scrollUntilVisible(
    finder,
    200,
    scrollable: find
        .descendant(
          of: key('delivery-detail'),
          matching: find.byType(Scrollable),
        )
        .first,
  );
}

Future<void> tapKey(WidgetTester tester, String k) async {
  await tester.ensureVisible(key(k));
  await tester.pumpAndSettle();
  await tester.tap(key(k));
  await tester.pumpAndSettle();
}

void main() {
  group('live tracking (FR-CUS-04)', () {
    // Each position is a second newer than the one before, ending a few seconds ago.
    var tick = 0;
    final base = DateTime.now().toUtc().subtract(const Duration(seconds: 30));
    DriverPosition at(double lat, double lng, {DateTime? recordedAt}) =>
        DriverPosition(
          point: LatLng(lat, lng),
          recordedAt: recordedAt ?? base.add(Duration(seconds: ++tick)),
          heading: 90,
        );
    RouteEstimate estimate(
      DriverPosition from, {
      RouteLeg leg = RouteLeg.dropoff,
      bool rerouted = false,
    }) => RouteEstimate(
      leg: leg,
      position: from,
      distanceM: 2450,
      duration: const Duration(minutes: 7, seconds: 10),
      etaAt: DateTime.now().add(const Duration(minutes: 7)),
      progress: 0.42,
      path: [
        from.point,
        const LatLng(9.948, 43.195),
        const LatLng(9.9530, 43.2020),
      ],
      routedAt: DateTime.now(),
      rerouted: rerouted,
    );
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
      expect(find.textContaining('Driver position updated'), findsOneWidget);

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
      // Said once, by the notice; the caption below speaks only of the connection.
      expect(find.text(en.waitingForDriverPosition), findsOneWidget);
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

    // Found in the two-phone demo: with the socket down, the customer kept seeing
    // "In transit" long after the parcel was delivered.
    testWidgets('while disconnected, the status is polled too, and the end of '
        'sharing reloads the delivery at once', (tester) async {
      final store = FakeDeliveriesRepository()
        ..positions['d-1'] = at(9.941, 43.187);
      final realtime = FakeRealtime(connected: false);
      await openDetail(
        tester,
        customer(),
        full('ACCEPTED'),
        deliveries: store,
        realtime: realtime,
      );
      expect(key('tracking-sheet'), findsOneWidget);
      expect(find.text(en.statusAccepted), findsWidgets);

      // A status change with no push: picked up within three polls.
      store.byId['d-1'] = full('IN_TRANSIT');
      for (var i = 0; i < 3; i++) {
        await tester.pump(const Duration(seconds: 10));
      }
      await tester.pumpAndSettle();
      expect(find.text(en.statusInTransit), findsWidgets);

      // Delivered: the position stops being shared, and the very next poll reloads.
      store.byId['d-1'] = full('DELIVERED');
      store.positions['d-1'] = null;
      await tester.pump(const Duration(seconds: 10));
      await tester.pumpAndSettle();
      expect(key('tracking-sheet'), findsNothing);
    });

    testWidgets(
      'shows the road route, time and distance left, and the leg (no straight line)',
      (tester) async {
        final here = at(9.940, 43.186);
        final store = FakeDeliveriesRepository()
          ..positions['d-1'] = here
          ..routes['d-1'] = estimate(here);
        await openDetail(
          tester,
          customer(),
          full('IN_TRANSIT'),
          deliveries: store,
          realtime: FakeRealtime(),
        );
        expect(find.text(en.legToRecipient), findsOneWidget);
        expect(find.text(en.etaMinutes(7)), findsOneWidget);
        expect(find.text(en.remainingKm('2.5')), findsOneWidget);
        expect(find.textContaining('Estimated arrival'), findsOneWidget);
        expect(find.text(en.estimateNote), findsOneWidget);
        expect(
          find.bySemanticsLabel(RegExp(RegExp.escape(en.legProgress(42)))),
          findsOneWidget,
        );
        // The line on the map is the road from the server, from the driver to the stop.
        final layer = tester.widget<PolylineLayer>(key('road-route'));
        expect(layer.polylines.last.points, estimate(here).path);
        expect(store.routeCalls, greaterThan(0));
      },
    );

    testWidgets('before pickup the estimate is to the pickup', (tester) async {
      final here = at(9.930, 43.180);
      final store = FakeDeliveriesRepository()
        ..positions['d-1'] = here
        ..routes['d-1'] = estimate(here, leg: RouteLeg.pickup);
      await openDetail(
        tester,
        customer(),
        full('ACCEPTED'),
        deliveries: store,
        realtime: FakeRealtime(),
      );
      expect(find.text(en.legToPickup), findsOneWidget);
    });

    testWidgets(
      'at pickup the leg turns to the recipient at once and the new estimate is fetched',
      (tester) async {
        final here = at(9.930, 43.180);
        final store = FakeDeliveriesRepository()
          ..positions['d-1'] = here
          ..routes['d-1'] = estimate(here, leg: RouteLeg.pickup);
        final realtime = FakeRealtime();
        await openDetail(
          tester,
          customer(),
          full('ACCEPTED'),
          deliveries: store,
          realtime: realtime,
        );
        expect(find.text(en.legToPickup), findsOneWidget);
        expect(key('eta-duration'), findsOneWidget);

        // Picked up; the server has not been asked about the new leg yet.
        store.byId['d-1'] = full('PICKED_UP');
        realtime.push(const DeliveryStatusChanged('d-1', 'PICKED_UP'));
        await tester.pumpAndSettle();
        expect(find.text(en.legToRecipient), findsOneWidget);
        expect(find.text(en.legToPickup), findsNothing);
        // The estimate to the pickup is no longer shown as if it were the trip's.
        expect(key('eta-duration'), findsNothing);

        final calls = store.routeCalls;
        store.routes['d-1'] = estimate(here);
        await tester.pump(routeRefreshMin);
        await tester.pumpAndSettle();
        expect(store.routeCalls, greaterThan(calls));
        expect(find.text(en.legToRecipient), findsOneWidget);
        expect(key('eta-duration'), findsOneWidget);
      },
    );

    // Once positions stop, Live gives way to the stale state with no other event.
    testWidgets('the map turns stale by itself when positions stop', (
      tester,
    ) async {
      final store = FakeDeliveriesRepository()
        ..positions['d-1'] = at(
          9.940,
          43.186,
          recordedAt: DateTime.now().toUtc().subtract(
            staleAfter - const Duration(seconds: 6),
          ),
        );
      await openDetail(
        tester,
        customer(),
        full('IN_TRANSIT'),
        deliveries: store,
        realtime: FakeRealtime(),
      );
      expect(key('live-badge'), findsOneWidget);
      expect(key('map-stale'), findsNothing);
      // The age is measured on the wall clock, so let real time pass.
      await tester.runAsync(() => Future.delayed(const Duration(seconds: 7)));
      await tester.pump(const Duration(seconds: 8));
      expect(key('map-stale'), findsOneWidget);
      expect(key('live-badge'), findsNothing);
    });

    testWidgets('an old position shows as last known, without an estimate', (
      tester,
    ) async {
      final old = at(
        9.940,
        43.186,
        recordedAt: DateTime.now().toUtc().subtract(const Duration(minutes: 6)),
      );
      final store = FakeDeliveriesRepository()
        ..positions['d-1'] = old
        ..routes['d-1'] = NoEstimate(
          leg: RouteLeg.dropoff,
          position: old,
          reason: RouteUnavailable.stalePosition,
        );
      await openDetail(
        tester,
        customer(),
        full('IN_TRANSIT'),
        deliveries: store,
        realtime: FakeRealtime(),
      );
      expect(key('stale-position'), findsOneWidget);
      expect(find.textContaining('Last known position at'), findsOneWidget);
      expect(key('eta-duration'), findsNothing);
      expect(key('live-badge'), findsNothing);
      expect(find.text(en.updatedMinutesAgo(6)), findsOneWidget);
    });

    testWidgets('says when routing is unavailable or there is no road route', (
      tester,
    ) async {
      final here = at(9.940, 43.186);
      final store = FakeDeliveriesRepository()..positions['d-1'] = here;
      await openDetail(
        tester,
        customer(),
        full('IN_TRANSIT'),
        deliveries: store,
        realtime: FakeRealtime(),
      );
      expect(find.text(en.routingUnavailable), findsOneWidget);
      expect(key('eta-duration'), findsNothing);
      expect(key('road-route'), findsNothing);

      store.routes['d-1'] = NoEstimate(
        leg: RouteLeg.dropoff,
        position: here,
        reason: RouteUnavailable.noRoute,
      );
      await openDetail(
        tester,
        customer(),
        full('IN_TRANSIT'),
        deliveries: store,
        realtime: FakeRealtime(),
      );
      expect(find.text(en.noRoadRoute), findsOneWidget);
    });

    testWidgets(
      'positions arriving quickly cause at most one estimate request per 5 s',
      (tester) async {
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
        final before = store.routeCalls;
        for (var i = 1; i <= 4; i++) {
          realtime.push(
            DeliveryLocationChanged('d-1', at(9.940 + i / 1000, 43.186)),
          );
          await tester.pump(const Duration(milliseconds: 500));
        }
        expect(store.routeCalls, before);
        await tester.pump(const Duration(seconds: 5));
        await tester.pumpAndSettle();
        expect(store.routeCalls, before + 1);
      },
    );

    testWidgets('an answer to an older request is ignored', (tester) async {
      final first = Completer<DeliveryRoute?>();
      final here = at(9.940, 43.186);
      final store = FakeDeliveriesRepository()
        ..positions['d-1'] = here
        ..routes['d-1'] = first;
      final realtime = FakeRealtime();
      await openDetail(
        tester,
        customer(),
        full('IN_TRANSIT'),
        deliveries: store,
        realtime: realtime,
      );
      final next = at(9.941, 43.187);
      store.routes['d-1'] = estimate(next);
      realtime.push(DeliveryLocationChanged('d-1', next));
      await tester.pump(const Duration(seconds: 6));
      await tester.pumpAndSettle();
      expect(key('eta-duration'), findsOneWidget);
      // The first request answers last; it must not replace the newer estimate.
      first.complete(
        NoEstimate(
          leg: RouteLeg.dropoff,
          position: here,
          reason: RouteUnavailable.noRoute,
        ),
      );
      await tester.pumpAndSettle();
      expect(key('eta-duration'), findsOneWidget);
      expect(find.text(en.noRoadRoute), findsNothing);
    });

    testWidgets('the tracking panel is in Somali', (tester) async {
      final here = at(9.940, 43.186);
      final store = FakeDeliveriesRepository()
        ..positions['d-1'] = here
        ..routes['d-1'] = estimate(here);
      await openDetail(
        tester,
        customer(),
        full('IN_TRANSIT'),
        deliveries: store,
        realtime: FakeRealtime(),
        language: 'so',
      );
      expect(find.text(so.legToRecipient), findsOneWidget);
      expect(find.text(so.etaMinutes(7)), findsOneWidget);
      expect(find.text(so.remainingKm('2.5')), findsOneWidget);
      expect(find.text(so.estimateNote), findsOneWidget);
      expect(find.byTooltip(so.cameraFollow), findsOneWidget);
    });

    testWidgets('a new route after a detour is announced', (tester) async {
      final here = at(9.940, 43.186);
      final store = FakeDeliveriesRepository()
        ..positions['d-1'] = here
        ..routes['d-1'] = estimate(here, rerouted: true);
      await openDetail(
        tester,
        customer(),
        full('IN_TRANSIT'),
        deliveries: store,
        realtime: FakeRealtime(),
      );
      expect(find.text(en.rerouted), findsOneWidget);
    });

    testWidgets('a late, older position does not move the driver back', (
      tester,
    ) async {
      final newer = at(9.945, 43.190);
      final store = FakeDeliveriesRepository()..positions['d-1'] = newer;
      final realtime = FakeRealtime();
      await openDetail(
        tester,
        customer(),
        full('IN_TRANSIT'),
        deliveries: store,
        realtime: realtime,
      );
      realtime.push(
        DeliveryLocationChanged(
          'd-1',
          at(
            9.940,
            43.186,
            recordedAt: newer.recordedAt.subtract(const Duration(seconds: 20)),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(driverPoint(tester), const LatLng(9.945, 43.190));
    });

    testWidgets(
      'the camera follows on request and stops following when the user pans',
      (tester) async {
        final store = FakeDeliveriesRepository()
          ..positions['d-1'] = at(9.940, 43.186);
        await openDetail(
          tester,
          customer(),
          full('IN_TRANSIT'),
          deliveries: store,
          realtime: FakeRealtime(),
        );
        bool selected(String k) =>
            tester
                .widget<IconButton>(
                  find.descendant(
                    of: key(k),
                    matching: find.byType(IconButton),
                  ),
                )
                .isSelected ??
            false;
        expect(selected('camera-overview'), isTrue);
        await tester.tap(key('camera-follow'));
        await tester.pumpAndSettle();
        expect(selected('camera-follow'), isTrue);
        await tester.drag(key('route-map'), const Offset(-120, 60));
        await tester.pumpAndSettle();
        expect(selected('camera-follow'), isFalse);
        expect(selected('camera-overview'), isFalse);
      },
    );

    testWidgets('the marker is the vehicle on the driver profile', (
      tester,
    ) async {
      final store = FakeDeliveriesRepository()
        ..positions['d-1'] = at(9.940, 43.186);
      await openDetail(
        tester,
        customer(),
        full('IN_TRANSIT'),
        deliveries: store,
        realtime: FakeRealtime(),
      );
      expect(key('vehicle-motorcycle'), findsOneWidget);
      expect(key('vehicle-van'), findsNothing);
    });

    testWidgets(
      'zoom buttons zoom; in overview they leave the camera where the user put it',
      (tester) async {
        final store = FakeDeliveriesRepository()
          ..positions['d-1'] = at(9.940, 43.186);
        final rt = FakeRealtime();
        await openDetail(
          tester,
          customer(),
          full('IN_TRANSIT'),
          deliveries: store,
          realtime: rt,
        );
        bool selected(String k) =>
            tester
                .widget<IconButton>(
                  find.descendant(
                    of: key(k),
                    matching: find.byType(IconButton),
                  ),
                )
                .isSelected ??
            false;
        expect(selected('camera-overview'), isTrue);
        await tester.tap(key('map-zoom-in'));
        await tester.pumpAndSettle();
        expect(selected('camera-overview'), isFalse);
        // A new position does not take the camera back.
        rt.push(DeliveryLocationChanged('d-1', at(9.941, 43.187)));
        await tester.pumpAndSettle();
        expect(selected('camera-overview'), isFalse);
        expect(selected('camera-follow'), isFalse);
        // Following again, the zoom buttons keep following.
        await tester.tap(key('camera-follow'));
        await tester.pumpAndSettle();
        await tester.tap(key('map-zoom-out'));
        await tester.pumpAndSettle();
        expect(selected('camera-follow'), isTrue);
      },
    );

    testWidgets('the map opens full screen and closes again', (tester) async {
      final store = FakeDeliveriesRepository()
        ..positions['d-1'] = at(9.940, 43.186);
      await openDetail(
        tester,
        customer(),
        full('IN_TRANSIT'),
        deliveries: store,
        realtime: FakeRealtime(),
      );
      await tester.tap(key('map-full-screen'));
      await tester.pumpAndSettle();
      expect(key('full-screen-map'), findsOneWidget);
      expect(find.byTooltip(en.mapCloseFullScreen), findsOneWidget);
      await tester.tap(find.byTooltip(en.mapCloseFullScreen));
      await tester.pumpAndSettle();
      expect(key('full-screen-map'), findsNothing);
      expect(key('tracking-sheet'), findsOneWidget);
    });

    testWidgets('full screen closes by itself on delivery, and only itself', (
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
      await tester.tap(key('map-full-screen'));
      await tester.pumpAndSettle();
      expect(key('full-screen-map'), findsOneWidget);
      store.byId['d-1'] = full('DELIVERED');
      store.positions.remove('d-1');
      realtime.push(const DeliveryStatusChanged('d-1', 'DELIVERED'));
      // Updates keep arriving while the page animates away.
      for (var i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 40));
        realtime.push(const DeliveryStatusChanged('d-1', 'DELIVERED'));
      }
      await tester.pumpAndSettle();
      expect(key('full-screen-map'), findsNothing);
      expect(key('delivery-detail'), findsOneWidget);
      expect(key('delivered-receipt'), findsOneWidget);
    });

    testWidgets('the timeline ticks over when a status is pushed', (
      tester,
    ) async {
      final store = FakeDeliveriesRepository()
        ..positions['d-1'] = at(9.940, 43.186);
      final realtime = FakeRealtime();
      await openDetail(
        tester,
        customer(),
        full('PICKED_UP'),
        deliveries: store,
        realtime: realtime,
      );
      await scrollTo(tester, key('status-stepper'));
      expect(key('step-PICKED_UP-current'), findsOneWidget);
      expect(key('step-IN_TRANSIT-upcoming'), findsOneWidget);
      store.byId['d-1'] = full('IN_TRANSIT');
      store.eventsById['d-1'] = [
        ...store.eventsById['d-1']!,
        DeliveryEvent(
          id: 'e-5',
          fromStatus: DeliveryStatus.pickedUp,
          toStatus: DeliveryStatus.inTransit,
          createdAt: DateTime.utc(2026, 12, 17, 7, 30),
          actorName: 'Omar Driver',
        ),
      ];
      realtime.push(const DeliveryStatusChanged('d-1', 'IN_TRANSIT'));
      await tester.pumpAndSettle();
      expect(key('step-PICKED_UP-done'), findsOneWidget);
      expect(key('step-IN_TRANSIT-current'), findsOneWidget);
    });

    testWidgets('the driver sees a navigation map that follows them', (
      tester,
    ) async {
      final store = FakeDeliveriesRepository()
        ..positions['d-1'] = at(9.940, 43.186);
      await openDetail(
        tester,
        driver(),
        full('IN_TRANSIT'),
        deliveries: store,
        realtime: FakeRealtime(),
      );
      expect(key('tracking-sheet'), findsOneWidget);
      expect(find.byTooltip(en.cameraFollowMe), findsOneWidget);
      expect(
        tester
                .widget<IconButton>(
                  find.descendant(
                    of: key('camera-follow'),
                    matching: find.byType(IconButton),
                  ),
                )
                .isSelected ??
            false,
        isTrue,
      );
      expect(key('no-turn-guidance'), findsOneWidget);
      expect(key('action-delivered'), findsOneWidget);
    });

    testWidgets('delivered while watching: the receipt celebrates once', (
      tester,
    ) async {
      final store = FakeDeliveriesRepository()
        ..positions['d-1'] = at(9.950, 43.200);
      final realtime = FakeRealtime();
      await openDetail(
        tester,
        customer(),
        full('IN_TRANSIT'),
        deliveries: store,
        realtime: realtime,
      );
      expect(key('delivered-receipt'), findsNothing);
      store.byId['d-1'] = full('DELIVERED');
      realtime.push(const DeliveryStatusChanged('d-1', 'DELIVERED'));
      await tester.pumpAndSettle();
      expect(key('delivered-receipt'), findsOneWidget);
      expect(key('receipt-animated'), findsOneWidget);
      expect(find.text(en.parcelDelivered), findsOneWidget);
      expect(
        find.text(en.deliveredTo('Borama, Amoud University gate')),
        findsOneWidget,
      );
      // A refresh of the same delivery does not play it again.
      realtime.push(const DeliveryStatusChanged('d-1', 'DELIVERED'));
      await tester.pumpAndSettle();
      expect(key('receipt-animated'), findsOneWidget);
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
      expect(key('tracking-sheet'), findsOneWidget);
      expect(find.text('Omar Driver'), findsOneWidget);
      expect(find.text('Motorbike · SL-12345'), findsOneWidget);
      expect(key('contact-call'), findsOneWidget);
      expect(key('contact-message'), findsOneWidget);
      await scrollTo(tester, key('status-stepper'));
      expect(key('step-PENDING-done'), findsOneWidget);
      expect(key('step-ASSIGNED-done'), findsOneWidget);
      expect(key('step-ACCEPTED-current'), findsOneWidget);
      expect(key('step-DELIVERED-upcoming'), findsOneWidget);
      await scrollTo(tester, find.text('Opposite the central market'));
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
      await scrollTo(tester, key('history-toggle'));
      await tester.tap(key('history-toggle'));
      await tester.pumpAndSettle();
      await scrollTo(tester, key('timeline'));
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
      await scrollTo(tester, find.text(so.progressTitle));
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
