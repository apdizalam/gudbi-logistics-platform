import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gaarsi/features/auth/domain/auth_models.dart';
import 'package:gaarsi/features/new_delivery/data/new_delivery_repository.dart';
import 'package:latlong2/latlong.dart';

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
  test(
    'companies: GET /companies/available, optionally near a point',
    () async {
      final seen = <RequestOptions>[];
      final repo = NewDeliveryRepository(
        _fakeDio(200, {
          'companies': [
            {'id': 'c-1', 'name': 'Borama Express', 'serviceArea': 'Hargeisa'},
          ],
        }, seen),
      );

      final all = await repo.companies('tok');
      expect(seen.last.path, '/api/v1/companies/available');
      expect(seen.last.queryParameters, isEmpty);
      expect(seen.last.headers['Authorization'], 'Bearer tok');
      expect(all.single.name, 'Borama Express');
      expect(all.single.area, 'Hargeisa');

      await repo.companies('tok', near: const LatLng(9.5, 44.1));
      expect(seen.last.queryParameters, {'lat': 9.5, 'lng': 44.1});
    },
  );

  test('places: GET /me/places', () async {
    final seen = <RequestOptions>[];
    final repo = NewDeliveryRepository(
      _fakeDio(200, {
        'places': [
          {
            'id': 'p-1',
            'label': 'Home',
            'lat': 9.5571,
            'lng': 44,
            'landmark': 'Next to the mosque',
          },
        ],
      }, seen),
    );
    final places = await repo.places('tok');
    expect(seen.single.path, '/api/v1/me/places');
    expect(places.single.point, const LatLng(9.5571, 44));
    expect(places.single.landmark, 'Next to the mosque');
  });

  test('savePlace: POST /me/places with label, point and landmark', () async {
    final seen = <RequestOptions>[];
    final repo = NewDeliveryRepository(
      _fakeDio(201, {
        'place': {'id': 'p-9', 'label': 'Shop', 'lat': 9.56, 'lng': 44.07},
      }, seen),
    );
    final saved = await repo.savePlace(
      'tok',
      label: 'Shop',
      point: const LatLng(9.56, 44.07),
      landmark: 'Green door',
    );
    expect(seen.single.method, 'POST');
    expect(seen.single.path, '/api/v1/me/places');
    expect(seen.single.data, {
      'label': 'Shop',
      'lat': 9.56,
      'lng': 44.07,
      'landmark': 'Green door',
    });
    expect(saved.id, 'p-9');

    await repo.savePlace('tok', label: 'Home', point: const LatLng(1, 2));
    expect(
      (seen.last.data as Map).containsKey('landmark'),
      isFalse,
      reason: 'no landmark is left out, not sent empty',
    );
  });

  test('malformed bodies and backend errors', () async {
    final bad = NewDeliveryRepository(_fakeDio(200, {'items': []}, []));
    await expectLater(bad.companies('tok'), throwsFormatException);
    await expectLater(bad.places('tok'), throwsFormatException);
    await expectLater(
      bad.savePlace('tok', label: 'x', point: const LatLng(0, 0)),
      throwsFormatException,
    );

    final denied = NewDeliveryRepository(
      _fakeDio(422, {
        'error': {'code': 'VALIDATION_ERROR', 'message': 'label'},
      }, []),
    );
    await expectLater(
      denied.savePlace('tok', label: '', point: const LatLng(0, 0)),
      throwsA(
        isA<ApiException>().having((e) => e.code, 'code', 'VALIDATION_ERROR'),
      ),
    );
  });
}
