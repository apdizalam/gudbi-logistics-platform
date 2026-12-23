import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/design/design_system.dart';
import '../../../core/l10n/l10n.dart';
import '../../../core/router/routes.dart';
import '../../auth/application/auth_controller.dart';
import '../../auth/domain/auth_models.dart';
import '../../auth/presentation/widgets/auth_form.dart' show messageFor;
import '../application/my_deliveries.dart';
import '../domain/delivery.dart';

/// One delivery: tracking code, status pill, pickup and destination, company and date.
/// Tapping opens the delivery in the viewer's own shell.
class DeliveryCard extends ConsumerWidget {
  const DeliveryCard(this.delivery, {super.key});

  final Delivery delivery;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authControllerProvider);
    final isDriver = auth is SignedIn && auth.user.role == AppRole.driver;
    final l10n = context.l10n;
    final d = delivery;
    final date = MaterialLocalizations.of(context)
        .formatMediumDate(d.createdAt);
    final meta = [?d.companyName, date].join(' · ');
    return GaarsiCard(
      onTap: () => context.push(
        isDriver ? Routes.driverDelivery(d.id) : Routes.customerDelivery(d.id),
      ),
      semanticLabel: l10n.deliveryCardLabel(
        d.trackingCode,
        d.status.label(l10n),
        d.pickupText,
        d.dropoffText,
      ),
      child: ExcludeSemantics(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    d.trackingCode,
                    style: GaarsiTypography.codeText.copyWith(
                      color: GaarsiColors.navy,
                    ),
                  ),
                ),
                if (d.isDemo) ...[
                  const _DemoBadge(),
                  const SizedBox(width: GaarsiSpacing.xs),
                ],
                StatusPill(d.status),
              ],
            ),
            const SizedBox(height: GaarsiSpacing.md),
            _Place(
              icon: LucideIcons.mapPin,
              label: l10n.deliveryFrom,
              text: d.pickupText,
            ),
            const SizedBox(height: GaarsiSpacing.sm),
            _Place(
              icon: LucideIcons.flag,
              label: l10n.deliveryTo,
              text: d.dropoffText,
            ),
            const SizedBox(height: GaarsiSpacing.md),
            Text(
              meta,
              style: GaarsiTypography.caption.copyWith(
                color: GaarsiColors.slate600,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Marks a demonstration record in lists.
class _DemoBadge extends StatelessWidget {
  const _DemoBadge();

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: GaarsiColors.warningSurface,
      borderRadius: BorderRadius.circular(GaarsiRadius.full),
    ),
    child: Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: GaarsiSpacing.sm,
        vertical: GaarsiSpacing.xxs,
      ),
      child: Text(
        context.l10n.demoBadge,
        style: GaarsiTypography.caption.copyWith(
          color: GaarsiColors.warningText,
          fontWeight: FontWeight.w600,
        ),
      ),
    ),
  );
}

class _Place extends StatelessWidget {
  const _Place({required this.icon, required this.label, required this.text});

  final IconData icon;
  final String label;
  final String text;

  @override
  Widget build(BuildContext context) => Row(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Icon(icon, size: GaarsiSizes.iconMedium, color: GaarsiColors.slate500),
      const SizedBox(width: GaarsiSpacing.sm),
      Expanded(
        child: Text.rich(
          TextSpan(
            children: [
              TextSpan(
                text: '$label  ',
                style: GaarsiTypography.caption.copyWith(
                  color: GaarsiColors.slate600,
                ),
              ),
              TextSpan(text: text, style: GaarsiTypography.bodySmall),
            ],
          ),
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
        ),
      ),
    ],
  );
}

/// Centered icon, title and text: used for the empty and error states of a list.
class ListMessage extends StatelessWidget {
  const ListMessage({
    super.key,
    required this.icon,
    required this.title,
    this.body,
    this.action,
    this.iconColor = GaarsiColors.slate500,
  });

  final IconData icon;
  final String title;
  final String? body;
  final Widget? action;
  final Color iconColor;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(
      horizontal: GaarsiSpacing.lg,
      vertical: GaarsiSpacing.xxl,
    ),
    child: Column(
      children: [
        Icon(icon, size: GaarsiSpacing.xxxl, color: iconColor),
        const SizedBox(height: GaarsiSpacing.md),
        Text(title, style: GaarsiTypography.h4, textAlign: TextAlign.center),
        if (body != null) ...[
          const SizedBox(height: GaarsiSpacing.xs),
          Text(
            body!,
            style: GaarsiTypography.bodySmall.copyWith(
              color: GaarsiColors.slate600,
            ),
            textAlign: TextAlign.center,
          ),
        ],
        if (action != null) ...[
          const SizedBox(height: GaarsiSpacing.lg),
          action!,
        ],
      ],
    ),
  );
}

/// A delivery list with its loading, error and empty states, as slivers. The customer's
/// lists use the defaults; the driver's job list passes its own texts and [onRetry].
class DeliveryListSlivers extends ConsumerWidget {
  const DeliveryListSlivers({
    super.key,
    required this.deliveries,
    required this.emptyTitle,
    required this.emptyBody,
    this.loadingText,
    this.errorTitle,
    this.onRetry,
  });

  final AsyncValue<List<Delivery>> deliveries;
  final String emptyTitle;
  final String emptyBody;

  /// Defaults to "Loading your deliveries...".
  final String? loadingText;

  /// Defaults to "Could not load your deliveries.".
  final String? errorTitle;

  /// Defaults to reloading the customer's deliveries.
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    Widget one(Widget child) => SliverToBoxAdapter(child: child);
    return switch (deliveries) {
      // First load, or "Try again" after an error: show the spinner, not the old error.
      AsyncValue(isLoading: true, hasValue: false) => one(_loading(l10n)),
      AsyncData(:final value) when value.isEmpty => one(
        ListMessage(
          key: const Key('deliveries-empty'),
          icon: LucideIcons.packageOpen,
          title: emptyTitle,
          body: emptyBody,
        ),
      ),
      AsyncData(:final value) => SliverList.separated(
        itemCount: value.length,
        separatorBuilder: (_, _) => const SizedBox(height: GaarsiSpacing.sm),
        itemBuilder: (_, i) =>
            DeliveryCard(value[i], key: Key('delivery-${value[i].id}')),
      ),
      AsyncError(:final error) => one(
        ListMessage(
          key: const Key('deliveries-error'),
          icon: LucideIcons.cloudOff,
          iconColor: GaarsiColors.errorText,
          title: errorTitle ?? l10n.deliveriesLoadFailed,
          body: messageFor(l10n, error),
          action: GaarsiButton(
            key: const Key('deliveries-retry'),
            label: l10n.tryAgain,
            icon: LucideIcons.refreshCw,
            variant: GaarsiButtonVariant.secondary,
            expand: false,
            onPressed: onRetry ?? () => ref.invalidate(myDeliveriesProvider),
          ),
        ),
      ),
      _ => one(_loading(l10n)),
    };
  }

  Widget _loading(AppLocalizations l10n) => Padding(
    key: const Key('deliveries-loading'),
    padding: const EdgeInsets.symmetric(vertical: GaarsiSpacing.xxl),
    child: Column(
      children: [
        const CircularProgressIndicator(),
        const SizedBox(height: GaarsiSpacing.md),
        Text(
          loadingText ?? l10n.deliveriesLoading,
          style: GaarsiTypography.bodySmall.copyWith(
            color: GaarsiColors.slate600,
          ),
        ),
      ],
    ),
  );
}
