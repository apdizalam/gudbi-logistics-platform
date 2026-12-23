import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';

import '../../../core/network/api_client.dart';
import '../../../core/realtime/driver_position.dart';
import '../../../core/network/api_errors.dart';
import '../../auth/domain/auth_models.dart';
import '../domain/delivery.dart';
import '../domain/delivery_route.dart';

/// The delivery endpoints shared by customers and drivers (doc 12, "Deliveries"). Every
/// method throws [ApiException] on a backend or network error.
class DeliveriesRepository {
  DeliveriesRepository(this._dio);

  final Dio _dio;

  Future<T> _call<T>(Future<T> Function() run) async {
    try {
      return await run();
    } on DioException catch (e) {
      throw apiExceptionFrom(e);
    }
  }

  /// The customer's newest deliveries (one page of 50).
  Future<List<Delivery>> mine(String accessToken) => _call(() async {
    final res = await _dio.get<Map<String, dynamic>>(
      '/api/v1/deliveries/mine',
      queryParameters: {'limit': 50},
      options: bearer(accessToken),
    );
    return deliveriesFrom(res.data);
  });

  Future<Delivery> get(String accessToken, String id) => _call(() async {
    final res = await _dio.get<Map<String, dynamic>>(
      '/api/v1/deliveries/$id',
      options: bearer(accessToken),
    );
    return deliveryFrom(res.data);
  });

  /// The timeline, oldest first.
  Future<List<DeliveryEvent>> events(String accessToken, String id) =>
      _call(() async {
        final res = await _dio.get<Map<String, dynamic>>(
          '/api/v1/deliveries/$id/events',
          options: bearer(accessToken),
        );
        final items = res.data?['data'];
        if (items is! List) throw const FormatException('No events list');
        return [
          for (final e in items)
            DeliveryEvent.fromJson(e as Map<String, dynamic>),
        ];
      });

  /// FR-CUS-02: the fee before sending.
  Future<Quote> quote(
    String accessToken, {
    required String companyId,
    required LatLng pickup,
    required LatLng dropoff,
  }) => _call(() async {
    final res = await _dio.post<Map<String, dynamic>>(
      '/api/v1/deliveries/quote',
      data: {
        'companyId': companyId,
        'pickup': {'lat': pickup.latitude, 'lng': pickup.longitude},
        'dropoff': {'lat': dropoff.latitude, 'lng': dropoff.longitude},
      },
      options: bearer(accessToken),
    );
    final body = res.data;
    if (body == null) throw const FormatException('No quote');
    return Quote.fromJson(body);
  });

  /// FR-CUS-01: sends the request. [idempotencyKey] makes a retry return the same delivery.
  Future<Delivery> create(
    String accessToken,
    Map<String, dynamic> body, {
    required String idempotencyKey,
  }) => _call(() async {
    final res = await _dio.post<Map<String, dynamic>>(
      '/api/v1/deliveries',
      data: body,
      options: Options(
        headers: {
          'Authorization': 'Bearer $accessToken',
          'Idempotency-Key': idempotencyKey,
        },
      ),
    );
    return deliveryFrom(res.data);
  });

  /// BR-06: before pickup only.
  Future<Delivery> cancel(String accessToken, String id, {String? reason}) =>
      _call(() async {
        final res = await _dio.post<Map<String, dynamic>>(
          '/api/v1/deliveries/$id/cancel',
          data: {'reason': ?reason},
          options: bearer(accessToken),
        );
        return deliveryFrom(res.data);
      });

  /// FR-CUS-04: the driver's latest position; null outside the active statuses (PRV-02)
  /// or before the first fix.
  Future<DriverPosition?> location(String accessToken, String id) =>
      _call(() async {
        final res = await _dio.get<Map<String, dynamic>>(
          '/api/v1/deliveries/$id/location',
          options: bearer(accessToken),
        );
        return DriverPosition.fromJson(res.data?['location']);
      });

  /// FR-CUS-04: the road route, remaining distance and arrival estimate from the driver's
  /// latest position, worked out on the server. Null when the answer cannot be read.
  Future<DeliveryRoute?> route(String accessToken, String id) =>
      _call(() async {
        final res = await _dio.get<Map<String, dynamic>>(
          '/api/v1/deliveries/$id/route',
          options: bearer(accessToken)
              .copyWith(receiveTimeout: const Duration(seconds: 10)),
        );
        return DeliveryRoute.fromJson(res.data?['route']);
      });
}

/// The `delivery` of a response body.
Delivery deliveryFrom(Map<String, dynamic>? body) {
  final d = body?['delivery'];
  if (d is! Map<String, dynamic>) throw const FormatException('No delivery');
  return Delivery.fromJson(d);
}

/// The list of a response body: `{ data }`, or the older `{ deliveries }`.
List<Delivery> deliveriesFrom(Map<String, dynamic>? body) {
  final items = body?['data'] ?? body?['deliveries'];
  if (items is! List) throw const FormatException('No deliveries list');
  return [
    for (final item in items) Delivery.fromJson(item as Map<String, dynamic>),
  ];
}

final deliveriesRepositoryProvider = Provider<DeliveriesRepository>(
  (ref) => DeliveriesRepository(ref.watch(dioProvider)),
);
