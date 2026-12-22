import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gudbi/core/network/api_client.dart';

DioException refused(int status, {String? token}) {
  final request = RequestOptions(
    path: '/api/v1/deliveries/x/location',
    headers: {'Authorization': ?token},
  );
  return DioException(
    requestOptions: request,
    response: Response(requestOptions: request, statusCode: status),
  );
}

void main() {
  test('only a 401 on a request with an access token means the session '
      'expired', () {
    expect(isExpiredSession(refused(401, token: 'Bearer a')), isTrue);
    // A wrong password at sign-in carries no token.
    expect(isExpiredSession(refused(401)), isFalse);
    expect(isExpiredSession(refused(403, token: 'Bearer a')), isFalse);
    expect(isExpiredSession(refused(500, token: 'Bearer a')), isFalse);
  });
}
