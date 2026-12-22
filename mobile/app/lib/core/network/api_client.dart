import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../config/env.dart';

/// Rings when the server refuses a signed-in request with 401: the access token expired
/// sooner than the app expected (for example after the phone slept, which pauses the
/// renewal timer but not the server's clock). The auth controller answers by renewing.
class UnauthorizedSignal extends ChangeNotifier {
  void ring() => notifyListeners();
}

final unauthorizedSignalProvider = Provider<UnauthorizedSignal>((ref) {
  final signal = UnauthorizedSignal();
  ref.onDispose(signal.dispose);
  return signal;
});

/// Shared HTTP client for the GUDBI backend.
final dioProvider = Provider<Dio>((ref) {
  final signal = ref.watch(unauthorizedSignalProvider);
  final dio =
      Dio(
          BaseOptions(
            baseUrl: Env.apiBaseUrl,
            connectTimeout: const Duration(seconds: 5),
            receiveTimeout: const Duration(seconds: 5),
            headers: {'Accept': 'application/json'},
          ),
        )
        ..interceptors.add(
          InterceptorsWrapper(
            onError: (error, handler) {
              if (isExpiredSession(error)) signal.ring();
              handler.next(error);
            },
          ),
        );
  ref.onDispose(dio.close);
  return dio;
});

/// A 401 on a request that carried an access token. Sign-in and token calls carry none,
/// so a wrong password never counts.
bool isExpiredSession(DioException error) =>
    error.response?.statusCode == 401 &&
    error.requestOptions.headers.keys.any(
      (k) => k.toLowerCase() == 'authorization',
    );
