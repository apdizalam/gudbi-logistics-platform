import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gaarsi/features/auth/domain/auth_models.dart';
import 'package:gaarsi/features/driver/data/driver_repository.dart';

/// Dio that answers every request itself with [status] and [body]; [seen] records requests.
Dio _fakeDio(int status, Object? body, List<RequestOptions> seen) {
  final dio = Dio(BaseOptions(baseUrl: 'http://test'));
  dio.interceptors.add(
    InterceptorsWrapper(
      onRequest: (options, handler) {
        seen.add(options);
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

void main() {
  test('jobs reads /api/v1/driver/deliveries with the access token', () async {
    final seen = <RequestOptions>[];
    final repo = DriverRepository(
      _fakeDio(200, {
        'deliveries': [
          {
            'id': 'd1',
            'trackingCode': 'GA-1',
            'status': 'ACCEPTED',
            'pickupText': 'Jigjiga Yar',
            'dropoffText': 'Masalaha',
            'createdAt': '2026-12-17T08:00:00Z',
          },
        ],
      }, seen),
    );
    final jobs = await repo.jobs('tok');
    expect(seen.single.method, 'GET');
    expect(seen.single.path, '/api/v1/driver/deliveries');
    expect(seen.single.headers['Authorization'], 'Bearer tok');
    expect(jobs.single.trackingCode, 'GA-1');
  });

  for (final online in [true, false]) {
    test(
      'setOnline($online) sends PATCH /api/v1/driver/availability',
      () async {
        final seen = <RequestOptions>[];
        final value = online ? 'ONLINE' : 'OFFLINE';
        final repo = DriverRepository(
          _fakeDio(200, {'availability': value}, seen),
        );
        expect(await repo.setOnline('tok', online), online);
        expect(seen.single.method, 'PATCH');
        expect(seen.single.path, '/api/v1/driver/availability');
        expect(seen.single.data, {'availability': value});
        expect(seen.single.headers['Authorization'], 'Bearer tok');
      },
    );
  }

  test('setOnline rejects a response without the availability', () async {
    final repo = DriverRepository(_fakeDio(200, {'ok': true}, []));
    await expectLater(repo.setOnline('tok', true), throwsFormatException);
  });

  test('backend errors keep their code', () async {
    final repo = DriverRepository(
      _fakeDio(403, {
        'error': {'code': 'COMPANY_SUSPENDED', 'message': 'suspended'},
      }, []),
    );
    await expectLater(
      repo.setOnline('tok', true),
      throwsA(
        isA<ApiException>().having((e) => e.code, 'code', 'COMPANY_SUSPENDED'),
      ),
    );
    await expectLater(
      repo.jobs('tok'),
      throwsA(
        isA<ApiException>().having((e) => e.statusCode, 'statusCode', 403),
      ),
    );
  });
  test('profile reads GET /api/v1/driver/me', () async {
    final seen = <RequestOptions>[];
    final repo = DriverRepository(
      _fakeDio(200, {
        'driver': {'vehicleType': 'Motorbike', 'plateNumber': 'SL-1'},
      }, seen),
    );
    final p = await repo.profile('tok');
    expect(seen.single.method, 'GET');
    expect(seen.single.path, '/api/v1/driver/me');
    expect(seen.single.headers['Authorization'], 'Bearer tok');
    expect(p.vehicleType, 'Motorbike');
    expect(p.plateNumber, 'SL-1');
  });

  test('updateVehicle sends PATCH /api/v1/driver/me', () async {
    final seen = <RequestOptions>[];
    final repo = DriverRepository(
      _fakeDio(200, {
        'driver': {'vehicleType': 'Probox', 'plateNumber': null},
      }, seen),
    );
    final p = await repo.updateVehicle('tok', vehicleType: 'Probox');
    expect(seen.single.method, 'PATCH');
    expect(seen.single.path, '/api/v1/driver/me');
    expect(seen.single.data, {'vehicleType': 'Probox', 'plateNumber': null});
    expect(p.plateNumber, isNull);
  });

  test('profile errors keep their code', () async {
    final repo = DriverRepository(
      _fakeDio(400, {
        'error': {'code': 'VALIDATION_ERROR', 'message': 'bad'},
      }, []),
    );
    await expectLater(
      repo.updateVehicle('tok', vehicleType: 'x'),
      throwsA(
        isA<ApiException>().having((e) => e.code, 'code', 'VALIDATION_ERROR'),
      ),
    );
  });
}
