import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../domain/auth_models.dart';

/// Calls the backend's /api/v1/auth and /api/v1/me endpoints.
class AuthRepository {
  AuthRepository(this._dio);

  final Dio _dio;

  Future<AuthTokens> login(String phone, String password) => _tokens(
    () => _dio.post<Map<String, dynamic>>(
      '/api/v1/auth/login',
      data: {'phone': phone, 'password': password},
    ),
  );

  /// [language] ('so' or 'en') becomes the account's preferred language.
  Future<AuthTokens> register(
    String fullName,
    String phone,
    String password, {
    String? language,
  }) => _tokens(
    () => _dio.post<Map<String, dynamic>>(
      '/api/v1/auth/register',
      data: {
        'fullName': fullName,
        'phone': phone,
        'password': password,
        'preferredLanguage': ?language,
      },
    ),
  );

  Future<AuthTokens> refresh(String refreshToken) => _tokens(
    () => _dio.post<Map<String, dynamic>>(
      '/api/v1/auth/refresh',
      data: {'refreshToken': refreshToken},
    ),
  );

  Future<AuthTokens> changePassword(
    String accessToken,
    String currentPassword,
    String newPassword,
  ) => _tokens(
    () => _dio.post<Map<String, dynamic>>(
      '/api/v1/auth/change-password',
      data: {'currentPassword': currentPassword, 'newPassword': newPassword},
      options: _bearer(accessToken),
    ),
  );

  Future<AppUser> me(String accessToken) async {
    final res = await _call(
      () => _dio.get<Map<String, dynamic>>(
        '/api/v1/me',
        options: _bearer(accessToken),
      ),
    );
    return AppUser.fromMe(res);
  }

  /// Ends the session on the server. Failures are ignored: the app forgets the tokens anyway.
  Future<void> logout(String refreshToken) async {
    try {
      await _dio.post<void>(
        '/api/v1/auth/logout',
        data: {'refreshToken': refreshToken},
      );
    } on DioException {
      // Offline or already expired: nothing more to do.
    }
  }

  Options _bearer(String token) =>
      Options(headers: {'Authorization': 'Bearer $token'});

  Future<AuthTokens> _tokens(
    Future<Response<Map<String, dynamic>>> Function() send,
  ) async => AuthTokens.fromJson(await _call(send));

  Future<Map<String, dynamic>> _call(
    Future<Response<Map<String, dynamic>>> Function() send,
  ) async {
    try {
      final res = await send();
      final data = res.data;
      if (data == null) throw const FormatException('Empty response');
      return data;
    } on DioException catch (e) {
      final body = e.response?.data;
      final error = body is Map<String, dynamic> ? body['error'] : null;
      if (error is Map<String, dynamic>) {
        throw ApiException(
          statusCode: e.response?.statusCode,
          code: error['code'] as String? ?? 'ERROR',
          message: error['message'] as String? ?? 'Something went wrong',
        );
      }
      throw const ApiException.network();
    }
  }
}

final authRepositoryProvider = Provider<AuthRepository>(
  (ref) => AuthRepository(ref.watch(dioProvider)),
);
