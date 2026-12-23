import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gudbi/core/network/api_client.dart';
import 'package:gudbi/features/auth/application/auth_controller.dart';
import 'package:gudbi/features/auth/data/auth_repository.dart';
import 'package:gudbi/features/auth/data/token_store.dart';
import 'package:gudbi/features/auth/domain/auth_models.dart';

import '../../support/fakes.dart';

const password = 'correct horse';

({ProviderContainer container, FakeAuthRepository repo, MemoryTokenStore store})
signedInApp() {
  final user = customer();
  final repo = FakeAuthRepository({
    user.phone: (password, user),
  }, revoked: <String>{});
  final store = MemoryTokenStore();
  final container = ProviderContainer(
    overrides: [
      authRepositoryProvider.overrideWithValue(repo),
      tokenStoreProvider.overrideWithValue(store),
    ],
  );
  addTearDown(container.dispose);
  return (container: container, repo: repo, store: store);
}

void main() {
  test('the server says how long an access token lasts', () {
    final tokens = AuthTokens.fromJson({
      'accessToken': 'a',
      'refreshToken': 'r',
      'accessTokenExpiresIn': 900,
    });
    expect(tokens.accessTokenLifetime, const Duration(minutes: 15));
    expect(
      AuthTokens.fromJson({'accessToken': 'a', 'refreshToken': 'r'})
          .accessTokenLifetime,
      isNull,
    );
  });

  testWidgets('renews the access token before it expires, again and again', (
    tester,
  ) async {
    final app = signedInApp();
    app.container.read(authControllerProvider);
    await tester.pump();
    await app.container
        .read(authControllerProvider.notifier)
        .signIn(customer().phone, password);
    expect(app.container.read(authControllerProvider), isA<SignedIn>());

    // 15-minute tokens are renewed 2 minutes early.
    await tester.pump(const Duration(minutes: 12, seconds: 59));
    expect(app.repo.refreshCalls, 0);
    await tester.pump(const Duration(seconds: 2));
    expect(app.repo.refreshCalls, 1);
    expect(app.container.read(authControllerProvider), isA<SignedIn>());

    await tester.pump(const Duration(minutes: 13));
    expect(app.repo.refreshCalls, 2);
    expect(app.container.read(authControllerProvider), isA<SignedIn>());
  });

  testWidgets('a revoked session signs out when renewal is refused', (
    tester,
  ) async {
    final app = signedInApp();
    app.container.read(authControllerProvider);
    await tester.pump();
    await app.container
        .read(authControllerProvider.notifier)
        .signIn(customer().phone, password);
    app.repo.revoked.add('refresh:${customer().id}');

    await tester.pump(const Duration(minutes: 13, seconds: 1));
    expect(app.container.read(authControllerProvider), isA<SignedOut>());
    expect(app.store.token, isNull);
  });

  testWidgets('signing out stops renewing', (tester) async {
    final app = signedInApp();
    app.container.read(authControllerProvider);
    await tester.pump();
    final auth = app.container.read(authControllerProvider.notifier);
    await auth.signIn(customer().phone, password);
    await auth.signOut();

    await tester.pump(const Duration(minutes: 30));
    expect(app.repo.refreshCalls, 0);
    expect(app.container.read(authControllerProvider), isA<SignedOut>());
  });

  // Found in the two-phone demo: the PC slept for hours, the renewal timer slept with it,
  // and every live-tracking request came back 401 until the app was restarted.
  testWidgets('a refused request renews the token at once, once per burst', (
    tester,
  ) async {
    final app = signedInApp();
    app.container.read(authControllerProvider);
    await tester.pump();
    await app.container
        .read(authControllerProvider.notifier)
        .signIn(customer().phone, password);
    final signal = app.container.read(unauthorizedSignalProvider);
    signal
      ..ring()
      ..ring()
      ..ring();
    await tester.pump();
    expect(app.repo.refreshCalls, 1);
    expect(app.container.read(authControllerProvider), isA<SignedIn>());

    // Late refusals of requests sent with the old token do not renew again.
    signal.ring();
    await tester.pump();
    expect(app.repo.refreshCalls, 1);

    // The timer is reset from the new token: nothing more for another 13 minutes.
    await tester.pump(const Duration(minutes: 12));
    expect(app.repo.refreshCalls, 1);
    await tester.pump(const Duration(minutes: 1, seconds: 1));
    expect(app.repo.refreshCalls, 2);
  });

  testWidgets('a refusal while signed out does nothing', (tester) async {
    final app = signedInApp();
    app.container.read(authControllerProvider);
    await tester.pump();
    app.container.read(unauthorizedSignalProvider).ring();
    await tester.pump();
    expect(app.repo.refreshCalls, 0);
    expect(app.container.read(authControllerProvider), isA<SignedOut>());
  });
}
