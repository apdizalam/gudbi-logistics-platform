import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/realtime/realtime.dart';
import '../../auth/application/auth_controller.dart';
import '../../driver/application/driver_dashboard.dart';
import '../data/deliveries_repository.dart';
import 'delivery_detail.dart';
import 'my_deliveries.dart';

/// How often the driver's position is fetched over REST while the live connection is down
/// (NFR-04). Connected, positions arrive within a second or two (PERF-02).
const livePollEvery = Duration(seconds: 10);

/// While the live connection is down, the delivery itself (its status) is reloaded every
/// this many position polls.
const statusPollEveryTicks = 3;

/// FR-CUS-04: the driver's latest position for a delivery on screen. Follows the delivery's
/// room while watched; falls back to polling when the socket is down; reloads after a
/// reconnect. Null until the first position, and outside the active statuses (PRV-02).
class LiveTracking extends Notifier<DriverPosition?> {
  LiveTracking(this.id);

  final String id;

  @override
  DriverPosition? build() {
    final token = ref.watch(
      authControllerProvider.select(
        (a) => a is SignedIn ? a.accessToken : null,
      ),
    );
    if (token == null) return null;
    final realtime = ref.watch(realtimeProvider);
    final repo = ref.watch(deliveriesRepositoryProvider);

    Future<void> load() async {
      try {
        final position = await repo.location(token, id);
        if (!ref.mounted) return;
        // The REST answer may be older than a position pushed meanwhile. A null answer
        // means the delivery is no longer shared (PRV-02): the position goes.
        if (position == null && state != null) {
          // Sharing ended: the delivery was most likely delivered, failed or cancelled.
          ref.invalidate(deliveryDetailProvider(id));
        }
        if (position == null || position.isNewerThan(state)) state = position;
      } catch (_) {
        // Keep the last position; the next poll or push tries again.
      }
    }

    if (realtime != null) {
      unawaited(realtime.joinDelivery(id));
      final sub = realtime.events.listen((event) {
        switch (event) {
          case DeliveryLocationChanged(:final deliveryId, :final position)
              when deliveryId == id && position.isNewerThan(state):
            state = position;
          case RealtimeReconnected():
            unawaited(load());
          default:
            break;
        }
      });
      ref.onDispose(() {
        sub.cancel();
        realtime.leaveDelivery(id);
      });
    }
    var ticks = 0;
    final poll = Timer.periodic(livePollEvery, (_) {
      if (realtime != null && realtime.isConnected) return;
      unawaited(load());
      // Without the socket no status change is pushed either: check the delivery too.
      if (++ticks % statusPollEveryTicks == 0) {
        ref.invalidate(deliveryDetailProvider(id));
      }
    });
    ref.onDispose(poll.cancel);
    Future.microtask(load);
    return null;
  }
}

final liveTrackingProvider = NotifierProvider.autoDispose
    .family<LiveTracking, DriverPosition?, String>(LiveTracking.new);

/// Keeps the user's lists and open deliveries current from real-time pushes: a status
/// change reloads that delivery and the lists; a reconnect reloads everything (NFR-04).
/// Watched by the customer and driver shells.
final realtimeSyncProvider = Provider<void>((ref) {
  final realtime = ref.watch(realtimeProvider);
  if (realtime == null) return;
  final sub = realtime.events.listen((event) {
    switch (event) {
      case DeliveryStatusChanged(:final deliveryId):
        ref.invalidate(deliveryDetailProvider(deliveryId));
        ref.invalidate(myDeliveriesProvider);
        ref.invalidate(driverJobsProvider);
      case RealtimeReconnected():
        ref.invalidate(deliveryDetailProvider);
        ref.invalidate(myDeliveriesProvider);
        ref.invalidate(driverJobsProvider);
      case DeliveryLocationChanged():
        break;
    }
  });
  ref.onDispose(sub.cancel);
});
