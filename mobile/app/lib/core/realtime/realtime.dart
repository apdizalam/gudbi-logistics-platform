import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../features/auth/application/auth_controller.dart';
import '../config/env.dart';
import 'driver_position.dart';
import 'socket_realtime.dart';

export 'driver_position.dart';

/// What the real-time connection delivers.
sealed class RealtimeEvent {
  const RealtimeEvent();
}

/// `delivery:status`: a delivery the user follows or owns changed.
class DeliveryStatusChanged extends RealtimeEvent {
  const DeliveryStatusChanged(this.deliveryId, this.status);
  final String deliveryId;
  final String status;
}

/// `delivery:location`: the driver of a followed delivery moved.
class DeliveryLocationChanged extends RealtimeEvent {
  const DeliveryLocationChanged(this.deliveryId, this.position);
  final String deliveryId;
  final DriverPosition position;
}

/// The connection came back after a drop. Anything may have changed meanwhile, so listeners
/// reload from REST, the source of truth (NFR-04).
class RealtimeReconnected extends RealtimeEvent {
  const RealtimeReconnected();
}

/// The Socket.IO connection (SEC-08: authenticated with the access token). Rooms joined
/// with [joinDelivery] are joined again after every reconnect.
abstract class Realtime {
  Stream<RealtimeEvent> get events;

  /// Whether the socket is connected now, and its changes.
  bool get isConnected;
  Stream<bool> get connection;

  /// Follows a delivery; false when the server refused or the socket is down.
  Future<bool> joinDelivery(String deliveryId);
  void leaveDelivery(String deliveryId);

  /// Sends a driver's position (`driver:location`); false when it was not accepted, so the
  /// caller can fall back to REST.
  Future<bool> sendLocation(Map<String, Object?> fix);

  void dispose();
}

/// The signed-in user's connection, or null when signed out. A new access token opens a
/// new connection.
final realtimeProvider = Provider<Realtime?>((ref) {
  final token = ref.watch(
    authControllerProvider.select((a) => a is SignedIn ? a.accessToken : null),
  );
  if (token == null) return null;
  final realtime = SocketRealtime(Env.apiBaseUrl, token);
  ref.onDispose(realtime.dispose);
  return realtime;
});

/// Whether live updates are flowing; false when there is no connection.
final realtimeConnectedProvider = StreamProvider<bool>((ref) {
  final realtime = ref.watch(realtimeProvider);
  if (realtime == null) return Stream.value(false);
  final controller = StreamController<bool>();
  controller.add(realtime.isConnected);
  final sub = realtime.connection.listen(controller.add);
  ref.onDispose(() {
    sub.cancel();
    controller.close();
  });
  return controller.stream;
});
