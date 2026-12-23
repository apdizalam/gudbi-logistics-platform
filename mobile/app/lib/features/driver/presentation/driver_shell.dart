import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/design/design_system.dart';
import '../../../core/l10n/l10n.dart';
import '../../../core/l10n/language_switch.dart';
import '../../deliveries/application/live_tracking.dart';
import '../application/location_sharing.dart';
import '../../profile/presentation/profile_screen.dart';
import '../../history/data/history_repository.dart';
import '../../history/presentation/history_screen.dart';
import 'driver_home_screen.dart';

/// The driver's own shell: Jobs (home), History and Profile.
class DriverShell extends ConsumerStatefulWidget {
  const DriverShell({super.key});

  @override
  ConsumerState<DriverShell> createState() => _DriverShellState();
}

class _DriverShellState extends ConsumerState<DriverShell> {
  int _tab = 0;
  // Back from the system settings: check the location permission again.
  late final AppLifecycleListener _lifecycle;

  @override
  void initState() {
    super.initState();
    _lifecycle = AppLifecycleListener(
      onResume: () => ref.read(locationSharingProvider.notifier).recheck(),
    );
  }

  @override
  void dispose() {
    _lifecycle.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    // Real-time pushes keep the lists and open deliveries current.
    ref.watch(realtimeSyncProvider);
    // BR-07: sharing runs while the driver is anywhere in the app, not just on Jobs.
    ref.watch(locationSharingProvider);
    final body = switch (_tab) {
      0 => const DriverHomeScreen(),
      1 => const HistoryScreen(role: HistoryRole.driver),
      _ => const ProfileScreen(driver: true),
    };
    return Scaffold(
      key: const Key('driver-shell'),
      appBar: AppBar(
        title: Text(l10n.driverAppBar),
        // One language control per screen: Profile has its own switch.
        actions: [if (_tab != 2) const LanguageMenuButton()],
      ),
      body: body,
      bottomNavigationBar: GudbiBottomNav(
        selectedIndex: _tab,
        onSelected: (i) => setState(() => _tab = i),
        items: [
          GudbiNavItem(
            key: const Key('nav-jobs'),
            icon: LucideIcons.truck,
            label: l10n.navAssignments,
          ),
          GudbiNavItem(
            key: const Key('nav-history'),
            icon: LucideIcons.history,
            label: l10n.navHistory,
          ),
          GudbiNavItem(
            key: const Key('nav-profile'),
            icon: LucideIcons.user,
            label: l10n.navProfile,
          ),
        ],
      ),
    );
  }
}
