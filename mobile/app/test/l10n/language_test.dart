import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gudbi/app.dart';
import 'package:gudbi/core/design/design_system.dart';
import 'package:gudbi/core/l10n/l10n.dart';
import 'package:gudbi/core/l10n/locale_controller.dart';
import 'package:gudbi/features/auth/domain/auth_models.dart';
import 'package:material_ui/material_ui.dart';

import '../support/fakes.dart';

void main() {
  final en = lookupAppLocalizations(const Locale('en'));
  final so = lookupAppLocalizations(const Locale('so'));

  Future<FakeAuthRepository> start(
    WidgetTester tester, {
    MemoryLocaleStore? language,
    Map<String, (String, AppUser)> accounts = const {},
  }) async {
    final repo = FakeAuthRepository({...accounts});
    await tester.pumpWidget(
      ProviderScope(
        overrides: appOverrides(repo, MemoryTokenStore(), language: language),
        child: const GudbiApp(),
      ),
    );
    await tester.pumpAndSettle();
    return repo;
  }

  group('default language', () {
    test('follows the device when it is Somali or English', () {
      expect(defaultLocale([const Locale('en', 'US')]), const Locale('en'));
      expect(defaultLocale([const Locale('so', 'SO')]), const Locale('so'));
      expect(
        defaultLocale([const Locale('ar'), const Locale('en')]),
        const Locale('en'),
      );
    });

    test('is Somali for any other device language', () {
      expect(defaultLocale([const Locale('ar')]), const Locale('so'));
      expect(defaultLocale([]), const Locale('so'));
    });
  });

  testWidgets(
    'switching to Somali on welcome translates the screen and is saved',
    (tester) async {
      final saved = MemoryLocaleStore();
      await start(tester, language: saved);
      expect(find.text(en.onboardingSendTitle), findsOneWidget);
      // Welcome has exactly one language control: the menu in its header.
      expect(find.byKey(const Key('language-switch')), findsNothing);

      await tester.tap(find.byKey(const Key('language-menu')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('language-menu-so')));
      await tester.pumpAndSettle();

      expect(find.text(so.onboardingSendTitle), findsOneWidget);
      expect(find.text(so.onboardingSendBody), findsOneWidget);
      expect(
        find.textContaining(so.welcomeHaveAccount, findRichText: true),
        findsOneWidget,
      );
      expect(find.text(so.continueAction), findsOneWidget);
      expect(find.text(en.onboardingSendTitle), findsNothing);
      // Every page and the last page's actions are translated too.
      await tester.tap(find.byKey(const Key('welcome-skip')));
      await tester.pumpAndSettle();
      expect(find.text(so.onboardingArrivalTitle), findsOneWidget);
      expect(find.text(so.welcomeRegister), findsOneWidget);
      await tester.tap(find.byKey(const Key('welcome-info')));
      await tester.pumpAndSettle();
      expect(find.text(so.tagline), findsOneWidget);
      expect(find.text(so.welcomeDriverHint), findsOneWidget);
      expect(saved.saved, 'so');
    },
  );

  testWidgets('the app opens in the saved language', (tester) async {
    await start(tester, language: MemoryLocaleStore('so'));
    expect(find.text(so.onboardingSendTitle), findsOneWidget);
    expect(find.text(so.onboardingSkip), findsOneWidget);
  });

  testWidgets(
    'Somali forms work end to end, with Flutter widgets falling back to English',
    (tester) async {
      await start(tester, language: MemoryLocaleStore('so'));
      await tester.tap(find.byKey(const Key('welcome-login')));
      await tester.pumpAndSettle();

      expect(find.text(so.loginTitle), findsWidgets);
      expect(find.text(so.phoneLabel), findsOneWidget);
      // Validation messages are translated.
      await tester.tap(find.byKey(const Key('login-submit')));
      await tester.pumpAndSettle();
      expect(find.text(so.required), findsNWidgets(2));
      // The password tooltip and the language menu are translated too.
      expect(find.byTooltip(so.showPassword), findsOneWidget);
      await tester.tap(find.byKey(const Key('language-menu')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('language-menu-en')));
      await tester.pumpAndSettle();
      expect(find.text(en.loginSubtitle), findsOneWidget);
    },
  );

  testWidgets('server errors are shown in the user\'s language', (
    tester,
  ) async {
    await start(
      tester,
      language: MemoryLocaleStore('so'),
      accounts: {'+252630000001': ('right password', customer())},
    );
    await tester.tap(find.byKey(const Key('welcome-login')));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byKey(const Key('login-phone')),
      '+252630000001',
    );
    await tester.enterText(
      find.byKey(const Key('login-password')),
      'wrong one',
    );
    await tester.tap(find.byKey(const Key('login-submit')));
    await tester.pumpAndSettle();
    expect(find.text(so.errorInvalidCredentials), findsOneWidget);
  });

  testWidgets('registration sends the chosen language to the server', (
    tester,
  ) async {
    final repo = await start(tester, language: MemoryLocaleStore('so'));
    await tester.tap(find.byKey(const Key('welcome-skip')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('welcome-register')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('register-name')), 'Hodan Ali');
    await tester.enterText(
      find.byKey(const Key('register-phone')),
      '+252630009999',
    );
    await tester.enterText(
      find.byKey(const Key('register-password')),
      'long enough 1',
    );
    await tester.tap(find.byKey(const Key('register-submit')));
    await tester.pumpAndSettle();
    expect(repo.registeredLanguage, 'so');
    // The customer shell opens in Somali, and the language can change from Profile.
    expect(find.text(so.navDeliveries), findsOneWidget);
    await tester.tap(find.text(so.navProfile));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('language-en')));
    await tester.pumpAndSettle();
    expect(find.text(en.navDeliveries), findsOneWidget);
  });

  testWidgets('status pills are translated', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        locale: const Locale('so'),
        supportedLocales: supportedLocales,
        localizationsDelegates: localizationsDelegates,
        home: const Scaffold(body: StatusPill(DeliveryStatus.inTransit)),
      ),
    );
    expect(find.text(so.statusInTransit), findsOneWidget);
    expect(
      tester.getSemantics(find.byType(StatusPill)),
      matchesSemantics(label: so.statusLabel(so.statusInTransit)),
    );
  });
}
