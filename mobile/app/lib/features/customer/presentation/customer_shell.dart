import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/design/design_system.dart';
import '../../../core/l10n/l10n.dart';
import '../../../core/l10n/language_switch.dart';
import '../../deliveries/application/live_tracking.dart';

import '../../profile/presentation/profile_screen.dart';
import '../../history/data/history_repository.dart';
import '../../history/presentation/history_screen.dart';
import 'customer_home_screen.dart';

/// The customer's own shell: Home, Deliveries and Profile.
class CustomerShell extends ConsumerStatefulWidget {
  const CustomerShell({super.key});

  @override
  ConsumerState<CustomerShell> createState() => _CustomerShellState();
}

class _CustomerShellState extends ConsumerState<CustomerShell> {
  int _tab = 0;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    // Real-time pushes keep the lists and open deliveries current.
    ref.watch(realtimeSyncProvider);
    final body = switch (_tab) {
      0 => CustomerHomeScreen(onAll: () => setState(() => _tab = 1)),
      1 => const HistoryScreen(role: HistoryRole.customer),
      _ => const ProfileScreen(),
    };
    return Scaffold(
      key: const Key('customer-shell'),
      // Home draws its own header over the brand scene. One language control per screen:
      // Profile has its own switch, so the menu is only on Deliveries.
      appBar: _tab == 0
          ? null
          : AppBar(
              title: Text(l10n.appTitle),
              actions: [if (_tab == 1) const LanguageMenuButton()],
            ),
      body: body,
      bottomNavigationBar: GudbiBottomNav(
        selectedIndex: _tab,
        onSelected: (i) => setState(() => _tab = i),
        items: [
          GudbiNavItem(
            key: const Key('nav-home'),
            icon: LucideIcons.house,
            label: l10n.navHome,
          ),
          GudbiNavItem(
            key: const Key('nav-deliveries'),
            icon: LucideIcons.package,
            label: l10n.navDeliveries,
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
