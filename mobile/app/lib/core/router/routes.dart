import '../../features/auth/application/auth_controller.dart';
import '../../features/auth/domain/auth_models.dart';

abstract final class Routes {
  static const splash = '/splash';
  static const welcome = '/welcome';
  static const login = '/login';
  static const register = '/register';
  static const changePassword = '/change-password';
  static const customer = '/customer';
  static const newDelivery = '/customer/new-delivery';
  static const driver = '/driver';
  static const notSupported = '/account-not-supported';

  /// A delivery's own screen, inside each role's shell.
  static String customerDelivery(String id) => '$customer/deliveries/$id';
  static String driverDelivery(String id) => '$driver/deliveries/$id';

  static const public = {welcome, login, register};

  /// Each role's own shell.
  static String homeFor(AppRole role) => switch (role) {
    AppRole.customer => customer,
    AppRole.driver => driver,
    AppRole.unsupported => notSupported,
  };
}

/// Where a user may be. Returns the place to send them, or null to stay.
///
/// Signed-out users see only the public screens; a temporary password must be replaced first;
/// every signed-in role is kept inside its own shell, so a customer can never open the driver
/// shell and the other way round.
String? authRedirect(AuthState auth, String location) {
  switch (auth) {
    case AuthRestoring():
      return location == Routes.splash ? null : Routes.splash;
    case SignedOut():
      return Routes.public.contains(location) ? null : Routes.welcome;
    case SignedIn(:final user):
      if (user.mustChangePassword) {
        return location == Routes.changePassword ? null : Routes.changePassword;
      }
      final home = Routes.homeFor(user.role);
      return location == home || location.startsWith('$home/') ? null : home;
  }
}
