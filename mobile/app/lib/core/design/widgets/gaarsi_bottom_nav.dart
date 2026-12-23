import 'package:material_ui/material_ui.dart';

/// One destination in [GaarsiBottomNav].
class GaarsiNavItem {
  const GaarsiNavItem({
    required this.icon,
    required this.label,
    this.selectedIcon,
    this.key,
  });

  final IconData icon;
  final IconData? selectedIcon;
  final String label;
  final Key? key;
}

/// Bottom navigation for the app shells: navy when selected, slate otherwise, labels always
/// visible, each destination at least 48 dp.
class GaarsiBottomNav extends StatelessWidget {
  const GaarsiBottomNav({
    super.key,
    required this.items,
    required this.selectedIndex,
    required this.onSelected,
  }) : assert(items.length >= 2 && items.length <= 5);

  final List<GaarsiNavItem> items;
  final int selectedIndex;
  final ValueChanged<int> onSelected;

  @override
  Widget build(BuildContext context) {
    return NavigationBar(
      selectedIndex: selectedIndex,
      onDestinationSelected: onSelected,
      labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
      destinations: [
        for (final item in items)
          NavigationDestination(
            key: item.key,
            icon: Icon(item.icon),
            selectedIcon: Icon(item.selectedIcon ?? item.icon),
            label: item.label,
          ),
      ],
    );
  }
}
