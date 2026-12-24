@Tags(['screenshots'])
library;

// TEST PREVIEW RENDERS, not live screenshots from a phone.
//
// Renders real GUDBI screens headlessly with flutter_test on a Linux CI runner, using the
// app's own widgets, theme and translations, signed in with the fakes from
// test/support/fakes.dart (fictional demo data). Brand fonts (OFL) are loaded so text is
// real text. Map tiles are real OpenStreetMap tiles downloaded during the test. The road
// line comes from route.json when the workflow could fetch one from the public OSRM demo
// server (a stand-in: the app's official routing is pgRouting on the GUDBI backend);
// otherwise a three-point line is drawn and the summary says so.
//
// Run: flutter test --update-goldens --tags screenshots test/screenshots

import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gudbi/app.dart';
import 'package:gudbi/core/design/ambient_motion.dart';
import 'package:gudbi/core/design/widgets/status_pill.dart';
import 'package:gudbi/core/realtime/driver_position.dart';
import 'package:gudbi/core/l10n/locale_controller.dart';
import 'package:gudbi/core/location/location_source.dart';
import 'package:gudbi/core/map/gudbi_map.dart';
import 'package:gudbi/core/realtime/realtime.dart';
import 'package:gudbi/features/auth/data/auth_repository.dart';
import 'package:gudbi/features/auth/data/token_store.dart';
import 'package:gudbi/features/auth/domain/auth_models.dart';
import 'package:gudbi/features/deliveries/data/deliveries_repository.dart';
import 'package:gudbi/features/deliveries/domain/delivery.dart';
import 'package:gudbi/features/deliveries/domain/delivery_route.dart';
import 'package:gudbi/features/driver/data/driver_repository.dart';
import 'package:gudbi/features/health/data/health_repository.dart';
import 'package:gudbi/features/history/data/history_repository.dart';
import 'package:gudbi/features/new_delivery/data/new_delivery_repository.dart';
import 'package:latlong2/latlong.dart';

import '../support/fakes.dart';

const _root = Key('screenshot-root');
const _pickup = LatLng(9.9361, 43.1828);
const _dropoff = LatLng(9.9530, 43.2020);

/// The road line: from route.json (written by the workflow) or a plain fallback.
late final List<LatLng> _road;
late final bool _roadFromOsrm;

Future<void> _loadFont(String family, List<String> files) async {
  final loader = FontLoader(family);
  for (final f in files) {
    loader.addFont(
      File(f).readAsBytes().then((b) => ByteData.view(b.buffer)),
    );
  }
  await loader.load();
}

void _readRoad() {
  final file = File('test/screenshots/route.json');
  try {
    final json = jsonDecode(file.readAsStringSync()) as Map<String, dynamic>;
    final coords =
        (json['routes'] as List).first['geometry']['coordinates'] as List;
    _road = [
      for (final c in coords)
        LatLng((c[1] as num).toDouble(), (c[0] as num).toDouble()),
    ];
    _roadFromOsrm = _road.length > 2;
  } catch (_) {
    _road = const [_pickup, LatLng(9.948, 43.195), _dropoff];
    _roadFromOsrm = false;
  }
}

/// Same overrides as the widget tests, but with the real tile layer.
List<Override> _overrides({
  required AppUser? user,
  required FakeDeliveriesRepository deliveries,
  FakeDriverRepository? driverRepo,
  FakeHistoryRepository? history,
  String? language,
}) {
  final isDriver = user?.role == AppRole.driver;
  final drivers = (driverRepo ?? FakeDriverRepository())..store ??= deliveries;
  return [
    historyRepositoryProvider.overrideWithValue(
      history ?? FakeHistoryRepository(),
    ),
    newDeliveryRepositoryProvider.overrideWithValue(FakeNewDeliveryRepository()),
    ambientMotionProvider.overrideWithValue(false),
    realtimeProvider.overrideWithValue(FakeRealtime()),
    locationSourceProvider.overrideWithValue(FakeLocationSource()),
    driverRepositoryProvider.overrideWithValue(drivers),
    authRepositoryProvider.overrideWithValue(
      FakeAuthRepository({
        if (user != null)
          isDriver ? '+252634000002' : '+252634000001': ('passphrase 1', user),
      }),
    ),
    deliveriesRepositoryProvider.overrideWithValue(deliveries),
    tokenStoreProvider.overrideWithValue(
      MemoryTokenStore(
        user == null ? null : (isDriver ? 'refresh:u-driver' : 'refresh:u-customer'),
      ),
    ),
    localeStoreProvider.overrideWithValue(MemoryLocaleStore(language)),
    apiHealthProvider.overrideWith(
      (ref) async => const HealthStatus(status: 'ok', version: '0.1.0'),
    ),
  ];
}

/// Lets real work (image decoding, tile downloads) finish, then draws frames.
Future<void> _settle(WidgetTester tester, {int rounds = 6}) async {
  for (var i = 0; i < rounds; i++) {
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 600)),
    );
    await tester.pump(const Duration(milliseconds: 120));
  }
}

Future<void> _launch(
  WidgetTester tester, {
  required AppUser? user,
  required FakeDeliveriesRepository deliveries,
  FakeDriverRepository? driverRepo,
  FakeHistoryRepository? history,
  String? language,
}) async {
  // Real network for map tiles (flutter_test blocks it by default).
  HttpOverrides.global = null;
  // Real shadows: flutter_test draws elevation as solid black outlines by default.
  debugDisableShadows = false;
  tester.view.physicalSize = const Size(1080, 2340);
  tester.view.devicePixelRatio = 2.75;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(
    ProviderScope(
      overrides: _overrides(
        user: user,
        deliveries: deliveries,
        driverRepo: driverRepo,
        history: history,
        language: language,
      ),
      child: const RepaintBoundary(key: _root, child: GudbiApp()),
    ),
  );
  await _settle(tester);
}

Future<void> _tap(WidgetTester tester, String key, {int rounds = 5}) async {
  final target = find.byKey(Key(key)).first;
  await tester.ensureVisible(target);
  await tester.pump(const Duration(milliseconds: 400));
  await tester.tap(target);
  await _settle(tester, rounds: rounds);
}

/// Saves the whole screen at the phone's pixel ratio (1080 x 2340).
Future<void> _shot(WidgetTester tester, String name) async {
  await _settle(tester, rounds: 2);
  final boundary = tester.renderObject<RenderRepaintBoundary>(
    find.byKey(_root),
  );
  await tester.runAsync(() async {
    final image = await boundary.toImage(
      pixelRatio: tester.view.devicePixelRatio,
    );
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    File('test/screenshots/shots/$name.png')
      ..createSync(recursive: true)
      ..writeAsBytesSync(bytes!.buffer.asUint8List());
  });
}

/// Unmounts the app and lets idle HTTP connections time out, so no timer is left pending.
Future<void> _finish(WidgetTester tester) async {
  await tester.pumpWidget(const SizedBox());
  await tester.pump(const Duration(seconds: 20));
  debugDisableShadows = true;
}

Delivery _full(String id, String status, {String code = 'GK7M2P9QX4TB'}) =>
    Delivery.fromJson({
      'id': id,
      'trackingCode': code,
      'status': status,
      'company': {'id': 'c-1', 'name': 'Borama Express'},
      'pickupText': 'Borama, Regional Hospital',
      'dropoffText': 'Borama, Amoud University gate',
      'pickup': {'lat': _pickup.latitude, 'lng': _pickup.longitude},
      'dropoff': {'lat': _dropoff.latitude, 'lng': _dropoff.longitude},
      'pickupLandmark': 'Main entrance',
      'dropoffLandmark': null,
      'recipientName': 'Ayaan Warsame',
      'recipientPhone': '+252634111222',
      'customer': {'fullName': 'Amina Customer', 'phone': '+252634000001'},
      'driver': {
        'id': 'dr-1',
        'fullName': 'Omar Driver',
        'phone': '+252634000002',
        'vehicleType': 'Motorbike',
        'plateNumber': 'SL-12345',
      },
      'parcelDescription': 'Textbooks',
      'sizeCategory': 'MEDIUM',
      'notes': 'Call on arrival',
      'distanceM': 5240,
      'feeAmount': '3.92',
      'currency': 'USD',
      'paymentMethod': 'CASH',
      'failureReason': null,
      'cancelledBy': null,
      'createdAt': DateTime.now()
          .toUtc()
          .subtract(const Duration(minutes: 24))
          .toIso8601String(),
      'updatedAt': DateTime.now().toUtc().toIso8601String(),
      'isDemo': true,
    });

List<DeliveryEvent> _events(DeliveryStatus last) {
  final t0 = DateTime.now().toUtc().subtract(const Duration(minutes: 24));
  const order = [
    DeliveryStatus.pending,
    DeliveryStatus.assigned,
    DeliveryStatus.accepted,
    DeliveryStatus.pickedUp,
    DeliveryStatus.inTransit,
    DeliveryStatus.delivered,
  ];
  final upTo = order.indexOf(last);
  return [
    for (var i = 0; i <= upTo; i++)
      DeliveryEvent(
        id: 'e-$i',
        fromStatus: i == 0 ? null : order[i - 1],
        toStatus: order[i],
        createdAt: t0.add(Duration(minutes: i * 4)),
        actorName: switch (i) {
          0 => 'Borama Express',
          1 => 'Hodan Admin',
          _ => 'Omar Driver',
        },
      ),
  ];
}

/// A delivery store with one live delivery on the road, plus two others for the lists.
FakeDeliveriesRepository _store(String status) {
  final live = _full('d-1', status);
  final s = FakeDeliveriesRepository()
    ..next = [
      live,
      delivery(
        'd-2',
        'ASSIGNED',
        code: 'GQ6YR9JDJRHR',
        from: 'Borama, Municipality',
        to: 'Borama, Hajji Dahir Stadium',
        recipient: 'Hodan Ali',
        at: DateTime.now().toUtc().subtract(const Duration(minutes: 9)),
      ),
      delivery(
        'd-3',
        'DELIVERED',
        code: 'GS44YHUFQCTM',
        from: 'Borama, Adal Hospital',
        to: 'Borama, Allaale Hospital',
        recipient: 'Faadumo Yusuf',
        at: DateTime.now().toUtc().subtract(const Duration(hours: 3)),
      ),
    ];
  s.byId['d-1'] = live;
  s.eventsById['d-1'] = _events(live.status);
  if (status == 'IN_TRANSIT') {
    // The driver about 40% along the road, heading on.
    final i = (_road.length * 0.4).floor().clamp(0, _road.length - 2);
    final here = _road[i];
    final next = _road[i + 1];
    final heading = const Distance().bearing(here, next);
    final position = DriverPosition(
      point: here,
      recordedAt: DateTime.now().toUtc().subtract(const Duration(seconds: 3)),
      heading: (heading + 360) % 360,
    );
    s.positions['d-1'] = position;
    s.routes['d-1'] = RouteEstimate(
      leg: RouteLeg.dropoff,
      position: position,
      distanceM: 3110,
      duration: const Duration(minutes: 5, seconds: 54),
      etaAt: DateTime.now().add(const Duration(minutes: 6)),
      progress: 0.41,
      path: _road.sublist(i),
      routedAt: DateTime.now(),
      rerouted: false,
    );
  }
  return s;
}

void main() {
  setUp(() {
    // flutter_map's tile cache asks for a cache folder; give it a temporary one.
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(
          const MethodChannel('plugins.flutter.io/path_provider'),
          (call) async => Directory.systemTemp.createTempSync('gudbi').path,
        );
  });

  setUpAll(() async {
    _readRoad();
    const dir = 'test/screenshots/fonts';
    await _loadFont('Inter', [
      for (final w in [400, 500, 600, 700]) '$dir/inter-latin-$w-normal.ttf',
    ]);
    await _loadFont('JetBrains Mono', [
      '$dir/jetbrains-mono-latin-500-normal.ttf',
    ]);
    await _loadFont('Plus Jakarta Sans', [
      for (final w in [700, 800])
        '$dir/plus-jakarta-sans-latin-$w-normal.ttf',
    ]);
    final lucide = FontLoader('packages/lucide_icons_flutter/Lucide')
      ..addFont(
        rootBundle.load('packages/lucide_icons_flutter/assets/lucide.ttf'),
      );
    await lucide.load();
    final root = Platform.environment['FLUTTER_ROOT'];
    final material = File(
      '$root/bin/cache/artifacts/material_fonts/MaterialIcons-Regular.otf',
    );
    if (material.existsSync()) {
      await _loadFont('MaterialIcons', [material.path]);
    }
    File('test/screenshots/shots/road.txt')
      ..createSync(recursive: true)
      ..writeAsStringSync(
        _roadFromOsrm
            ? 'Road line: OSRM public demo route, ${_road.length} points.'
            : 'Road line: three-point fallback (OSRM route not available).',
      );
  });

  testWidgets('01 welcome and 02 login (signed out)', (tester) async {
    await _launch(tester, user: null, deliveries: FakeDeliveriesRepository());
    await _shot(tester, '01-welcome');
    await _tap(tester, 'welcome-login');
    await _shot(tester, '02-login');
    await _finish(tester);
  });

  testWidgets('03 customer home and 04 new delivery', (tester) async {
    await _launch(tester, user: customer(), deliveries: _store('IN_TRANSIT'));
    await _shot(tester, '03-customer-home');
    await _tap(tester, 'new-delivery', rounds: 8);
    await _shot(tester, '04-new-delivery');
    await _finish(tester);
  });

  testWidgets('05 live tracking and 06 full-screen map (EN)', (tester) async {
    await _launch(tester, user: customer(), deliveries: _store('IN_TRANSIT'));
    await _tap(tester, 'delivery-d-1', rounds: 24);
    await _shot(tester, '05-live-tracking-customer');
    await _tap(tester, 'map-full-screen', rounds: 20);
    await _shot(tester, '06-full-screen-map');
    await _finish(tester);
  });

  testWidgets('07 live tracking in Somali', (tester) async {
    await _launch(
      tester,
      user: customer(),
      deliveries: _store('IN_TRANSIT'),
      language: 'so',
    );
    await _tap(tester, 'delivery-d-1', rounds: 24);
    await _shot(tester, '07-live-tracking-somali');
    await _finish(tester);
  });

  testWidgets('08 delivered', (tester) async {
    final store = _store('DELIVERED');
    await _launch(
      tester,
      user: customer(),
      deliveries: store,
      history: FakeHistoryRepository([...store.next as List<Delivery>]),
    );
    await _tap(tester, 'nav-deliveries');
    await _tap(tester, 'delivery-d-1', rounds: 16);
    await _shot(tester, '08-delivered');
    await _finish(tester);
  });

  testWidgets('09 driver home and 10 driver delivery', (tester) async {
    final store = _store('IN_TRANSIT');
    await _launch(
      tester,
      user: driver(),
      deliveries: store,
      driverRepo: FakeDriverRepository([store.byId['d-1']!]),
    );
    await _shot(tester, '09-driver-home');
    await _tap(tester, 'delivery-d-1', rounds: 24);
    await _shot(tester, '10-driver-delivery');
    await _finish(tester);
  });

  testWidgets('11 history and 12 profile', (tester) async {
    final store = _store('IN_TRANSIT');
    await _launch(
      tester,
      user: customer(),
      deliveries: store,
      history: FakeHistoryRepository([...store.next as List<Delivery>]),
    );
    await _tap(tester, 'nav-deliveries');
    await _shot(tester, '11-history');
    await _tap(tester, 'nav-profile');
    await _shot(tester, '12-profile');
    await _finish(tester);
  });
}
