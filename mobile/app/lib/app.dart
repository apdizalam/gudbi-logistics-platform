import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'core/design/theme.dart';
import 'core/l10n/l10n.dart';
import 'core/l10n/locale_controller.dart';
import 'core/router/app_router.dart';
import 'features/driver/application/location_sharing.dart';

/// Root widget. One app serves Customer and Driver; each role gets its own shell (core/router).
class GudbiApp extends ConsumerWidget {
  const GudbiApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // BR-07: location sharing must run on every driver screen. Riverpod pauses the
    // subscriptions of hidden widgets (the driver shell, under a job screen), so the
    // always-visible root keeps it subscribed. It is idle for anyone but a driver.
    ref.listen(locationSharingProvider, (_, _) {});
    return MaterialApp.router(
      onGenerateTitle: (context) => context.l10n.appTitle,
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light,
      locale: ref.watch(localeProvider),
      supportedLocales: supportedLocales,
      localizationsDelegates: localizationsDelegates,
      routerConfig: ref.watch(routerProvider),
    );
  }
}
