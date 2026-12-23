import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gudbi/app.dart';
import 'package:gudbi/core/router/app_router.dart';
import 'package:gudbi/core/router/routes.dart';

import '../../support/fakes.dart';

const pw = 'passphrase 1';

FakeAuthRepository backend({Set<String> revoked = const {}}) =>
    FakeAuthRepository({
      '+252634000001': (pw, customer()),
      '+252634000002': (pw, driver()),
      '+252634000005': (
        'TEMP-1234-ABCD',
        driver(mustChange: true, id: 'u-new-driver'),
      ),
      '+252634000003': (pw, companyAdmin()),
      '+252634000004': (pw, superAdmin()),
    }, revoked: revoked);

Future<ProviderContainer> launch(
  WidgetTester tester,
  FakeAuthRepository repo,
  MemoryTokenStore store,
) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.5;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    ProviderScope(
      overrides: appOverrides(repo, store),
      child: const GudbiApp(),
    ),
  );
  await tester.pumpAndSettle();
  return ProviderScope.containerOf(tester.element(find.byType(GudbiApp)));
}

Future<void> logIn(WidgetTester tester, String phone, String password) async {
  await tester.tap(find.byKey(const Key('welcome-login')));
  await tester.pumpAndSettle();
  await tester.enterText(find.byKey(const Key('login-phone')), phone);
  await tester.enterText(find.byKey(const Key('login-password')), password);
  await tester.tap(find.byKey(const Key('login-submit')));
  await tester.pumpAndSettle();
}

/// Tries to open [location] directly (as a deep link would).
Future<void> goTo(
  WidgetTester tester,
  ProviderContainer c,
  String location,
) async {
  c.read(routerProvider).go(location);
  await tester.pumpAndSettle();
}

final customerShell = find.byKey(const Key('customer-shell'));
final driverShell = find.byKey(const Key('driver-shell'));

void main() {
  testWidgets(
    'signed out: the app opens on welcome and protected shells bounce back',
    (tester) async {
      final c = await launch(tester, backend(), MemoryTokenStore());
      expect(find.byKey(const Key('welcome-login')), findsOneWidget);
      for (final r in [Routes.customer, Routes.driver, Routes.changePassword]) {
        await goTo(tester, c, r);
        expect(
          find.byKey(const Key('welcome-login')),
          findsOneWidget,
          reason: r,
        );
      }
    },
  );

  testWidgets(
    'a customer lands in the customer shell and cannot open the driver shell',
    (tester) async {
      final store = MemoryTokenStore();
      final c = await launch(tester, backend(), store);
      await logIn(tester, '+252634000001', pw);
      expect(customerShell, findsOneWidget);
      expect(store.token, 'refresh:u-customer');

      for (final r in [Routes.driver, Routes.login, Routes.notSupported]) {
        await goTo(tester, c, r);
        expect(customerShell, findsOneWidget, reason: r);
        expect(driverShell, findsNothing, reason: r);
      }
    },
  );

  testWidgets(
    'a driver lands in the driver shell and cannot open the customer shell',
    (tester) async {
      final c = await launch(tester, backend(), MemoryTokenStore());
      await logIn(tester, '+252634000002', pw);
      expect(driverShell, findsOneWidget);
      await goTo(tester, c, Routes.customer);
      expect(driverShell, findsOneWidget);
      expect(customerShell, findsNothing);
    },
  );

  testWidgets('a driver with a temporary password must set a new one first', (
    tester,
  ) async {
    final c = await launch(tester, backend(), MemoryTokenStore());
    await logIn(tester, '+252634000005', 'TEMP-1234-ABCD');
    expect(find.text('Set your own password'), findsOneWidget);

    await goTo(tester, c, Routes.driver);
    expect(find.text('Set your own password'), findsOneWidget);
    expect(driverShell, findsNothing);

    await tester.enterText(
      find.byKey(const Key('change-current')),
      'TEMP-1234-ABCD',
    );
    await tester.enterText(
      find.byKey(const Key('change-new')),
      'my own passphrase',
    );
    await tester.enterText(
      find.byKey(const Key('change-confirm')),
      'my own passphrase',
    );
    await tester.tap(find.byKey(const Key('change-submit')));
    await tester.pumpAndSettle();
    expect(driverShell, findsOneWidget);
  });

  testWidgets('company and platform accounts are sent to the web dashboard', (
    tester,
  ) async {
    for (final phone in ['+252634000003', '+252634000004']) {
      final store = MemoryTokenStore();
      final repo = backend();
      final c = await launch(tester, repo, store);
      await logIn(tester, phone, pw);
      expect(find.text('Use the GUDBI web dashboard'), findsOneWidget);
      for (final r in [Routes.customer, Routes.driver]) {
        await goTo(tester, c, r);
        expect(customerShell, findsNothing);
        expect(driverShell, findsNothing);
      }
      await tester.tap(find.byKey(const Key('not-supported-logout')));
      await tester.pumpAndSettle();
      expect(store.token, isNull);
      expect(repo.loggedOut, hasLength(1));
    }
  });

  testWidgets(
    'wrong password shows a translated message and stays signed out',
    (tester) async {
      final store = MemoryTokenStore();
      await launch(tester, backend(), store);
      await logIn(tester, '+252634000001', 'wrong password');
      expect(
        find.text('Phone number or password is incorrect.'),
        findsOneWidget,
      );
      expect(customerShell, findsNothing);
      expect(store.token, isNull);
    },
  );

  testWidgets('a saved session reopens the right shell', (tester) async {
    await launch(tester, backend(), MemoryTokenStore('refresh:u-driver'));
    expect(driverShell, findsOneWidget);
  });

  testWidgets(
    'a revoked saved session is forgotten and the app opens on welcome',
    (tester) async {
      final store = MemoryTokenStore('refresh:u-customer');
      await launch(tester, backend(revoked: {'refresh:u-customer'}), store);
      expect(find.byKey(const Key('welcome-login')), findsOneWidget);
      expect(store.token, isNull);
    },
  );

  testWidgets('log out returns to welcome and the shell is closed again', (
    tester,
  ) async {
    final store = MemoryTokenStore();
    final c = await launch(tester, backend(), store);
    await logIn(tester, '+252634000001', pw);
    await tester.tap(find.text('Profile'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('profile-logout')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('logout-confirm')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('welcome-login')), findsOneWidget);
    expect(store.token, isNull);
    await goTo(tester, c, Routes.customer);
    expect(customerShell, findsNothing);
  });

  testWidgets('a new customer registers and lands in the customer shell', (
    tester,
  ) async {
    await launch(tester, backend(), MemoryTokenStore());
    // Create account is on the last onboarding page.
    await tester.tap(find.byKey(const Key('welcome-skip')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('welcome-register')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('register-name')), 'Faisa New');
    await tester.enterText(
      find.byKey(const Key('register-phone')),
      '+252634000009',
    );
    await tester.enterText(
      find.byKey(const Key('register-password')),
      'passphrase 9',
    );
    await tester.tap(find.byKey(const Key('register-submit')));
    await tester.pumpAndSettle();
    expect(customerShell, findsOneWidget);
  });
}
