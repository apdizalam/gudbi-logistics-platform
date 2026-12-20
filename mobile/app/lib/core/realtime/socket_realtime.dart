import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:socket_io_client/socket_io_client.dart' as io;

import 'realtime.dart';

/// [Realtime] over Socket.IO. Reconnects by itself with growing delays; the server closes
/// the socket when the access token expires, and a refreshed token opens a new one.
class SocketRealtime implements Realtime {
  SocketRealtime(String baseUrl, String accessToken)
    : _socket = openSocket(baseUrl, accessToken) {
    _socket
      ..onConnect((_) {
        final again = _wasConnected;
        _wasConnected = true;
        _setConnected(true);
        for (final id in _rooms) {
          _socket.emitWithAck('join:delivery', {'deliveryId': id}, ack: (_) {});
        }
        if (again) _events.add(const RealtimeReconnected());
      })
      ..onDisconnect((_) => _setConnected(false))
      ..onConnectError((_) => _setConnected(false))
      ..on('delivery:status', (data) {
        if (data is Map && data['deliveryId'] is String) {
          _events.add(
            DeliveryStatusChanged(
              data['deliveryId'] as String,
              '${data['status']}',
            ),
          );
        }
      })
      ..on('delivery:location', (data) {
        final position = DriverPosition.fromJson(data);
        if (data is Map && data['deliveryId'] is String && position != null) {
          _events.add(
            DeliveryLocationChanged(data['deliveryId'] as String, position),
          );
        }
      })
      ..connect();
  }

  final io.Socket _socket;
  final _events = StreamController<RealtimeEvent>.broadcast();
  final _connection = StreamController<bool>.broadcast();
  final _rooms = <String>{};
  bool _connected = false;
  bool _wasConnected = false;

  void _setConnected(bool value) {
    if (value == _connected) return;
    _connected = value;
    _connection.add(value);
  }

  Future<Map<Object?, Object?>?> _ask(String event, Object payload) {
    if (!_connected) return Future.value();
    final done = Completer<Map<Object?, Object?>?>();
    _socket.emitWithAck(
      event,
      payload,
      ack: (Object? data) {
        if (!done.isCompleted) done.complete(data is Map ? data : null);
      },
    );
    return done.future.timeout(
      const Duration(seconds: 5),
      onTimeout: () => null,
    );
  }

  @override
  Stream<RealtimeEvent> get events => _events.stream;

  @override
  bool get isConnected => _connected;

  @override
  Stream<bool> get connection => _connection.stream;

  @override
  Future<bool> joinDelivery(String deliveryId) async {
    _rooms.add(deliveryId);
    final res = await _ask('join:delivery', {'deliveryId': deliveryId});
    return res?['ok'] == true;
  }

  @override
  void leaveDelivery(String deliveryId) {
    if (!_rooms.remove(deliveryId) || !_connected) return;
    _socket.emitWithAck('leave:delivery', {
      'deliveryId': deliveryId,
    }, ack: (_) {});
  }

  @override
  Future<bool> sendLocation(Map<String, Object?> fix) async {
    final res = await _ask('driver:location', fix);
    return res?['ok'] == true;
  }

  @override
  void dispose() {
    _socket
      ..clearListeners()
      ..dispose();
    _events.close();
    _connection.close();
  }
}

/// A socket for [accessToken], not yet connected. Always a new connection: socket_io_client
/// otherwise hands back its cached socket for the same server, still holding the token it
/// was first opened with, so after a token refresh the server would refuse every retry.
@visibleForTesting
io.Socket openSocket(String baseUrl, String accessToken) => io.io(
  baseUrl,
  io.OptionBuilder()
      .setTransports(['websocket'])
      .setAuth({'token': accessToken})
      .disableAutoConnect()
      .enableForceNew()
      .enableReconnection()
      .setReconnectionDelay(1000)
      .setReconnectionDelayMax(10000)
      .build(),
);
