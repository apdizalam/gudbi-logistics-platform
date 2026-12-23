import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/design/design_system.dart';
import '../../../core/l10n/l10n.dart';
import '../../auth/application/auth_controller.dart';
import '../../auth/presentation/widgets/auth_form.dart' show messageFor;
import '../../deliveries/presentation/delivery_list.dart';
import '../application/driver_dashboard.dart';
import 'location_sharing_card.dart';

/// Driver home (doc 10, "Driver dashboard"): greeting, the online/offline switch and today's
/// jobs. Pull down to refresh the jobs.
class DriverHomeScreen extends ConsumerWidget {
  const DriverHomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final auth = ref.watch(authControllerProvider);
    final fullName = auth is SignedIn ? auth.user.fullName.trim() : '';
    final online = ref.watch(availabilityProvider.select((a) => a.online));
    return RefreshIndicator(
      onRefresh: () => ref.refresh(driverJobsProvider.future),
      child: CustomScrollView(
        key: const Key('driver-home'),
        physics: const AlwaysScrollableScrollPhysics(),
        slivers: [
          SliverPadding(
            padding: const EdgeInsets.fromLTRB(
              GudbiSpacing.lg,
              GudbiSpacing.xl,
              GudbiSpacing.lg,
              GudbiSpacing.lg,
            ),
            sliver: SliverToBoxAdapter(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    l10n.greeting(fullName.split(RegExp(r'\s+')).first),
                    style: GudbiTypography.h2.copyWith(color: GudbiColors.navy),
                  ),
                  const SizedBox(height: GudbiSpacing.lg),
                  const AvailabilityCard(),
                  const LocationSharingCard(),
                  const SizedBox(height: GudbiSpacing.xl),
                  Text(l10n.todaysJobs, style: GudbiTypography.h4),
                ],
              ),
            ),
          ),
          SliverPadding(
            padding: const EdgeInsets.fromLTRB(
              GudbiSpacing.lg,
              0,
              GudbiSpacing.lg,
              GudbiSpacing.xl,
            ),
            sliver: DeliveryListSlivers(
              deliveries: ref.watch(todaysJobsProvider),
              emptyTitle: l10n.noJobs,
              emptyBody: online
                  ? l10n.noJobsOnlineBody
                  : l10n.noJobsOfflineBody,
              loadingText: l10n.jobsLoading,
              errorTitle: l10n.jobsLoadFailed,
              onRetry: () => ref.invalidate(driverJobsProvider),
            ),
          ),
        ],
      ),
    );
  }
}

/// The online/offline switch with what it means. Online uses the brand orange (motion and
/// action); offline stays neutral.
class AvailabilityCard extends ConsumerWidget {
  const AvailabilityCard({super.key});

  Future<void> _set(BuildContext context, WidgetRef ref, bool online) async {
    final l10n = context.l10n;
    final messenger = ScaffoldMessenger.of(context);
    try {
      await ref.read(availabilityProvider.notifier).set(online);
    } catch (e) {
      messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            key: const Key('availability-error'),
            content: Text(l10n.availabilityFailed(messageFor(l10n, e))),
          ),
        );
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final availability = ref.watch(availabilityProvider);
    final online = availability.online;
    return DecoratedBox(
      key: const Key('availability-card'),
      decoration: BoxDecoration(
        color: online ? GudbiColors.orangeSurface : GudbiColors.slate100,
        borderRadius: BorderRadius.circular(GudbiRadius.lg),
      ),
      child: Padding(
        padding: const EdgeInsets.all(GudbiSpacing.lg),
        child: Row(
          children: [
            Icon(
              online ? LucideIcons.radio : LucideIcons.moon,
              color: online ? GudbiColors.orangeText : GudbiColors.slate600,
            ),
            const SizedBox(width: GudbiSpacing.md),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    online ? l10n.availabilityOnline : l10n.availabilityOffline,
                    style: GudbiTypography.h4,
                  ),
                  const SizedBox(height: GudbiSpacing.xxs),
                  Text(
                    online
                        ? l10n.availabilityOnlineBody
                        : l10n.availabilityOfflineBody,
                    style: GudbiTypography.bodySmall.copyWith(
                      color: GudbiColors.slate600,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: GudbiSpacing.sm),
            if (availability.saving)
              const SizedBox.square(
                key: Key('availability-saving'),
                dimension: GudbiSizes.minTouchTarget,
                child: Padding(
                  padding: EdgeInsets.all(GudbiSpacing.md),
                  child: CircularProgressIndicator(strokeWidth: 3),
                ),
              )
            else
              Semantics(
                label: l10n.availabilitySwitch,
                child: Switch(
                  key: const Key('availability-switch'),
                  value: online,
                  activeThumbColor: GudbiColors.white,
                  activeTrackColor: GudbiColors.orangeText,
                  onChanged: (v) => _set(context, ref, v),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
