import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gaarsi/app.dart';
import 'package:gaarsi/features/auth/domain/auth_models.dart';
import 'package:gaarsi/features/driver/domain/driver_profile.dart';
import 'package:gaarsi/l10n/app_localizations_en.dart';
import 'package:gaarsi/l10n/app_localizations_so.dart';

import '../../support/fakes.dart';

final en = AppLocalizationsEn();
final so = AppLocalizationsSo();

Finder byKey(String key) => find.byKey(Key(key));

/// Opens the app with a saved session for [user] and goes to the Profile tab.
Future<({MemoryTokenStore store, FakeAuthRepository auth})> openProfile(
  WidgetTester tester,
  AppUser user, {
  FakeDriverRepository? driverRepo,
  MemoryLocaleStore? language,
}) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.5;
  addTearDown(tester.view.reset);
  final store = MemoryTokenStore('refresh:${user.id}');
  final auth = FakeAuthRepository({user.phone: ('passphrase 1', user)});
  await tester.pumpWidget(
    ProviderScope(
      overrides: appOverrides(
        auth,
        store,
        driver: driverRepo,
        language: language,
      ),
      child: const GaarsiApp(),
    ),
  );
  await tester.pumpAndSettle();
  await tester.tap(byKey('nav-profile'));
  await tester.pump();
  await tester.pump();
  return (store: store, auth: auth);
}

String textOf(WidgetTester tester, String key) =>
    tester.widget<Text>(byKey(key)).data!;

void main() {
  group('customer profile', () {
    testWidgets('shows initials, name, phone and role, and no vehicle', (
      tester,
    ) async {
      await openProfile(tester, customer());
      await tester.pumpAndSettle();
      expect(byKey('profile-screen'), findsOneWidget);
      expect(
        find.descendant(of: byKey('profile-avatar'), matching: find.text('AC')),
        findsOneWidget,
      );
      expect(textOf(tester, 'profile-name'), 'Amina Customer');
      expect(textOf(tester, 'profile-phone'), '+252634000001');
      expect(textOf(tester, 'profile-role'), en.roleCustomer);
      expect(byKey('vehicle-card'), findsNothing);
      expect(byKey('vehicle-loading'), findsNothing);
      expect(byKey('profile-contact-note'), findsNothing);
      expect(byKey('language-switch'), findsOneWidget);
    });

    testWidgets('switching to Somali changes the screen and is remembered', (
      tester,
    ) async {
      final language = MemoryLocaleStore();
      await openProfile(tester, customer(), language: language);
      await tester.pumpAndSettle();
      await tester.tap(byKey('language-so'));
      await tester.pumpAndSettle();
      expect(textOf(tester, 'profile-role'), so.roleCustomer);
      expect(find.text(so.logOut), findsOneWidget);
      expect(language.saved, 'so');
    });

    testWidgets('log out asks first; Cancel keeps the session', (tester) async {
      final s = await openProfile(tester, customer());
      await tester.pumpAndSettle();
      await tester.tap(byKey('profile-logout'));
      await tester.pumpAndSettle();
      expect(byKey('logout-dialog'), findsOneWidget);
      expect(find.text(en.logOutConfirmTitle), findsOneWidget);
      expect(find.text(en.logOutConfirmBody), findsOneWidget);

      await tester.tap(byKey('logout-cancel'));
      await tester.pumpAndSettle();
      expect(byKey('logout-dialog'), findsNothing);
      expect(byKey('profile-screen'), findsOneWidget);
      expect(s.store.token, 'refresh:u-customer');
      expect(s.auth.loggedOut, isEmpty);
    });

    testWidgets(
      'confirming log out clears the saved token, revokes it and opens welcome',
      (tester) async {
        final s = await openProfile(tester, customer());
        await tester.pumpAndSettle();
        await tester.tap(byKey('profile-logout'));
        await tester.pumpAndSettle();
        await tester.tap(byKey('logout-confirm'));
        await tester.pumpAndSettle();
        expect(s.store.token, isNull);
        expect(s.auth.loggedOut, ['refresh:u-customer']);
        expect(byKey('welcome-login'), findsOneWidget);
        expect(byKey('customer-shell'), findsNothing);
      },
    );

    testWidgets('meets tap target and contrast guidelines', (tester) async {
      final handle = tester.ensureSemantics();
      await openProfile(tester, customer());
      await tester.pumpAndSettle();
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(textContrastGuideline));
      handle.dispose();
    });
  });

  group('driver profile', () {
    testWidgets('shows the company, a note and the vehicle (FR-DRV-02)', (
      tester,
    ) async {
      final repo = FakeDriverRepository();
      await openProfile(tester, driver(), driverRepo: repo);
      await tester.pumpAndSettle();
      expect(textOf(tester, 'profile-name'), 'Omar Driver');
      expect(textOf(tester, 'profile-role'), en.driverFor('Borama Express'));
      expect(textOf(tester, 'profile-contact-note'), en.driverContactNote);
      expect(textOf(tester, 'vehicle-type'), 'Motorbike');
      expect(textOf(tester, 'vehicle-plate'), 'SL-12345');
      expect(repo.profileCalls, 1);
    });

    testWidgets('a driver without a plate sees "Not set"', (tester) async {
      final repo = FakeDriverRepository()
        ..nextProfile = const DriverProfile(vehicleType: 'Bajaaj');
      await openProfile(tester, driver(), driverRepo: repo);
      await tester.pumpAndSettle();
      expect(textOf(tester, 'vehicle-plate'), en.plateNotSet);
    });

    testWidgets('shows loading, then an error with Try again that reloads', (
      tester,
    ) async {
      final pending = Completer<DriverProfile>();
      final repo = FakeDriverRepository()..nextProfile = pending;
      await openProfile(tester, driver(), driverRepo: repo);
      expect(byKey('vehicle-loading'), findsOneWidget);
      expect(find.text(en.vehicleLoading), findsOneWidget);

      pending.completeError(const ApiException.network());
      await tester.pumpAndSettle();
      expect(byKey('vehicle-error'), findsOneWidget);
      expect(find.text(en.vehicleLoadFailed), findsOneWidget);
      expect(find.text(en.errorNetwork), findsOneWidget);
      expect(repo.profileCalls, 1, reason: 'no automatic retries');

      repo.nextProfile = const DriverProfile(vehicleType: 'Probox');
      await tester.tap(byKey('vehicle-retry'));
      await tester.pumpAndSettle();
      expect(textOf(tester, 'vehicle-type'), 'Probox');
      expect(repo.profileCalls, 2);
    });

    testWidgets('edits the vehicle; the profile shows what was saved', (
      tester,
    ) async {
      final repo = FakeDriverRepository();
      await openProfile(tester, driver(), driverRepo: repo);
      await tester.pumpAndSettle();
      await tester.tap(byKey('vehicle-edit'));
      await tester.pumpAndSettle();
      expect(byKey('vehicle-edit-screen'), findsOneWidget);
      expect(find.text('Motorbike'), findsOneWidget, reason: 'prefilled');

      await tester.enterText(byKey('vehicle-type-field'), '  Toyota Probox ');
      await tester.enterText(byKey('vehicle-plate-field'), 'SL 777');
      await tester.tap(byKey('vehicle-save'));
      await tester.pumpAndSettle();

      expect(repo.vehicleUpdates, [('Toyota Probox', 'SL 777')]);
      expect(byKey('vehicle-edit-screen'), findsNothing);
      expect(find.text(en.vehicleSaved), findsOneWidget);
      expect(textOf(tester, 'vehicle-type'), 'Toyota Probox');
      expect(textOf(tester, 'vehicle-plate'), 'SL 777');
      expect(repo.profileCalls, 1, reason: 'saved answer is shown, no reload');
    });

    testWidgets('an empty plate is sent as none', (tester) async {
      final repo = FakeDriverRepository();
      await openProfile(tester, driver(), driverRepo: repo);
      await tester.pumpAndSettle();
      await tester.tap(byKey('vehicle-edit'));
      await tester.pumpAndSettle();
      await tester.enterText(byKey('vehicle-plate-field'), '   ');
      await tester.tap(byKey('vehicle-save'));
      await tester.pumpAndSettle();
      expect(repo.vehicleUpdates, [('Motorbike', null)]);
      expect(textOf(tester, 'vehicle-plate'), en.plateNotSet);
    });

    testWidgets('validation messages match the backend limits', (tester) async {
      final repo = FakeDriverRepository();
      await openProfile(tester, driver(), driverRepo: repo);
      await tester.pumpAndSettle();
      await tester.tap(byKey('vehicle-edit'));
      await tester.pumpAndSettle();

      Future<void> save(String type, String plate) async {
        await tester.enterText(byKey('vehicle-type-field'), type);
        await tester.enterText(byKey('vehicle-plate-field'), plate);
        await tester.tap(byKey('vehicle-save'));
        await tester.pumpAndSettle();
      }

      await save('', '');
      expect(find.text(en.required), findsOneWidget);
      await save('B', 'X');
      expect(find.text(en.tooShort(2)), findsNWidgets(2));
      await save('B' * 41, 'X' * 21);
      expect(find.text(en.tooLong(40)), findsOneWidget);
      expect(find.text(en.tooLong(20)), findsOneWidget);
      expect(repo.vehicleUpdates, isEmpty);
      expect(byKey('vehicle-edit-screen'), findsOneWidget);
    });

    testWidgets('a failed save stays on the form and explains why', (
      tester,
    ) async {
      final repo = FakeDriverRepository()
        ..nextUpdate = const ApiException(
          statusCode: 403,
          code: 'COMPANY_SUSPENDED',
          message: 'Company not active',
        );
      await openProfile(tester, driver(), driverRepo: repo);
      await tester.pumpAndSettle();
      await tester.tap(byKey('vehicle-edit'));
      await tester.pumpAndSettle();
      await tester.enterText(byKey('vehicle-type-field'), 'Probox');
      await tester.tap(byKey('vehicle-save'));
      await tester.pumpAndSettle();
      expect(byKey('vehicle-edit-screen'), findsOneWidget);
      expect(find.text(en.errorCompanyInactive), findsOneWidget);

      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(textOf(tester, 'vehicle-type'), 'Motorbike', reason: 'unchanged');
      expect(find.text(en.vehicleSaved), findsNothing);
    });

    testWidgets('driver log out clears the saved token', (tester) async {
      final s = await openProfile(tester, driver());
      await tester.pumpAndSettle();
      await tester.ensureVisible(byKey('profile-logout'));
      await tester.tap(byKey('profile-logout'));
      await tester.pumpAndSettle();
      await tester.tap(byKey('logout-confirm'));
      await tester.pumpAndSettle();
      expect(s.store.token, isNull);
      expect(s.auth.loggedOut, ['refresh:u-driver']);
      expect(byKey('driver-shell'), findsNothing);
    });

    testWidgets('Somali profile and edit screen', (tester) async {
      await openProfile(
        tester,
        driver(),
        driverRepo: FakeDriverRepository(),
        language: MemoryLocaleStore('so'),
      );
      await tester.pumpAndSettle();
      expect(find.text(so.vehicleTitle), findsOneWidget);
      expect(textOf(tester, 'profile-contact-note'), so.driverContactNote);
      await tester.tap(byKey('vehicle-edit'));
      await tester.pumpAndSettle();
      expect(find.text(so.vehicleTypeLabel), findsOneWidget);
      expect(find.text(so.plateHint), findsOneWidget);
    });

    testWidgets(
      'profile and edit screen meet tap target and contrast guidelines',
      (tester) async {
        final handle = tester.ensureSemantics();
        await openProfile(tester, driver(), driverRepo: FakeDriverRepository());
        await tester.pumpAndSettle();
        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        await expectLater(tester, meetsGuideline(textContrastGuideline));
        await tester.tap(byKey('vehicle-edit'));
        await tester.pumpAndSettle();
        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        await expectLater(tester, meetsGuideline(textContrastGuideline));
        handle.dispose();
      },
    );
  });

  group('helpers', () {
    test('initials use at most two words', () {
      expect(initialsOf('Galaxy Tester'), 'GT');
      expect(initialsOf('amina'), 'A');
      expect(initialsOf('  Omar  Ali Hassan '), 'OA');
      expect(initialsOf(''), '');
    });

    test('DriverProfile reads the response and rejects a broken one', () {
      final p = DriverProfile.fromResponse({
        'driver': {'vehicleType': 'Probox', 'plateNumber': ''},
      });
      expect(p.vehicleType, 'Probox');
      expect(p.plateNumber, isNull);
      expect(() => DriverProfile.fromResponse({}), throwsFormatException);
    });
  });
}
