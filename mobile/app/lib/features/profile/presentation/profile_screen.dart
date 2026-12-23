import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/design/design_system.dart';
import '../../../core/l10n/l10n.dart';
import '../../../core/l10n/language_switch.dart';
import '../../auth/application/auth_controller.dart';
import '../../auth/presentation/widgets/auth_form.dart';
import '../../deliveries/presentation/delivery_list.dart';
import '../../driver/application/driver_profile.dart';
import '../../driver/domain/driver_profile.dart';
import '../../driver/presentation/vehicle_edit_screen.dart';

/// The Profile tab of both shells: who is signed in, language and log out. Drivers also see
/// their company and vehicle, and can edit the vehicle (FR-DRV-02).
class ProfileScreen extends ConsumerWidget {
  const ProfileScreen({super.key, this.driver = false});

  final bool driver;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authControllerProvider);
    if (auth is! SignedIn) return const SizedBox.shrink();
    final l10n = context.l10n;
    final user = auth.user;
    final companies = user.memberships
        .where((m) => m.role == 'DRIVER')
        .map((m) => m.companyName)
        .join(', ');
    return ListView(
      key: const Key('profile-screen'),
      padding: const EdgeInsets.all(GaarsiSpacing.xl),
      children: [
        _Identity(
          name: user.fullName,
          phone: user.phone,
          role: driver ? l10n.driverFor(companies) : l10n.roleCustomer,
        ),
        if (driver) ...[
          const SizedBox(height: GaarsiSpacing.sm),
          Text(
            l10n.driverContactNote,
            key: const Key('profile-contact-note'),
            style: GaarsiTypography.caption,
          ),
          const SizedBox(height: GaarsiSpacing.xl),
          const _VehicleSection(),
        ],
        const SizedBox(height: GaarsiSpacing.xl),
        Text(l10n.languageLabel, style: GaarsiTypography.label),
        const SizedBox(height: GaarsiSpacing.sm),
        const LanguageSwitch(),
        const SizedBox(height: GaarsiSpacing.xxl),
        GaarsiButton(
          key: const Key('profile-logout'),
          label: l10n.logOut,
          icon: LucideIcons.logOut,
          variant: GaarsiButtonVariant.secondary,
          onPressed: () => _confirmLogOut(context, ref),
        ),
      ],
    );
  }

  Future<void> _confirmLogOut(BuildContext context, WidgetRef ref) async {
    final l10n = context.l10n;
    final yes = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        key: const Key('logout-dialog'),
        title: Text(l10n.logOutConfirmTitle),
        content: Text(l10n.logOutConfirmBody),
        actions: [
          TextButton(
            key: const Key('logout-cancel'),
            onPressed: () => Navigator.of(context).pop(false),
            child: Text(l10n.cancel),
          ),
          TextButton(
            key: const Key('logout-confirm'),
            onPressed: () => Navigator.of(context).pop(true),
            child: Text(l10n.logOut),
          ),
        ],
      ),
    );
    if (yes ?? false) {
      await ref.read(authControllerProvider.notifier).signOut();
    }
  }
}

class _Identity extends StatelessWidget {
  const _Identity({
    required this.name,
    required this.phone,
    required this.role,
  });

  final String name;
  final String phone;
  final String role;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Row(
      children: [
        ExcludeSemantics(
          child: CircleAvatar(
            key: const Key('profile-avatar'),
            radius: 32,
            backgroundColor: GaarsiColors.navy,
            foregroundColor: GaarsiColors.white,
            child: Text(
              initialsOf(name),
              style: text.titleLarge?.copyWith(color: GaarsiColors.white),
            ),
          ),
        ),
        const SizedBox(width: GaarsiSpacing.lg),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                name,
                key: const Key('profile-name'),
                style: text.headlineSmall,
              ),
              const SizedBox(height: GaarsiSpacing.xs),
              Text(
                phone,
                key: const Key('profile-phone'),
                style: text.bodyMedium,
              ),
              const SizedBox(height: GaarsiSpacing.xs),
              Text(
                role,
                key: const Key('profile-role'),
                style: GaarsiTypography.caption,
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _VehicleSection extends ConsumerWidget {
  const _VehicleSection();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final profile = ref.watch(driverProfileProvider);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(l10n.vehicleTitle, style: GaarsiTypography.label),
        const SizedBox(height: GaarsiSpacing.sm),
        switch (profile) {
          AsyncValue(:final value?) => GaarsiCard(
            key: const Key('vehicle-card'),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _Row(
                  icon: LucideIcons.bike,
                  label: l10n.vehicleTypeLabel,
                  value: value.vehicleType,
                  valueKey: const Key('vehicle-type'),
                ),
                const SizedBox(height: GaarsiSpacing.md),
                _Row(
                  icon: LucideIcons.rectangleHorizontal,
                  label: l10n.plateLabel,
                  value: value.plateNumber ?? l10n.plateNotSet,
                  valueKey: const Key('vehicle-plate'),
                ),
                const SizedBox(height: GaarsiSpacing.lg),
                GaarsiButton(
                  key: const Key('vehicle-edit'),
                  label: l10n.editVehicle,
                  icon: LucideIcons.pencil,
                  variant: GaarsiButtonVariant.secondary,
                  onPressed: () => _edit(context, value),
                ),
              ],
            ),
          ),
          AsyncError(:final error) => ListMessage(
            key: const Key('vehicle-error'),
            icon: LucideIcons.cloudOff,
            iconColor: GaarsiColors.errorText,
            title: l10n.vehicleLoadFailed,
            body: messageFor(l10n, error),
            action: GaarsiButton(
              key: const Key('vehicle-retry'),
              label: l10n.tryAgain,
              icon: LucideIcons.refreshCw,
              variant: GaarsiButtonVariant.secondary,
              expand: false,
              onPressed: () => ref.invalidate(driverProfileProvider),
            ),
          ),
          _ => Padding(
            key: const Key('vehicle-loading'),
            padding: const EdgeInsets.all(GaarsiSpacing.lg),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                const SizedBox.square(
                  dimension: 20,
                  child: CircularProgressIndicator(strokeWidth: 2),
                ),
                const SizedBox(width: GaarsiSpacing.md),
                Flexible(child: Text(l10n.vehicleLoading)),
              ],
            ),
          ),
        },
      ],
    );
  }

  Future<void> _edit(BuildContext context, DriverProfile current) async {
    final saved = await Navigator.of(context).push<bool>(
      MaterialPageRoute(builder: (_) => VehicleEditScreen(current: current)),
    );
    if ((saved ?? false) && context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          key: const Key('vehicle-saved'),
          content: Text(context.l10n.vehicleSaved),
        ),
      );
    }
  }
}

class _Row extends StatelessWidget {
  const _Row({
    required this.icon,
    required this.label,
    required this.value,
    required this.valueKey,
  });

  final IconData icon;
  final String label;
  final String value;
  final Key valueKey;

  @override
  Widget build(BuildContext context) => Row(
    children: [
      Icon(icon, size: 20, color: GaarsiColors.slate600),
      const SizedBox(width: GaarsiSpacing.md),
      Expanded(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(label, style: GaarsiTypography.caption),
            Text(
              value,
              key: valueKey,
              style: Theme.of(context).textTheme.bodyLarge,
            ),
          ],
        ),
      ),
    ],
  );
}
