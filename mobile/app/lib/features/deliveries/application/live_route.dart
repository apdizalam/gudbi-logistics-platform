import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../auth/application/auth_controller.dart';
import '../data/deliveries_repository.dart';
import '../domain/delivery_route.dart';
import 'live_tracking.dart';

/// At most one estimate request per this interval, however often positions arrive. The
/// server reuses its road route between positions and recomputes it only when the driver
/// leaves it, so nothing is routed per position, let alone per animation frame.
const routeRefreshMin = Duration(seconds: 5);

/// Without new positions, the estimate is still refreshed this often so an old position is
/// reported as old.
const routeHeartbeat = Duration(seconds: 30);

/// The latest estimate and whether the last attempt to refresh it failed.
class LiveRouteState {
  const LiveRouteState({this.route, this.failed = false});

  /// Null until the first answer.
  final DeliveryRoute? route;

  /// The last refresh failed (network); [route] is the previous answer.
  final bool failed;
}

/// FR-CUS-04: the road route, remaining distance and arrival estimate for a delivery on
/// screen, refreshed when the driver's position changes. Answers that arrive after a newer
/// request was sent are ignored.
class LiveRoute extends Notifier<LiveRouteState> {
  LiveRoute(this.id, {this.clock = DateTime.now});

  final String id;
  final DateTime Function() clock;

  void Function()? _request;

  /// Asks for a new estimate now (within [routeRefreshMin]): the delivery changed leg.
  void refresh() => _request?.call();

  @override
  LiveRouteState build() {
    final token = ref.watch(
      authControllerProvider.select(
        (a) => a is SignedIn ? a.accessToken : null,
      ),
    );
    if (token == null) return const LiveRouteState();
    final repo = ref.watch(deliveriesRepositoryProvider);

    var sent = 0;
    DateTime? lastSent;
    Timer? waiting;
    var disposed = false;

    Future<void> fetch() async {
      if (disposed) return;
      final ticket = ++sent;
      lastSent = clock();
      try {
        final route = await repo.route(token, id);
        if (disposed || ticket != sent) return; // a newer request is on its way
        state = LiveRouteState(route: route);
      } catch (_) {
        if (disposed || ticket != sent) return;
        state = LiveRouteState(route: state.route, failed: true);
      }
    }

    void request() {
      if (disposed || waiting != null) return;
      final since = lastSent == null
          ? routeRefreshMin
          : clock().difference(lastSent!);
      if (since >= routeRefreshMin) {
        unawaited(fetch());
      } else {
        waiting = Timer(routeRefreshMin - since, () {
          waiting = null;
          unawaited(fetch());
        });
      }
    }

    _request = request;
    ref.listen(liveTrackingProvider(id), (previous, next) {
      if (next != null && next.isNewerThan(previous)) request();
    });
    final heartbeat = Timer.periodic(routeHeartbeat, (_) => request());
    ref.onDispose(() {
      disposed = true;
      _request = null;
      heartbeat.cancel();
      waiting?.cancel();
    });
    Future.microtask(request);
    return const LiveRouteState();
  }
}

final liveRouteProvider = NotifierProvider.autoDispose
    .family<LiveRoute, LiveRouteState, String>(LiveRoute.new);
