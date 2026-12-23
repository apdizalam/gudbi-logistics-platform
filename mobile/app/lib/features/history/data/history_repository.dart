import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/design/widgets/status_pill.dart';
import '../../../core/network/api_client.dart';
import '../../../core/network/api_errors.dart';
import '../../auth/domain/auth_models.dart';
import '../../deliveries/domain/delivery.dart';

/// Whose history: the customer's own requests or the driver's assigned jobs.
enum HistoryRole { customer, driver }

/// One page of a history list and the cursor for the next, null on the last page.
class DeliveryPage {
  const DeliveryPage(this.items, this.nextCursor);

  final List<Delivery> items;
  final String? nextCursor;
}

/// Paginated delivery history (FR-CUS-05, FR-DRV-09) with doc 12's conventions:
/// `?limit=20&cursor=...&status=...` answered with `{ data, nextCursor }`.
class HistoryRepository {
  HistoryRepository(this._dio);

  final Dio _dio;

  static const pageSize = 20;

  /// Customers: `GET /deliveries/mine`, also searchable with `q`. Drivers:
  /// `GET /driver/deliveries?scope=history`. Throws [ApiException].
  Future<DeliveryPage> page(
    String accessToken,
    HistoryRole role, {
    DeliveryStatus? status,
    String search = '',
    String? cursor,
  }) async {
    final q = search.trim();
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        role == HistoryRole.customer
            ? '/api/v1/deliveries/mine'
            : '/api/v1/driver/deliveries',
        queryParameters: {
          if (role == HistoryRole.driver) 'scope': 'history',
          'limit': pageSize,
          'cursor': ?cursor,
          'status': ?status?.apiValue,
          if (role == HistoryRole.customer && q.isNotEmpty) 'q': q,
        },
        options: bearer(accessToken),
      );
      return pageFrom(res.data);
    } on DioException catch (e) {
      throw apiExceptionFrom(e);
    }
  }
}

/// Reads `{ data, nextCursor }`; also accepts the older `{ deliveries }` list shape.
DeliveryPage pageFrom(Map<String, dynamic>? body) {
  final items = body?['data'] ?? body?['deliveries'];
  if (items is! List) throw const FormatException('No deliveries list');
  final next = body?['nextCursor'];
  return DeliveryPage([
    for (final item in items) Delivery.fromJson(item as Map<String, dynamic>),
  ], next is String && next.isNotEmpty ? next : null);
}

final historyRepositoryProvider = Provider<HistoryRepository>(
  (ref) => HistoryRepository(ref.watch(dioProvider)),
);
