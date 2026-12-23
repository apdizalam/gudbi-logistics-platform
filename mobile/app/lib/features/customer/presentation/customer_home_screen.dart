import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/design/design_system.dart';
import '../../../core/l10n/l10n.dart';
import '../../../core/router/routes.dart';
import '../../auth/application/auth_controller.dart';
import '../../deliveries/application/my_deliveries.dart';
import '../../deliveries/presentation/delivery_list.dart';

/// Customer home (doc 10, "Customer dashboard"): greeting, the New delivery action and the
/// deliveries that are still in progress. Pull down to refresh.
class CustomerHomeScreen extends ConsumerWidget {
  const CustomerHomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final auth = ref.watch(authControllerProvider);
    final fullName = auth is SignedIn ? auth.user.fullName.trim() : '';
    final firstName = fullName.split(RegExp(r'\s+')).first;
    return RefreshIndicator(
      onRefresh: () => ref.refresh(myDeliveriesProvider.future),
      child: CustomScrollView(
        key: const Key('customer-home'),
        physics: const AlwaysScrollableScrollPhysics(),
        slivers: [
          SliverPadding(
            padding: const EdgeInsets.fromLTRB(
              GaarsiSpacing.lg,
              GaarsiSpacing.xl,
              GaarsiSpacing.lg,
              GaarsiSpacing.lg,
            ),
            sliver: SliverToBoxAdapter(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    l10n.greeting(firstName),
                    style: GaarsiTypography.h2.copyWith(
                      color: GaarsiColors.navy,
                    ),
                  ),
                  const SizedBox(height: GaarsiSpacing.xs),
                  Text(
                    l10n.customerHomeSubtitle,
                    style: GaarsiTypography.bodyMedium.copyWith(
                      color: GaarsiColors.slate600,
                    ),
                  ),
                  const SizedBox(height: GaarsiSpacing.lg),
                  GaarsiButton(
                    key: const Key('new-delivery'),
                    label: l10n.newDelivery,
                    icon: LucideIcons.plus,
                    onPressed: () => context.push(Routes.newDelivery),
                  ),
                  const SizedBox(height: GaarsiSpacing.xl),
                  Text(l10n.activeDeliveries, style: GaarsiTypography.h4),
                ],
              ),
            ),
          ),
          SliverPadding(
            padding: const EdgeInsets.fromLTRB(
              GaarsiSpacing.lg,
              0,
              GaarsiSpacing.lg,
              GaarsiSpacing.xl,
            ),
            sliver: DeliveryListSlivers(
              deliveries: ref.watch(activeDeliveriesProvider),
              emptyTitle: l10n.noActiveDeliveries,
              emptyBody: l10n.noActiveDeliveriesBody,
            ),
          ),
        ],
      ),
    );
  }
}
