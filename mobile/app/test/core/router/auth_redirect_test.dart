import 'package:flutter_test/flutter_test.dart';
import 'package:gaarsi/core/router/routes.dart';
import 'package:gaarsi/features/auth/application/auth_controller.dart';
import 'package:gaarsi/features/auth/domain/auth_models.dart';

import '../../support/fakes.dart';

SignedIn signedIn(AppUser user) => SignedIn(user: user, accessToken: 't');

const everyRoute = [
  Routes.splash,
  Routes.welcome,
  Routes.login,
  Routes.register,
  Routes.changePassword,
  Routes.customer,
  Routes.driver,
  Routes.notSupported,
];

/// Where each location ends up: itself (allowed) or the redirect target.
String landing(AuthState state, String location) =>
    authRedirect(state, location) ?? location;

void main() {
  group('role of a user', () {
    test('customer, driver, and everyone else (web dashboard users)', () {
      expect(customer().role, AppRole.customer);
      expect(driver().role, AppRole.driver);
      expect(companyAdmin().role, AppRole.unsupported);
      expect(superAdmin().role, AppRole.unsupported);
      // A driver of a suspended company has no active driver membership.
      expect(driver(companyStatus: 'SUSPENDED').role, AppRole.unsupported);
    });
  });

  group('authRedirect', () {
    test('while restoring, everything waits on the splash screen', () {
      for (final r in everyRoute) {
        expect(landing(const AuthRestoring(), r), Routes.splash, reason: r);
      }
    });

    test('signed out: only welcome, login and register are reachable', () {
      for (final r in everyRoute) {
        final expected = Routes.public.contains(r) ? r : Routes.welcome;
        expect(landing(const SignedOut(), r), expected, reason: r);
      }
    });

    final cases = {
      'customer': (customer(), Routes.customer),
      'driver': (driver(), Routes.driver),
      'company admin': (companyAdmin(), Routes.notSupported),
      'super admin': (superAdmin(), Routes.notSupported),
    };
    cases.forEach((name, c) {
      test('$name: every route leads to their own shell only', () {
        for (final r in everyRoute) {
          expect(landing(signedIn(c.$1), r), c.$2, reason: r);
        }
        expect(landing(signedIn(c.$1), '${c.$2}/anything'), '${c.$2}/anything');
      });
    });

    test('a temporary password locks every route to change-password', () {
      for (final user in [
        driver(mustChange: true),
        customer(mustChange: true),
      ]) {
        for (final r in everyRoute) {
          expect(landing(signedIn(user), r), Routes.changePassword, reason: r);
        }
      }
    });

    test('a customer path prefix is not a driver path (no prefix tricks)', () {
      expect(landing(signedIn(customer()), '/customer-x'), Routes.customer);
      expect(landing(signedIn(driver()), '/drivers'), Routes.driver);
    });
  });
}
