import 'dart:async';

import 'package:flutter/widgets.dart' show SizedBox;
import 'package:flutter_riverpod/misc.dart';
import 'package:latlong2/latlong.dart';
import 'package:gudbi/core/l10n/locale_controller.dart';
import 'package:gudbi/core/location/location_source.dart';
import 'package:gudbi/core/design/ambient_motion.dart';
import 'package:gudbi/core/map/gudbi_map.dart';
import 'package:gudbi/core/realtime/realtime.dart';
import 'package:gudbi/features/auth/data/auth_repository.dart';
import 'package:gudbi/features/auth/data/token_store.dart';
import 'package:gudbi/features/auth/domain/auth_models.dart';
import 'package:gudbi/features/deliveries/data/deliveries_repository.dart';
import 'package:gudbi/features/deliveries/domain/delivery.dart';
import 'package:gudbi/features/deliveries/domain/delivery_route.dart';
import 'package:gudbi/features/driver/data/driver_repository.dart';
import 'package:gudbi/features/driver/domain/driver_profile.dart';
import 'package:gudbi/core/design/widgets/status_pill.dart';
import 'package:gudbi/features/health/data/health_repository.dart';
import 'package:gudbi/features/history/data/history_repository.dart';
import 'package:gudbi/features/new_delivery/data/new_delivery_repository.dart';
import 'package:gudbi/features/new_delivery/domain/delivery_draft.dart';

AppUser customer({bool mustChange = false}) => AppUser(
  id: 'u-customer',
  fullName: 'Amina Customer',
  phone: '+252634000001',
  platformRole: 'CUSTOMER',
  mustChangePassword: mustChange,
);

AppUser driver({
  bool mustChange = false,
  String companyStatus = 'ACTIVE',
  String id = 'u-driver',
}) => AppUser(
  id: id,
  fullName: 'Omar Driver',
  phone: '+252634000002',
  platformRole: 'NONE',
  mustChangePassword: mustChange,
  memberships: [
    Membership(
      companyId: 'c-1',
      companyName: 'Borama Express',
      role: 'DRIVER',
      companyStatus: companyStatus,
    ),
  ],
);

AppUser companyAdmin() => const AppUser(
  id: 'u-admin',
  fullName: 'Hodan Admin',
  phone: '+252634000003',
  platformRole: 'NONE',
  mustChangePassword: false,
  memberships: [
    Membership(
      companyId: 'c-1',
      companyName: 'Borama Express',
      role: 'COMPANY_ADMIN',
      companyStatus: 'ACTIVE',
    ),
  ],
);

AppUser superAdmin() => const AppUser(
  id: 'u-super',
  fullName: 'Platform Admin',
  phone: '+252634000004',
  platformRole: 'SUPER_ADMIN',
  mustChangePassword: false,
);

class MemoryTokenStore implements TokenStore {
  MemoryTokenStore([this.token]);

  String? token;

  @override
  Future<String?> readRefreshToken() async => token;

  @override
  Future<void> writeRefreshToken(String value) async => token = value;

  @override
  Future<void> clear() async => token = null;
}

/// A backend with one account per phone number. Tokens name the user they belong to.
class FakeAuthRepository implements AuthRepository {
  FakeAuthRepository(this.accounts, {this.revoked = const {}});

  /// The language sent with the last registration.
  String? registeredLanguage;

  /// phone -> (password, user)
  final Map<String, (String, AppUser)> accounts;
  final Set<String> revoked;
  final List<String> loggedOut = [];

  AppUser _byId(String id) =>
      accounts.values.firstWhere((a) => a.$2.id == id).$2;

  AuthTokens _tokensFor(AppUser u) => AuthTokens(
    accessToken: 'access:${u.id}',
    refreshToken: 'refresh:${u.id}',
  );

  @override
  Future<AuthTokens> login(String phone, String password) async {
    final account = accounts[phone];
    if (account == null || account.$1 != password) {
      throw const ApiException(
        statusCode: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'Phone number or password is incorrect',
      );
    }
    return _tokensFor(account.$2);
  }

  @override
  Future<AuthTokens> register(
    String fullName,
    String phone,
    String password, {
    String? language,
  }) async {
    registeredLanguage = language;
    final user = AppUser(
      id: 'u-new',
      fullName: fullName,
      phone: phone,
      platformRole: 'CUSTOMER',
      mustChangePassword: false,
    );
    accounts[phone] = (password, user);
    return _tokensFor(user);
  }

  /// How many times a token pair was renewed.
  int refreshCalls = 0;

  @override
  Future<AuthTokens> refresh(String refreshToken) async {
    refreshCalls++;
    if (revoked.contains(refreshToken)) {
      throw const ApiException(
        statusCode: 401,
        code: 'UNAUTHENTICATED',
        message: 'Your session has expired. Please log in again.',
      );
    }
    return _tokensFor(_byId(refreshToken.substring('refresh:'.length)));
  }

  @override
  Future<AuthTokens> changePassword(
    String accessToken,
    String currentPassword,
    String newPassword,
  ) async {
    final id = accessToken.substring('access:'.length);
    final entry = accounts.entries.firstWhere((e) => e.value.$2.id == id);
    if (entry.value.$1 != currentPassword) {
      throw const ApiException(
        statusCode: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'Current password is incorrect',
      );
    }
    final u = entry.value.$2;
    accounts[entry.key] = (
      newPassword,
      AppUser(
        id: u.id,
        fullName: u.fullName,
        phone: u.phone,
        platformRole: u.platformRole,
        mustChangePassword: false,
        memberships: u.memberships,
      ),
    );
    return _tokensFor(u);
  }

  @override
  Future<AppUser> me(String accessToken) async =>
      _byId(accessToken.substring('access:'.length));

  @override
  Future<void> logout(String refreshToken) async => loggedOut.add(refreshToken);
}

/// The language choice kept in memory instead of device preferences.
class MemoryLocaleStore implements LocaleStore {
  MemoryLocaleStore([this.saved]);

  String? saved;

  @override
  Future<String?> read() async => saved;

  @override
  Future<void> write(String languageCode) async => saved = languageCode;
}

/// The customer's deliveries without a server. [next] decides what the next request gets:
/// a list, an [ApiException] to throw, or a [Completer] that keeps the request pending.
class FakeDeliveriesRepository implements DeliveriesRepository {
  FakeDeliveriesRepository([this.next = const <Delivery>[]]);

  Object next;
  final List<String> tokens = [];

  @override
  Future<List<Delivery>> mine(String accessToken) async {
    tokens.add(accessToken);
    return switch (next) {
      final List<Delivery> list => list,
      final ApiException e => throw e,
      final Completer<List<Delivery>> c => c.future,
      _ => throw StateError('unexpected $next'),
    };
  }

  /// Deliveries GET /deliveries/{id} knows, by id; cancel and the driver fake update them.
  final Map<String, Delivery> byId = {};
  final Map<String, List<DeliveryEvent>> eventsById = {};

  /// What POST /deliveries/quote answers: a [Quote], an [ApiException] or a [Completer].
  Object nextQuote = const Quote(
    distanceM: 2400,
    feeAmount: 3.2,
    currency: 'USD',
  );

  /// What POST /deliveries answers: a [Delivery] or an [ApiException].
  Object? nextCreate;
  final List<(Map<String, dynamic>, String)> created = [];
  final List<String> cancelled = [];

  @override
  Future<Delivery> get(String accessToken, String id) async =>
      byId[id] ??
      (throw const ApiException(
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Not found',
      ));

  @override
  Future<List<DeliveryEvent>> events(String accessToken, String id) async =>
      eventsById[id] ?? const [];

  @override
  Future<Quote> quote(
    String accessToken, {
    required String companyId,
    required LatLng pickup,
    required LatLng dropoff,
  }) async => switch (nextQuote) {
    final Quote q => q,
    final ApiException e => throw e,
    final Completer<Quote> c => c.future,
    _ => throw StateError('unexpected $nextQuote'),
  };

  @override
  Future<Delivery> create(
    String accessToken,
    Map<String, dynamic> body, {
    required String idempotencyKey,
  }) async {
    created.add((body, idempotencyKey));
    return switch (nextCreate) {
      final Delivery d => byId[d.id] = d,
      final ApiException e => throw e,
      _ => throw StateError('unexpected $nextCreate'),
    };
  }

  /// Driver positions by delivery id (FR-CUS-04); missing means none yet.
  final positions = <String, DriverPosition?>{};
  int locationCalls = 0;

  @override
  Future<DriverPosition?> location(String accessToken, String id) async {
    locationCalls++;
    return positions[id];
  }

  /// What GET /deliveries/{id}/route answers, by delivery id: a [DeliveryRoute], an
  /// [ApiException] or a [Completer]. Missing means routing is not available.
  final routes = <String, Object?>{};
  int routeCalls = 0;

  @override
  Future<DeliveryRoute?> route(String accessToken, String id) async {
    routeCalls++;
    return switch (routes[id]) {
      final DeliveryRoute r => r,
      final ApiException e => throw e,
      final Completer<DeliveryRoute?> c => c.future,
      _ => NoEstimate(
        leg: null,
        position: positions[id],
        reason: RouteUnavailable.routingUnavailable,
      ),
    };
  }

  @override
  Future<Delivery> cancel(
    String accessToken,
    String id, {
    String? reason,
  }) async {
    cancelled.add(id);
    final d = byId[id]!;
    return byId[id] = copyWithStatus(d, DeliveryStatus.cancelled);
  }
}

/// [d] with another status (the fakes' version of a status change).
Delivery copyWithStatus(Delivery d, DeliveryStatus status) => Delivery(
  id: d.id,
  trackingCode: d.trackingCode,
  status: status,
  pickupText: d.pickupText,
  dropoffText: d.dropoffText,
  createdAt: d.createdAt,
  companyName: d.companyName,
  recipientName: d.recipientName,
  recipientPhone: d.recipientPhone,
  feeAmount: d.feeAmount,
  currency: d.currency,
  pickupPoint: d.pickupPoint,
  dropoffPoint: d.dropoffPoint,
  customerName: d.customerName,
  driver: d.driver,
  parcelDescription: d.parcelDescription,
  isDemo: d.isDemo,
);

/// The driver endpoints without a server. [nextJobs] works like
/// [FakeDeliveriesRepository.next]; [nextAvailability] is null (save what was asked), an
/// [ApiException] to throw, or a [Completer] that keeps the request pending.
class FakeDriverRepository implements DriverRepository {
  FakeDriverRepository([this.nextJobs = const <Delivery>[]]);

  Object nextJobs;
  Object? nextAvailability;

  /// What GET /driver/me answers: a [DriverProfile], an [ApiException] or a [Completer].
  Object nextProfile = const DriverProfile(
    vehicleType: 'Motorbike',
    plateNumber: 'SL-12345',
  );

  /// What PATCH /driver/me answers: null (save what was sent), an [ApiException] or a
  /// [Completer].
  Object? nextUpdate;
  final List<String> jobTokens = [];
  final List<bool> availabilityRequests = [];
  int profileCalls = 0;
  final List<(String, String?)> vehicleUpdates = [];

  @override
  Future<List<Delivery>> jobs(String accessToken) async {
    jobTokens.add(accessToken);
    return switch (nextJobs) {
      final List<Delivery> list => list,
      final ApiException e => throw e,
      final Completer<List<Delivery>> c => c.future,
      _ => throw StateError('unexpected $nextJobs'),
    };
  }

  /// The shared store of deliveries (the same fake the detail screen reads).
  FakeDeliveriesRepository? store;
  final List<String> accepted = [];
  final List<String> declined = [];
  final List<(String, DeliveryStatus, String?, String?)> statusUpdates = [];

  /// Thrown by the next accept/decline/status call, then cleared.
  ApiException? nextActionError;

  Delivery _move(String id, DeliveryStatus status) {
    final error = nextActionError;
    if (error != null) {
      nextActionError = null;
      throw error;
    }
    final s = store!;
    return s.byId[id] = copyWithStatus(s.byId[id]!, status);
  }

  @override
  Future<Delivery> accept(String accessToken, String id) async {
    accepted.add(id);
    return _move(id, DeliveryStatus.accepted);
  }

  @override
  Future<void> decline(String accessToken, String id, {String? reason}) async {
    declined.add(id);
    _move(id, DeliveryStatus.pending);
  }

  @override
  Future<Delivery> updateStatus(
    String accessToken,
    String id, {
    required DeliveryStatus status,
    String? reason,
    String? receivedBy,
    LatLng? location,
  }) async {
    statusUpdates.add((id, status, reason, receivedBy));
    return _move(id, status);
  }

  /// Positions sent over REST (the socket fallback), and an error to throw next.
  final sentLocations = <Map<String, Object?>>[];
  ApiException? nextLocationError;

  @override
  Future<void> sendLocation(
    String accessToken,
    Map<String, Object?> fix,
  ) async {
    final error = nextLocationError;
    if (error != null) {
      nextLocationError = null;
      throw error;
    }
    sentLocations.add(fix);
  }

  @override
  Future<bool> setOnline(String accessToken, bool online) async {
    availabilityRequests.add(online);
    return switch (nextAvailability) {
      null => online,
      final ApiException e => throw e,
      final Completer<bool> c => c.future,
      _ => throw StateError('unexpected $nextAvailability'),
    };
  }

  @override
  Future<DriverProfile> profile(String accessToken) async {
    profileCalls++;
    return switch (nextProfile) {
      final DriverProfile p => p,
      final ApiException e => throw e,
      final Completer<DriverProfile> c => c.future,
      _ => throw StateError('unexpected $nextProfile'),
    };
  }

  @override
  Future<DriverProfile> updateVehicle(
    String accessToken, {
    required String vehicleType,
    String? plateNumber,
  }) async {
    vehicleUpdates.add((vehicleType, plateNumber));
    return switch (nextUpdate) {
      null => DriverProfile(vehicleType: vehicleType, plateNumber: plateNumber),
      final ApiException e => throw e,
      final Completer<DriverProfile> c => c.future,
      _ => throw StateError('unexpected $nextUpdate'),
    };
  }
}

/// Companies and saved places without a server. Each `next...` is a value, an
/// [ApiException] to throw, or a [Completer] that keeps the request pending.
class FakeNewDeliveryRepository implements NewDeliveryRepository {
  FakeNewDeliveryRepository({
    this.nextCompanies = const <AvailableCompany>[
      AvailableCompany(id: 'c-1', name: 'Borama Express', area: 'Hargeisa'),
      AvailableCompany(id: 'c-2', name: 'Berbera Cargo'),
    ],
    this.nextPlaces = const <SavedPlace>[
      SavedPlace(
        id: 'p-home',
        label: 'Home',
        point: LatLng(9.5571, 44.0650),
        landmark: 'Next to the Jigjiga Yar mosque',
      ),
    ],
  });

  Object nextCompanies;
  Object nextPlaces;

  /// null: save and return the place.
  Object? nextSave;
  int companyCalls = 0;
  final List<(String, LatLng, String?)> saved = [];

  static Future<T> _answer<T>(Object next) async => switch (next) {
    final T value => value,
    final ApiException e => throw e,
    final Completer<T> c => c.future,
    _ => throw StateError('unexpected $next'),
  };

  @override
  Future<List<AvailableCompany>> companies(String accessToken, {LatLng? near}) {
    companyCalls++;
    return _answer<List<AvailableCompany>>(nextCompanies);
  }

  @override
  Future<List<SavedPlace>> places(String accessToken) =>
      _answer<List<SavedPlace>>(nextPlaces);

  @override
  Future<SavedPlace> savePlace(
    String accessToken, {
    required String label,
    required LatLng point,
    String? landmark,
  }) async {
    saved.add((label, point, landmark));
    if (nextSave != null) return _answer<SavedPlace>(nextSave!);
    return SavedPlace(
      id: 'p-${saved.length}',
      label: label,
      point: point,
      landmark: landmark,
    );
  }
}

/// Paginated history without a server: filters [all] by status and search (tracking code,
/// places or recipient) and pages it [pageSize] at a time, with the index as the cursor.
/// [next] answers the next call instead, once: an [ApiException] to throw or a [Completer].
class FakeHistoryRepository implements HistoryRepository {
  FakeHistoryRepository([this.all = const [], this.pageSize = 20]);

  List<Delivery> all;
  final int pageSize;
  Object? next;
  final List<
    ({HistoryRole role, DeliveryStatus? status, String search, String? cursor})
  >
  calls = [];

  @override
  Future<DeliveryPage> page(
    String accessToken,
    HistoryRole role, {
    DeliveryStatus? status,
    String search = '',
    String? cursor,
  }) async {
    calls.add((role: role, status: status, search: search, cursor: cursor));
    final answer = next;
    next = null;
    if (answer is ApiException) throw answer;
    if (answer is Completer<DeliveryPage>) return answer.future;
    final q = search.trim().toLowerCase();
    final matches = [
      for (final d in all)
        if ((status == null || d.status == status) &&
            (q.isEmpty ||
                [
                  d.trackingCode,
                  d.pickupText,
                  d.dropoffText,
                  d.recipientName ?? '',
                ].any((t) => t.toLowerCase().contains(q))))
          d,
    ];
    final start = cursor == null ? 0 : int.parse(cursor);
    final end = (start + pageSize).clamp(0, matches.length);
    return DeliveryPage(
      matches.sublist(start, end),
      end < matches.length ? '$end' : null,
    );
  }
}

Delivery delivery(
  String id,
  String status, {
  String code = 'GA-0001',
  String from = 'Hargeisa, Koodbuur',
  String to = 'Hargeisa, 26 June',
  String? company = 'Borama Express',
  String? recipient,
  DateTime? at,
}) => Delivery.fromJson({
  'id': id,
  'trackingCode': code,
  'status': status,
  'pickupText': from,
  'dropoffText': to,
  'createdAt': (at ?? DateTime.utc(2026, 12, 1)).toIso8601String(),
  'company': ?(company == null ? null : {'name': company}),
  'recipientName': ?recipient,
});

List<Override> appOverrides(
  FakeAuthRepository repo,
  MemoryTokenStore store, {
  MemoryLocaleStore? language,
  FakeDeliveriesRepository? deliveries,
  FakeDriverRepository? driver,
  FakeNewDeliveryRepository? newDelivery,
  FakeHistoryRepository? history,
  FakeRealtime? realtime,
  FakeLocationSource? location,
}) {
  // The driver fake moves deliveries in the same store the detail screen reads.
  final store_ = deliveries ?? FakeDeliveriesRepository();
  final drivers = (driver ?? FakeDriverRepository())..store ??= store_;
  return [
    historyRepositoryProvider.overrideWithValue(
      history ?? FakeHistoryRepository(),
    ),
    newDeliveryRepositoryProvider.overrideWithValue(
      newDelivery ?? FakeNewDeliveryRepository(),
    ),
    tileLayerProvider.overrideWithValue(const SizedBox.expand()),
    // Looping decorations would keep pumpAndSettle waiting for ever.
    ambientMotionProvider.overrideWithValue(false),
    realtimeProvider.overrideWithValue(realtime),
    locationSourceProvider.overrideWithValue(location ?? FakeLocationSource()),
    driverRepositoryProvider.overrideWithValue(drivers),
    authRepositoryProvider.overrideWithValue(repo),
    deliveriesRepositoryProvider.overrideWithValue(store_),
    tokenStoreProvider.overrideWithValue(store),
    localeStoreProvider.overrideWithValue(language ?? MemoryLocaleStore()),
    apiHealthProvider.overrideWith(
      (ref) async => const HealthStatus(status: 'ok', version: '0.1.0'),
    ),
  ];
}

/// A [Realtime] the test drives: push events with [push], flip [connected].
class FakeRealtime implements Realtime {
  FakeRealtime({bool connected = true})
    : _connected = connected; // ignore: prefer_initializing_formals

  final _events = StreamController<RealtimeEvent>.broadcast();
  final _connection = StreamController<bool>.broadcast();
  final joined = <String>{};
  final sent = <Map<String, Object?>>[];

  /// Whether `driver:location` is accepted; false makes the app fall back to REST.
  bool acceptLocations = true;
  bool _connected;

  void push(RealtimeEvent event) => _events.add(event);

  set connected(bool value) {
    _connected = value;
    _connection.add(value);
  }

  @override
  bool get isConnected => _connected;

  @override
  Stream<bool> get connection => _connection.stream;

  @override
  Stream<RealtimeEvent> get events => _events.stream;

  @override
  Future<bool> joinDelivery(String deliveryId) async {
    joined.add(deliveryId);
    return _connected;
  }

  @override
  void leaveDelivery(String deliveryId) => joined.remove(deliveryId);

  @override
  Future<bool> sendLocation(Map<String, Object?> fix) async {
    if (!_connected || !acceptLocations) return false;
    sent.add(fix);
    return true;
  }

  @override
  void dispose() {}
}

/// The phone's GPS for tests: set [current], answer [request] with [onRequest], and emit
/// fixes with [emit].
class FakeLocationSource implements LocationSource {
  FakeLocationSource({this.current = LocationAccess.granted});

  LocationAccess current;
  LocationAccess onRequest = LocationAccess.granted;
  int requests = 0;
  int settingsOpened = 0;
  int listeners = 0;
  final _fixes = StreamController<LocationFix>.broadcast(onListen: () {});

  void emit(LatLng point, {DateTime? at}) => _fixes.add(
    LocationFix(point: point, at: at ?? DateTime.now(), accuracy: 5, speed: 4),
  );

  @override
  Future<LocationAccess> access() async => current;

  @override
  Future<LocationAccess> request() async {
    requests++;
    return current = onRequest;
  }

  /// Whether anything is subscribed to the GPS right now.
  bool get listening => _fixes.hasListener;

  @override
  Stream<LocationFix> watch() {
    listeners++;
    return _fixes.stream;
  }

  @override
  Future<void> openAppSettings() async => settingsOpened++;

  @override
  Future<void> openLocationSettings() async => settingsOpened++;
}
