import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gaarsi/core/design/widgets/status_pill.dart';
import 'package:gaarsi/features/auth/domain/auth_models.dart';
import 'package:gaarsi/features/deliveries/data/deliveries_repository.dart';
import 'package:gaarsi/features/deliveries/domain/delivery.dart';

/// Dio that answers every request itself; [seen] records the requests.
Dio _fakeDio(
  int status,
  Object? body, {
  List<RequestOptions>? seen,
  bool offline = false,
}) {
  final dio = Dio(BaseOptions(baseUrl: 'http://test'));
  dio.interceptors.add(
    InterceptorsWrapper(
      onRequest: (options, handler) {
        seen?.add(options);
        if (offline) {
          return handler.reject(
            DioException.connectionError(
              requestOptions: options,
              reason: 'offline',
            ),
          );
        }
        final res = Response(
          requestOptions: options,
          statusCode: status,
          data: body,
        );
        if (status >= 400) {
          return handler.reject(
            DioException.badResponse(
              statusCode: status,
              requestOptions: options,
              response: res,
            ),
          );
        }
        handler.resolve(res);
      },
    ),
  );
  return dio;
}

Map<String, Object?> _json(String id, String status, String createdAt) => {
  'id': id,
  'trackingCode': 'GA-$id',
  'status': status,
  'pickupText': 'Jigjiga Yar',
  'dropoffText': 'Masalaha',
  'createdAt': createdAt,
  'company': {'name': 'Borama Express'},
  'recipientName': 'Hodan',
  'feeAmount': '12.50',
  'currency': 'USD',
};

void main() {
  test('reads /api/v1/deliveries/mine with the access token', () async {
    final seen = <RequestOptions>[];
    final repo = DeliveriesRepository(
      _fakeDio(200, {
        'deliveries': [
          _json('a', 'DELIVERED', '2026-11-30T10:00:00Z'),
          _json('b', 'IN_TRANSIT', '2026-12-02T10:00:00Z'),
        ],
      }, seen: seen),
    );
    final list = await repo.mine('token-123');

    expect(seen.single.path, '/api/v1/deliveries/mine');
    expect(seen.single.headers['Authorization'], 'Bearer token-123');
    expect(list.map((d) => d.id), ['a', 'b']);
    final b = list.last;
    expect(b.status, DeliveryStatus.inTransit);
    expect(b.trackingCode, 'GA-b');
    expect(b.companyName, 'Borama Express');
    expect(b.feeAmount, 12.5);
    expect(b.isActive, isTrue);
    expect(list.first.isActive, isFalse);
  });

  test('a backend error becomes an ApiException with its code', () async {
    final repo = DeliveriesRepository(
      _fakeDio(401, {
        'error': {'code': 'UNAUTHENTICATED', 'message': 'expired'},
      }),
    );
    await expectLater(
      repo.mine('t'),
      throwsA(
        isA<ApiException>()
            .having((e) => e.code, 'code', 'UNAUTHENTICATED')
            .having((e) => e.isUnauthenticated, 'isUnauthenticated', true),
      ),
    );
  });

  test('a response without the error shape is a generic error', () async {
    final repo = DeliveriesRepository(_fakeDio(502, '<html>bad gateway'));
    await expectLater(
      repo.mine('t'),
      throwsA(isA<ApiException>().having((e) => e.code, 'code', 'ERROR')),
    );
  });

  test('no connection is a NETWORK error', () async {
    final repo = DeliveriesRepository(_fakeDio(0, null, offline: true));
    await expectLater(
      repo.mine('t'),
      throwsA(isA<ApiException>().having((e) => e.code, 'code', 'NETWORK')),
    );
  });

  test('a malformed body is rejected', () async {
    final repo = DeliveriesRepository(_fakeDio(200, {'items': []}));
    await expectLater(repo.mine('t'), throwsFormatException);
  });

  test('only delivered, failed and cancelled are finished', () {
    final finished = {
      DeliveryStatus.delivered,
      DeliveryStatus.failed,
      DeliveryStatus.cancelled,
    };
    for (final s in DeliveryStatus.values) {
      expect(s.isActive, !finished.contains(s), reason: s.name);
    }
  });
}
