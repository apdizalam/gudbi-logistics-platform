import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../features/auth/application/auth_controller.dart';
import '../../features/auth/presentation/account_not_supported_screen.dart';
import '../../features/auth/presentation/change_password_screen.dart';
import '../../features/auth/presentation/login_screen.dart';
import '../../features/auth/presentation/register_screen.dart';
import '../../features/auth/presentation/splash_screen.dart';
import '../../features/customer/presentation/customer_shell.dart';
import '../../features/deliveries/presentation/delivery_detail_screen.dart';
import '../../features/driver/presentation/driver_shell.dart';
import '../../features/home/presentation/home_screen.dart';
import '../../features/new_delivery/presentation/new_delivery_screen.dart';
import 'routes.dart';

/// App routes. Every navigation passes [authRedirect], which keeps each role in its own shell.
final routerProvider = Provider<GoRouter>((ref) {
  final auth = ValueNotifier<AuthState>(ref.read(authControllerProvider));
  ref.listen(authControllerProvider, (_, next) => auth.value = next);

  final router = GoRouter(
    initialLocation: Routes.splash,
    refreshListenable: auth,
    redirect: (context, state) => authRedirect(auth.value, state.uri.path),
    routes: [
      GoRoute(
        path: Routes.splash,
        builder: (context, state) => const SplashScreen(),
      ),
      GoRoute(
        path: Routes.welcome,
        builder: (context, state) => const HomeScreen(),
      ),
      GoRoute(
        path: Routes.login,
        builder: (context, state) => const LoginScreen(),
      ),
      GoRoute(
        path: Routes.register,
        builder: (context, state) => const RegisterScreen(),
      ),
      GoRoute(
        path: Routes.changePassword,
        builder: (context, state) => const ChangePasswordScreen(),
      ),
      GoRoute(
        path: Routes.customer,
        builder: (context, state) => const CustomerShell(),
      ),
      GoRoute(
        path: Routes.newDelivery,
        builder: (context, state) => const NewDeliveryScreen(),
      ),
      GoRoute(
        path: '${Routes.customer}/deliveries/:id',
        builder: (context, state) =>
            DeliveryDetailScreen(id: state.pathParameters['id']!),
      ),
      GoRoute(
        path: Routes.driver,
        builder: (context, state) => const DriverShell(),
      ),
      GoRoute(
        path: '${Routes.driver}/deliveries/:id',
        builder: (context, state) =>
            DeliveryDetailScreen(id: state.pathParameters['id']!),
      ),
      GoRoute(
        path: Routes.notSupported,
        builder: (context, state) => const AccountNotSupportedScreen(),
      ),
    ],
  );
  ref.onDispose(() {
    router.dispose();
    auth.dispose();
  });
  return router;
});
