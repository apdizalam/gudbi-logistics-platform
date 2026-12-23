import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';

import '../../../core/design/widgets/status_pill.dart';
import '../../auth/application/auth_controller.dart';
import '../../driver/application/driver_dashboard.dart';
import '../../driver/data/driver_repository.dart';
import '../data/deliveries_repository.dart';
import '../domain/delivery.dart';
import 'my_deliveries.dart';

/// How often an open delivery reloads while it is still moving. Real-time pushes make it
/// sooner; this is the fallback when the connection drops (NFR-04).
const detailRefreshEvery = Duration(seconds: 15);

String _token(Ref ref) {
  final auth = ref.watch(authControllerProvider);
  if (auth is! SignedIn) throw StateError('Not signed in');
  return auth.accessToken;
}

/// One delivery, reloaded every [detailRefreshEvery] while it is active and on screen.
final deliveryDetailProvider = FutureProvider.autoDispose
    .family<Delivery, String>((ref, id) async {
      final token = _token(ref);
      final delivery = await ref
          .watch(deliveriesRepositoryProvider)
          .get(token, id);
      // A rebuild may have replaced this one while the request was in flight: arm the
      // refresh only on a live provider, and never fire it on a disposed one.
      if (delivery.isActive && ref.mounted) {
        final timer = Timer(detailRefreshEvery, () {
          if (ref.mounted) ref.invalidateSelf();
        });
        ref.onDispose(timer.cancel);
      }
      return delivery;
    }, retry: (_, _) => null);

/// The delivery's timeline, oldest first. Reloads whenever the delivery does.
final deliveryEventsProvider = FutureProvider.autoDispose
    .family<List<DeliveryEvent>, String>((ref, id) async {
      final token = _token(ref);
      // Rebuild with the delivery, so a new status brings its event.
      await ref.watch(deliveryDetailProvider(id).future);
      return ref.watch(deliveriesRepositoryProvider).events(token, id);
    }, retry: (_, _) => null);

/// What customers and drivers do to a delivery. Each call reloads the delivery and the
/// lists it appears in; errors are [ApiException]s for the screen to explain.
class DeliveryActions {
  DeliveryActions(this._ref);

  final Ref _ref;

  String get _token {
    final auth = _ref.read(authControllerProvider);
    if (auth is! SignedIn) throw StateError('Not signed in');
    return auth.accessToken;
  }

  void _reload(String id) {
    _ref.invalidate(deliveryDetailProvider(id));
    _ref.invalidate(myDeliveriesProvider);
    _ref.invalidate(driverJobsProvider);
  }

  Future<T> _then<T>(String id, Future<T> Function() run) async {
    try {
      return await run();
    } finally {
      _reload(id);
    }
  }

  Future<void> cancel(String id) => _then(
    id,
    () => _ref.read(deliveriesRepositoryProvider).cancel(_token, id),
  );

  Future<void> accept(String id) =>
      _then(id, () => _ref.read(driverRepositoryProvider).accept(_token, id));

  Future<void> decline(String id) =>
      _then(id, () => _ref.read(driverRepositoryProvider).decline(_token, id));

  Future<void> setStatus(
    String id,
    DeliveryStatus status, {
    String? reason,
    String? receivedBy,
    LatLng? location,
  }) => _then(
    id,
    () => _ref
        .read(driverRepositoryProvider)
        .updateStatus(
          _token,
          id,
          status: status,
          reason: reason,
          receivedBy: receivedBy,
          location: location,
        ),
  );
}

final deliveryActionsProvider = Provider<DeliveryActions>(DeliveryActions.new);
