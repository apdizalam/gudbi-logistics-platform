import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/design/design_system.dart';
import '../../../core/design/gudbi_motion.dart';
import '../../../core/l10n/l10n.dart';
import '../../../core/router/routes.dart';
import '../../auth/application/auth_controller.dart';
import '../../deliveries/application/my_deliveries.dart';
import '../../deliveries/domain/delivery.dart';
import '../../deliveries/presentation/delivery_list.dart';

/// Customer home (doc 10, "Customer dashboard"): the brand scene with the customer's name,
/// Send a parcel, and the deliveries still in progress as cards to swipe through, each with
/// its status and what happens next. Pull down to refresh.
class CustomerHomeScreen extends ConsumerWidget {
  const CustomerHomeScreen({super.key, this.onAll});

  /// Opens the Deliveries tab.
  final VoidCallback? onAll;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final auth = ref.watch(authControllerProvider);
    final fullName = auth is SignedIn ? auth.user.fullName.trim() : '';
    final firstName = fullName.split(RegExp(r'\s+')).first;
    final active = ref.watch(activeDeliveriesProvider);
    final surface = Theme.of(context).scaffoldBackgroundColor;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: sceneOverlayStyle,
      child: RefreshIndicator(
        onRefresh: () => ref.refresh(myDeliveriesProvider.future),
        child: CustomScrollView(
          key: const Key('customer-home'),
          physics: const AlwaysScrollableScrollPhysics(),
          slivers: [
            SliverToBoxAdapter(
              child: ColoredBox(
                color: GudbiColors.night,
                child: Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 540),
                    child: Column(
                      children: [
                        SizedBox(
                          height: (MediaQuery.paddingOf(context).top - 32)
                              .clamp(0, 100)
                              .toDouble(),
                        ),
                        Stack(
                          children: [
                            const DeliveryScene(GudbiScene.home),
                            Positioned(
                              left: 0,
                              right: 0,
                              top: 38,
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  const GudbiSceneHeader(),
                                  const SizedBox(height: GudbiSpacing.md),
                                  Padding(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: GudbiSpacing.xl,
                                    ),
                                    child: FittedBox(
                                      fit: BoxFit.scaleDown,
                                      alignment:
                                          AlignmentDirectional.centerStart,
                                      child: Text(
                                        firstName.isEmpty
                                            ? l10n.greetingNoName
                                            : l10n.greeting(firstName),
                                        key: const Key('home-greeting'),
                                        maxLines: 1,
                                        style: GudbiTypography.h1.copyWith(
                                          color: GudbiColors.white,
                                          letterSpacing: -0.5,
                                        ),
                                      ),
                                    ),
                                  ),
                                  Padding(
                                    padding: const EdgeInsets.fromLTRB(
                                      GudbiSpacing.xl,
                                      GudbiSpacing.xs,
                                      GudbiSpacing.xl,
                                      0,
                                    ),
                                    child: Text(
                                      l10n.customerHomeSubtitle,
                                      style: GudbiTypography.bodyMedium
                                          .copyWith(
                                            color: GudbiColors.white,
                                            shadows: const [
                                              Shadow(
                                                blurRadius: 6,
                                                color: GudbiColors.night,
                                              ),
                                            ],
                                          ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            Positioned(
                              left: 0,
                              right: 0,
                              bottom: -1,
                              child: Container(
                                height: GudbiSpacing.xxl,
                                decoration: BoxDecoration(
                                  color: surface,
                                  borderRadius: const BorderRadius.vertical(
                                    top: Radius.circular(GudbiSpacing.xxl),
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: GudbiSpacing.lg,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    GudbiButton(
                      key: const Key('new-delivery'),
                      label: l10n.sendParcel,
                      icon: LucideIcons.plus,
                      onPressed: () => context.push(Routes.newDelivery),
                    ),
                    const SizedBox(height: GudbiSpacing.md),
                    Row(
                      children: [
                        Expanded(
                          child: Semantics(
                            header: true,
                            child: Text(
                              l10n.activeDeliveries,
                              style: GudbiTypography.h3.copyWith(
                                color: GudbiColors.navy,
                              ),
                            ),
                          ),
                        ),
                        if (onAll != null)
                          TextButton(
                            key: const Key('all-deliveries'),
                            onPressed: onAll,
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Text(l10n.viewAll),
                                const Icon(
                                  LucideIcons.chevronRight,
                                  size: GudbiSizes.iconSmall,
                                ),
                              ],
                            ),
                          ),
                      ],
                    ),
                    const SizedBox(height: GudbiSpacing.xs),
                  ],
                ),
              ),
            ),
            if (active case AsyncData(:final value) when value.isNotEmpty)
              SliverToBoxAdapter(child: _ActiveCards(value))
            else
              SliverPadding(
                padding: const EdgeInsets.symmetric(
                  horizontal: GudbiSpacing.lg,
                ),
                sliver: DeliveryListSlivers(
                  deliveries: active,
                  emptyTitle: l10n.noActiveDeliveries,
                  emptyBody: l10n.noActiveDeliveriesBody,
                ),
              ),
            const SliverToBoxAdapter(child: SizedBox(height: GudbiSpacing.lg)),
          ],
        ),
      ),
    );
  }
}

/// The active deliveries as cards to swipe through. The card on screen stays the same
/// delivery when the list refreshes.
class _ActiveCards extends StatefulWidget {
  const _ActiveCards(this.items);

  final List<Delivery> items;

  @override
  State<_ActiveCards> createState() => _ActiveCardsState();
}

class _ActiveCardsState extends State<_ActiveCards> {
  late final PageController _controller;
  int _index = 0;

  @override
  void initState() {
    super.initState();
    _controller = PageController(viewportFraction: .88, keepPage: false);
  }

  @override
  void didUpdateWidget(_ActiveCards oldWidget) {
    super.didUpdateWidget(oldWidget);
    final id = oldWidget.items[_index.clamp(0, oldWidget.items.length - 1)].id;
    final found = widget.items.indexWhere((d) => d.id == id);
    final target = found < 0 ? 0 : found;
    if (_index != target) {
      _index = target;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && _controller.hasClients) _controller.jumpToPage(target);
      });
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final scale = MediaQuery.textScalerOf(context).scale(16) / 16;
    final height = 262.0 + (scale - 1).clamp(0, 5) * 200;
    final reduced = MediaQuery.disableAnimationsOf(context);
    return Column(
      children: [
        SizedBox(
          height: height,
          child: Padding(
            padding: const EdgeInsetsDirectional.only(start: GudbiSpacing.lg),
            child: PageView.builder(
              key: const Key('active-cards'),
              controller: _controller,
              padEnds: false,
              itemCount: widget.items.length,
              onPageChanged: (index) => setState(() => _index = index),
              itemBuilder: (context, index) {
                final delivery = widget.items[index];
                return Padding(
                  padding: const EdgeInsetsDirectional.fromSTEB(4, 4, 10, 5),
                  child: TweenAnimationBuilder<double>(
                    key: ValueKey(delivery.id),
                    tween: Tween(begin: reduced ? 1 : 0, end: 1),
                    duration: reduced ? Duration.zero : GudbiMotion.slow,
                    curve: Curves.easeOut,
                    builder: (_, progress, child) => Transform.translate(
                      offset: Offset(0, 12 * (1 - progress)),
                      child: Opacity(opacity: progress, child: child),
                    ),
                    child: _ParcelCard(
                      delivery,
                      key: Key('delivery-${delivery.id}'),
                    ),
                  ),
                );
              },
            ),
          ),
        ),
        const SizedBox(height: GudbiSpacing.sm),
        PageMarks(_index, widget.items.length, onDark: false),
      ],
    );
  }
}

/// What happens next for an active delivery, as the customer sees it.
String nextStepFor(AppLocalizations l10n, Delivery d) => switch (d.status) {
  DeliveryStatus.pending => l10n.noDriverYet,
  DeliveryStatus.assigned => l10n.nextAssigned,
  DeliveryStatus.accepted => l10n.nextAccepted,
  DeliveryStatus.pickedUp => l10n.nextPickedUp,
  DeliveryStatus.inTransit => l10n.nextInTransit,
  DeliveryStatus.delivered => l10n.statusDelivered,
  DeliveryStatus.failed => l10n.statusFailed,
  DeliveryStatus.cancelled => l10n.statusCancelled,
};

class _ParcelCard extends StatelessWidget {
  const _ParcelCard(this.item, {super.key});

  final Delivery item;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final d = item;
    final status = d.status.label(l10n);
    final action = d.isTracked ? l10n.trackParcel : l10n.viewDetails;
    final company =
        d.companyName ??
        MaterialLocalizations.of(context).formatMediumDate(d.createdAt);
    final badge = StatusPillStyle.of(d.status);
    final small = GudbiTypography.caption.copyWith(color: GudbiColors.slate600);
    final strong = GudbiTypography.button.copyWith(color: GudbiColors.navy);
    Widget place(IconData icon, Color color, String title, String text) => Row(
      children: [
        Icon(icon, size: GudbiSizes.iconMedium, color: color),
        const SizedBox(width: GudbiSpacing.md),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: small,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
              Text(
                text,
                style: strong,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ],
          ),
        ),
      ],
    );
    void open() => context.push(Routes.customerDelivery(d.id));
    return Semantics(
      button: true,
      label: [
        if (d.isDemo) l10n.demoBadge,
        l10n.deliveryCardLabel(
          d.trackingCode,
          status,
          d.pickupText,
          d.dropoffText,
        ),
        nextStepFor(l10n, d),
        company,
        action,
      ].join(', '),
      onTap: open,
      excludeSemantics: true,
      child: Material(
        color: GudbiColors.white,
        clipBehavior: Clip.antiAlias,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(GudbiRadius.xl),
          side: const BorderSide(color: GudbiColors.slate200),
        ),
        child: InkWell(
          onTap: open,
          child: Padding(
            padding: const EdgeInsets.all(GudbiSpacing.md + 2),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Row(
                  children: [
                    Container(
                      width: 40,
                      height: 42,
                      decoration: BoxDecoration(
                        color: GudbiColors.orangeSurface,
                        borderRadius: BorderRadius.circular(GudbiRadius.md),
                      ),
                      child: const Icon(
                        LucideIcons.package,
                        color: GudbiColors.orangeText,
                      ),
                    ),
                    const SizedBox(width: GudbiSpacing.sm),
                    Expanded(
                      flex: 6,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            d.trackingCode,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: strong,
                          ),
                          Text(
                            d.isDemo ? '${l10n.demoBadge} · $company' : company,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: small,
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: GudbiSpacing.xs),
                    Flexible(
                      flex: 5,
                      child: Container(
                        key: const Key('card-status'),
                        padding: const EdgeInsets.symmetric(
                          horizontal: GudbiSpacing.sm,
                          vertical: 6,
                        ),
                        decoration: BoxDecoration(
                          color: badge.background,
                          borderRadius: BorderRadius.circular(GudbiRadius.full),
                        ),
                        child: Text(
                          status,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          textAlign: TextAlign.center,
                          style: small.copyWith(
                            color: badge.foreground,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
                Text(
                  nextStepFor(l10n, d),
                  key: const Key('card-next-step'),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: GudbiTypography.bodySmall.copyWith(
                    color: GudbiColors.slate600,
                  ),
                ),
                place(
                  LucideIcons.circleDot,
                  GudbiColors.navy,
                  l10n.pickup,
                  d.pickupText,
                ),
                place(
                  LucideIcons.mapPin,
                  GudbiColors.orangeText,
                  l10n.destination,
                  d.dropoffText,
                ),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: GudbiSpacing.sm,
                    vertical: GudbiSpacing.md,
                  ),
                  decoration: BoxDecoration(
                    color: GudbiColors.navy,
                    borderRadius: BorderRadius.circular(GudbiRadius.md),
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(
                        d.isTracked
                            ? LucideIcons.navigation
                            : LucideIcons.package,
                        color: GudbiColors.white,
                        size: GudbiSizes.iconSmall,
                      ),
                      const SizedBox(width: GudbiSpacing.sm),
                      Flexible(
                        child: Text(
                          action,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: strong.copyWith(color: GudbiColors.white),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
