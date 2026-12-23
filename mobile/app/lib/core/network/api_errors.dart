import 'package:dio/dio.dart';

import '../../features/auth/domain/auth_models.dart';

/// Turns a Dio failure into an [ApiException]: the backend's `{ error: { code, message } }`
/// when it sent one, a generic `ERROR` for any other response, and `NETWORK` when the
/// backend could not be reached. Screens choose their text from the code.
ApiException apiExceptionFrom(DioException e) {
  final response = e.response;
  final body = response?.data;
  final error = body is Map<String, dynamic> ? body['error'] : null;
  if (error is Map<String, dynamic>) {
    return ApiException(
      statusCode: response?.statusCode,
      code: error['code'] as String? ?? 'ERROR',
      message: error['message'] as String? ?? e.type.name,
    );
  }
  if (response != null) {
    return ApiException(
      statusCode: response.statusCode,
      code: 'ERROR',
      message: e.message ?? e.type.name,
    );
  }
  return const ApiException.network();
}

/// `Authorization: Bearer <token>` request options.
Options bearer(String accessToken) =>
    Options(headers: {'Authorization': 'Bearer $accessToken'});
