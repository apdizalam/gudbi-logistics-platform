import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/auth_repository.dart';
import '../data/token_store.dart';
import '../domain/auth_models.dart';

sealed class AuthState {
  const AuthState();
}

/// App start: checking for a saved session.
class AuthRestoring extends AuthState {
  const AuthRestoring();
}

class SignedOut extends AuthState {
  const SignedOut();
}

class SignedIn extends AuthState {
  const SignedIn({required this.user, required this.accessToken});

  final AppUser user;
  final String accessToken;
}

/// Access tokens last 15 minutes (FR-AUTH-02); a fresh one is fetched this long before.
const renewBeforeExpiry = Duration(minutes: 2);

/// Used when the server does not say how long the access token lasts.
const assumedTokenLifetime = Duration(minutes: 15);

/// When renewing fails for want of a network, the next try comes this much later.
const renewRetry = Duration(seconds: 30);

/// The one place that knows who is signed in. The router reads it to pick the user's shell.
class AuthController extends Notifier<AuthState> {
  @override
  AuthState build() {
    ref.onDispose(() => _renewal?.cancel());
    Future.microtask(_restore);
    return const AuthRestoring();
  }

  AuthRepository get _repo => ref.read(authRepositoryProvider);
  TokenStore get _store => ref.read(tokenStoreProvider);

  Future<void> _restore() async {
    String? saved;
    try {
      saved = await _store.readRefreshToken();
    } catch (_) {
      saved = null;
    }
    if (saved == null) {
      state = const SignedOut();
      return;
    }
    try {
      await _start(await _repo.refresh(saved));
    } on ApiException catch (e) {
      // Expired or revoked: forget it. Offline: keep it for the next launch.
      if (e.isUnauthenticated) await _store.clear();
      state = const SignedOut();
    }
  }

  /// Throws [ApiException] with a message for the screen when sign-in fails.
  Future<void> signIn(String phone, String password) async =>
      _start(await _repo.login(phone, password));

  Future<void> register(
    String fullName,
    String phone,
    String password, {
    String? language,
  }) async => _start(
    await _repo.register(fullName, phone, password, language: language),
  );

  Future<void> changePassword(
    String currentPassword,
    String newPassword,
  ) async {
    final current = state;
    if (current is! SignedIn) return;
    await _start(
      await _repo.changePassword(
        current.accessToken,
        currentPassword,
        newPassword,
      ),
    );
  }

  Future<void> signOut() async {
    _renewal?.cancel();
    final saved = await _store.readRefreshToken();
    await _store.clear();
    state = const SignedOut();
    if (saved != null) await _repo.logout(saved);
  }

  /// Saves the new refresh token and asks the server who the user is and what they may do.
  Future<void> _start(AuthTokens tokens) async {
    await _store.writeRefreshToken(tokens.refreshToken);
    final user = await _repo.me(tokens.accessToken);
    state = SignedIn(user: user, accessToken: tokens.accessToken);
    final life = tokens.accessTokenLifetime ?? assumedTokenLifetime;
    final wait = life - renewBeforeExpiry;
    _renewIn(wait > renewRetry ? wait : renewRetry);
  }

  Timer? _renewal;

  void _renewIn(Duration wait) {
    _renewal?.cancel();
    _renewal = Timer(wait, _renew);
  }

  /// Swaps the access token for a fresh one before it expires, so a driver sharing their
  /// location and a customer following a delivery stay signed in for the whole trip.
  Future<void> _renew() async {
    if (!ref.mounted || state is! SignedIn) return;
    final String? saved;
    try {
      saved = await _store.readRefreshToken();
    } catch (_) {
      return _renewIn(renewRetry);
    }
    if (saved == null) return;
    try {
      final tokens = await _repo.refresh(saved);
      // Signed out while the request was in flight: keep it that way.
      if (!ref.mounted || state is! SignedIn) return;
      await _start(tokens);
    } on ApiException catch (e) {
      if (!ref.mounted || state is! SignedIn) return;
      if (e.isUnauthenticated) {
        // Revoked or expired: the session is over.
        await _store.clear();
        state = const SignedOut();
      } else {
        // Offline for a moment: the current token may still work; try again soon.
        _renewIn(renewRetry);
      }
    }
  }
}

final authControllerProvider = NotifierProvider<AuthController, AuthState>(
  AuthController.new,
);
