import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gudbi/features/health/data/health_repository.dart';

/// Dio that answers every request with [body] instead of using the network.
Dio _fakeDio(Object? body) {
  final dio = Dio(BaseOptions(baseUrl: 'http://test'));
  dio.interceptors.add(
    InterceptorsWrapper(
      onRequest: (options, handler) => handler.resolve(
        Response(requestOptions: options, statusCode: 200, data: body),
      ),
    ),
  );
  return dio;
}

void main() {
  test('parses a healthy /health response', () async {
    final repo = HealthRepository(
      _fakeDio({'status': 'ok', 'version': '0.1.0', 'uptimeSeconds': 3}),
    );
    final status = await repo.fetch();
    expect(status.isOk, isTrue);
    expect(status.version, '0.1.0');
  });

  test('rejects a malformed /health response', () async {
    final repo = HealthRepository(_fakeDio({'status': 'ok'}));
    expect(repo.fetch(), throwsFormatException);
  });
}
