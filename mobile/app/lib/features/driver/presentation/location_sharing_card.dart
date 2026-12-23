import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/design/design_system.dart';
import '../../../core/l10n/l10n.dart';
import '../../../core/location/location_source.dart';
import '../application/location_sharing.dart';

/// FR-DRV-07 / PRV-01: says when the driver's location is being shared, and why it is
/// needed before the system permission is asked. Hidden while there is nothing to share.
class LocationSharingCard extends ConsumerWidget {
  const LocationSharingCard({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final state = ref.watch(locationSharingProvider);
    switch (state) {
      case SharingIdle() || SharingChecking():
        return const SizedBox.shrink();
      case SharingOn(:final delivery, :final lastSentAt):
        return _Card(
          key: const Key('sharing-on'),
          surface: GaarsiColors.orangeSurface,
          accent: GaarsiColors.orangeText,
          icon: LucideIcons.navigation,
          title: l10n.sharingOnTitle,
          body: l10n.sharingOnBody(delivery.trackingCode),
          footnote: lastSentAt == null
              ? null
              : l10n.sharingLastSent(
                  MaterialLocalizations.of(context)
                      .formatTimeOfDay(TimeOfDay.fromDateTime(lastSentAt)),
                ),
        );
      case SharingBlocked(:final access):
        final (body, action) = switch (access) {
          LocationAccess.blocked => (
            l10n.sharingBlockedBody,
            l10n.openSettings,
          ),
          LocationAccess.serviceOff => (
            l10n.sharingServiceOffBody,
            l10n.turnOnLocation,
          ),
          _ => (l10n.sharingPermissionBody, l10n.allowLocation),
        };
        return _Card(
          key: const Key('sharing-blocked'),
          surface: GaarsiColors.warningSurface,
          accent: GaarsiColors.warningText,
          icon: LucideIcons.mapPinOff,
          title: l10n.sharingPermissionTitle,
          body: body,
          action: GaarsiButton(
            key: const Key('sharing-allow'),
            label: action,
            icon: LucideIcons.mapPin,
            expand: false,
            onPressed: () => ref.read(locationSharingProvider.notifier).allow(),
          ),
        );
    }
  }
}

class _Card extends StatelessWidget {
  const _Card({
    super.key,
    required this.surface,
    required this.accent,
    required this.icon,
    required this.title,
    required this.body,
    this.footnote,
    this.action,
  });

  final Color surface;
  final Color accent;
  final IconData icon;
  final String title;
  final String body;
  final String? footnote;
  final Widget? action;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(top: GaarsiSpacing.md),
    child: DecoratedBox(
      decoration: BoxDecoration(
        color: surface,
        borderRadius: BorderRadius.circular(GaarsiRadius.lg),
      ),
      child: Padding(
        padding: const EdgeInsets.all(GaarsiSpacing.lg),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(icon, color: accent),
            const SizedBox(width: GaarsiSpacing.md),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: GaarsiTypography.h4.copyWith(color: accent),
                  ),
                  const SizedBox(height: GaarsiSpacing.xs),
                  Text(body, style: GaarsiTypography.bodySmall),
                  if (footnote != null) ...[
                    const SizedBox(height: GaarsiSpacing.xs),
                    Text(
                      footnote!,
                      style: GaarsiTypography.caption.copyWith(
                        color: GaarsiColors.slate600,
                      ),
                    ),
                  ],
                  if (action != null) ...[
                    const SizedBox(height: GaarsiSpacing.md),
                    action!,
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    ),
  );
}
