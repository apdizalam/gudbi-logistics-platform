import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/design/design_system.dart';
import '../../../core/l10n/l10n.dart';
import '../../../core/map/gudbi_map.dart';
import '../../../core/map/vehicle_kind.dart';
import '../../../core/realtime/realtime.dart';
import '../../auth/application/auth_controller.dart';
import '../../auth/domain/auth_models.dart';
import '../../auth/presentation/widgets/auth_form.dart' show messageFor;
import '../application/delivery_detail.dart';
import '../application/live_route.dart';
import '../application/live_tracking.dart';
import '../domain/delivery.dart';
import 'delivered_receipt.dart';
import 'delivery_stepper.dart';
import 'delivery_list.dart' show ListMessage;
import 'live_tracking_map.dart';

/// Money as the backend sends it: "3.50 USD".
String formatFee(num amount, String currency) =>
    '${amount.toStringAsFixed(2)} $currency';

/// One delivery for its customer or its driver (FR-CUS-04/05, FR-DRV-04..08): map, progress,
/// people, route, parcel and timeline, with the actions the viewer may take now.
class DeliveryDetailScreen extends ConsumerWidget {
  const DeliveryDetailScreen({super.key, required this.id});

  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final detail = ref.watch(deliveryDetailProvider(id));
    final auth = ref.watch(authControllerProvider);
    final isDriver = auth is SignedIn && auth.user.role == AppRole.driver;
    final delivery = detail.value;
    if (delivery != null && delivery.isActive) {
      ref.read(deliveryCelebrationsProvider).sawActive(delivery.id);
    }
    return Scaffold(
      key: const Key('delivery-detail'),
      appBar: AppBar(
        title: Text(delivery?.trackingCode ?? l10n.deliveryDetailTitle),
      ),
      body: switch (detail) {
        AsyncValue(hasValue: true, :final value?)
            when value.isTracked &&
                value.pickupPoint != null &&
                value.dropoffPoint != null =>
          _TrackingLayout(delivery: value, isDriver: isDriver),
        AsyncValue(hasValue: true, :final value?) => RefreshIndicator(
          onRefresh: () => ref.refresh(deliveryDetailProvider(id).future),
          child: _Body(delivery: value, isDriver: isDriver),
        ),
        AsyncError(:final error) => ListMessage(
          key: const Key('detail-error'),
          icon: LucideIcons.cloudOff,
          iconColor: GudbiColors.errorText,
          title: l10n.detailLoadFailed,
          body: _errorText(l10n, error),
          action: GudbiButton(
            key: const Key('detail-retry'),
            label: l10n.tryAgain,
            icon: LucideIcons.refreshCw,
            variant: GudbiButtonVariant.secondary,
            expand: false,
            onPressed: () => ref.invalidate(deliveryDetailProvider(id)),
          ),
        ),
        _ => const Center(
          key: Key('detail-loading'),
          child: CircularProgressIndicator(),
        ),
      },
      bottomNavigationBar: delivery == null
          ? null
          : _Actions(delivery: delivery, isDriver: isDriver),
    );
  }
}

/// Text for a failed delivery action or load.
String _errorText(AppLocalizations l10n, Object error) {
  if (error is ApiException) {
    switch (error.code) {
      case 'INVALID_TRANSITION':
      case 'ALREADY_ACCEPTED':
      case 'ALREADY_TAKEN':
        return l10n.errorStatusChanged;
      case 'NOT_FOUND':
        return l10n.errorNotFound;
      case 'OUTSIDE_SERVICE_AREA':
        return l10n.errorOutsideArea;
      case 'COMPANY_NOT_AVAILABLE':
        return l10n.errorCompanyUnavailable;
    }
  }
  return messageFor(l10n, error);
}

class _Body extends ConsumerWidget {
  const _Body({required this.delivery, required this.isDriver});

  final Delivery delivery;
  final bool isDriver;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final d = delivery;
    const gap = SizedBox(height: GudbiSpacing.md);
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.all(GudbiSpacing.lg),
      children: [
        if (d.isDemo) ...[_DemoBanner(), gap],
        if (d.pickupPoint != null && d.dropoffPoint != null) ...[
          _RouteMap(pickup: d.pickupPoint!, dropoff: d.dropoffPoint!),
          gap,
        ],
        if (d.status == DeliveryStatus.delivered) ...[
          _Receipt(key: ValueKey('receipt-${d.id}'), delivery: d),
          gap,
        ],
        _ProgressCard(delivery: d),
        gap,
        _PersonFor(delivery: d, isDriver: isDriver),
        gap,
        ..._details(context, d),
        gap,
        _Timeline(id: d.id),
        const SizedBox(height: GudbiSpacing.xl),
      ],
    );
  }
}

/// Route and parcel cards, shared by both layouts.
List<Widget> _details(BuildContext context, Delivery d) {
  final l10n = context.l10n;
  const gap = SizedBox(height: GudbiSpacing.md);
  return [
    _Section(
      title: l10n.routeTitle,
      children: [
        _Line(
          icon: LucideIcons.mapPin,
          label: l10n.pickup,
          value: d.pickupText,
          detail: d.pickupLandmark,
        ),
        _Line(
          icon: LucideIcons.flag,
          label: l10n.destination,
          value: d.dropoffText,
          detail: d.dropoffLandmark,
        ),
        if (d.distanceM != null)
          _Line(
            icon: LucideIcons.route,
            label: l10n.routeTitle,
            value: l10n.distanceKm((d.distanceM! / 1000).toStringAsFixed(1)),
          ),
      ],
    ),
    gap,
    _Section(
      title: l10n.parcelTitle,
      children: [
        _Line(
          icon: LucideIcons.package,
          label: l10n.reviewParcel,
          value: d.parcelDescription ?? '',
        ),
        _Line(
          icon: LucideIcons.user,
          label: l10n.reviewRecipient,
          value: [?d.recipientName, ?d.recipientPhone].join(' · '),
        ),
        if (d.notes != null && d.notes!.isNotEmpty)
          _Line(
            icon: LucideIcons.notebookPen,
            label: l10n.reviewNotes,
            value: d.notes!,
          ),
        if (d.feeAmount != null && d.currency != null)
          _Line(
            icon: LucideIcons.banknote,
            label: l10n.feeLabel,
            value: formatFee(d.feeAmount!, d.currency!),
            detail: l10n.cashOnDelivery,
          ),
        if (d.companyName != null)
          _Line(
            icon: LucideIcons.building2,
            label: l10n.reviewCompany,
            value: d.companyName!,
          ),
      ],
    ),
  ];
}

/// The person the viewer deals with: the customer for the driver, the driver (with their
/// vehicle) for the customer. Call and Message open the phone's own apps.
class _PersonFor extends StatelessWidget {
  const _PersonFor({required this.delivery, required this.isDriver});

  final Delivery delivery;
  final bool isDriver;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final d = delivery;
    if (isDriver) {
      return _PersonCard(
        key: const Key('customer-card'),
        title: l10n.customerTitle,
        icon: LucideIcons.user,
        name: d.customerName ?? d.recipientName ?? '',
        lines: [?d.customerPhone],
        phone: d.isActive ? d.customerPhone : null,
      );
    }
    final kind = VehicleKind.fromLabel(d.driver?.vehicleType);
    return _PersonCard(
      key: const Key('driver-card'),
      title: l10n.driverTitle,
      icon: d.driver == null ? LucideIcons.user : kind.icon,
      name: d.driver?.fullName,
      badge: d.driver == null ? null : kind.icon,
      lines: [
        if (d.driver != null)
          [?d.driver!.vehicleType, ?d.driver!.plateNumber].join(' · '),
      ],
      phone: d.isActive ? d.driver?.phone : null,
      empty: d.isActive ? l10n.noDriverYet : null,
    );
  }
}

/// FR-CUS-04 / FR-DRV-06: an active delivery on the road. The live map takes the screen;
/// a sheet over its lower part carries the estimate, the person, the progress and the
/// details, and can be dragged up for more.
class _TrackingLayout extends ConsumerStatefulWidget {
  const _TrackingLayout({required this.delivery, required this.isDriver});

  final Delivery delivery;
  final bool isDriver;

  @override
  ConsumerState<_TrackingLayout> createState() => _TrackingLayoutState();
}

class _TrackingLayoutState extends ConsumerState<_TrackingLayout> {
  static const _initial = .38;
  static const _min = .2;
  static const _max = .92;
  ValueNotifier<double>? _inset;
  double _height = 0;

  @override
  void dispose() {
    _inset?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final d = widget.delivery;
    return LayoutBuilder(
      builder: (context, box) {
        _height = box.maxHeight;
        final inset = _inset ??= ValueNotifier(_height * _initial);
        return NotificationListener<DraggableScrollableNotification>(
          onNotification: (n) {
            // The part of the map the sheet covers, at most the resting height, so
            // framing does not jump while the sheet is pulled up to read.
            inset.value = _height * n.extent.clamp(_min, _initial);
            return false;
          },
          child: Stack(
            children: [
              Positioned.fill(
                child: LiveTrackingMap(
                  key: ValueKey('live-${d.id}'),
                  delivery: d,
                  forDriver: widget.isDriver,
                  bottomInset: inset,
                ),
              ),
              DraggableScrollableSheet(
                key: const Key('tracking-sheet'),
                initialChildSize: _initial,
                minChildSize: _min,
                maxChildSize: _max,
                snap: true,
                snapSizes: const [_initial],
                builder: (context, scroll) => _Sheet(
                  scroll: scroll,
                  delivery: d,
                  isDriver: widget.isDriver,
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

class _Sheet extends ConsumerWidget {
  const _Sheet({
    required this.scroll,
    required this.delivery,
    required this.isDriver,
  });

  final ScrollController scroll;
  final Delivery delivery;
  final bool isDriver;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final d = delivery;
    const gap = SizedBox(height: GudbiSpacing.md);
    final position = ref.watch(liveTrackingProvider(d.id));
    final route = ref.watch(liveRouteProvider(d.id));
    final connected = ref.watch(realtimeConnectedProvider).value ?? false;
    return DecoratedBox(
      decoration: const BoxDecoration(
        color: GudbiColors.slate50,
        borderRadius: BorderRadius.vertical(
          top: Radius.circular(GudbiRadius.xl),
        ),
        boxShadow: [
          BoxShadow(
            color: GudbiColors.markerShadow,
            blurRadius: 16,
            offset: Offset(0, -2),
          ),
        ],
      ),
      child: ListView(
        controller: scroll,
        padding: const EdgeInsets.fromLTRB(
          GudbiSpacing.lg,
          0,
          GudbiSpacing.lg,
          GudbiSpacing.xl,
        ),
        children: [
          Semantics(
            label: l10n.sheetHandle,
            child: Center(
              child: Container(
                margin: const EdgeInsets.symmetric(vertical: GudbiSpacing.sm),
                width: 40,
                height: 5,
                decoration: BoxDecoration(
                  color: GudbiColors.slate200,
                  borderRadius: BorderRadius.circular(GudbiRadius.full),
                ),
              ),
            ),
          ),
          GudbiCard(
            key: const Key('progress-card'),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: TrackingPanel(
                        position: position,
                        state: route,
                        connected: connected,
                        leg: legFor(d.status),
                        card: false,
                      ),
                    ),
                    const SizedBox(width: GudbiSpacing.sm),
                    StatusPill(d.status),
                  ],
                ),
                if (isDriver) ...[
                  const SizedBox(height: GudbiSpacing.xs),
                  Text(
                    l10n.noTurnGuidance,
                    key: const Key('no-turn-guidance'),
                    style: GudbiTypography.caption.copyWith(
                      color: GudbiColors.slate600,
                    ),
                  ),
                ],
              ],
            ),
          ),
          gap,
          if (d.isDemo) ...[_DemoBanner(), gap],
          _PersonFor(delivery: d, isDriver: isDriver),
          gap,
          _StepperCard(delivery: d),
          gap,
          ..._details(context, d),
          gap,
          _Timeline(id: d.id),
        ],
      ),
    );
  }
}

/// The automatic timeline: the stepper from the delivery's status and recorded events.
class _StepperCard extends ConsumerWidget {
  const _StepperCard({required this.delivery});

  final Delivery delivery;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final events = ref.watch(deliveryEventsProvider(delivery.id)).value ?? [];
    return GudbiCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(context.l10n.progressTitle, style: GudbiTypography.h4),
          const SizedBox(height: GudbiSpacing.md),
          DeliveryStepper(steps: stepsFor(delivery, events)),
        ],
      ),
    );
  }
}

class _DemoBanner extends StatelessWidget {
  @override
  Widget build(BuildContext context) => DecoratedBox(
    key: const Key('demo-banner'),
    decoration: BoxDecoration(
      color: GudbiColors.warningSurface,
      borderRadius: BorderRadius.circular(GudbiRadius.md),
    ),
    child: Padding(
      padding: const EdgeInsets.all(GudbiSpacing.md),
      child: Row(
        children: [
          const Icon(LucideIcons.flaskConical, color: GudbiColors.warningText),
          const SizedBox(width: GudbiSpacing.sm),
          Expanded(
            child: Text(
              context.l10n.demoRecordBanner,
              style: GudbiTypography.bodySmall.copyWith(
                color: GudbiColors.warningText,
              ),
            ),
          ),
        ],
      ),
    ),
  );
}

/// Pickup (navy pin) and destination (orange flag), framed together, before a driver is on
/// the way. The dashed line only links the two places; it is not a route.
class _RouteMap extends StatelessWidget {
  const _RouteMap({required this.pickup, required this.dropoff});

  final LatLng pickup;
  final LatLng dropoff;

  static Marker _marker(LatLng p, IconData icon, Color color) => Marker(
    point: p,
    width: 40,
    height: 40,
    alignment: Alignment.topCenter,
    child: DecoratedBox(
      decoration: BoxDecoration(
        color: GudbiColors.white,
        shape: BoxShape.circle,
        border: Border.all(color: color, width: 2),
      ),
      child: Icon(icon, color: color, size: GudbiSizes.iconMedium),
    ),
  );

  @override
  Widget build(BuildContext context) => ClipRRect(
    borderRadius: BorderRadius.circular(GudbiRadius.lg),
    child: SizedBox(
      key: const Key('route-map'),
      height: 240,
      child: GudbiMap(
        options: gudbiMapOptions(
          initialCameraFit: CameraFit.bounds(
            bounds: LatLngBounds.fromPoints([pickup, dropoff]),
            padding: const EdgeInsets.all(GudbiSpacing.xxxl),
            maxZoom: 16,
          ),
          interactionOptions: const InteractionOptions(
            flags:
                InteractiveFlag.drag |
                InteractiveFlag.pinchZoom |
                InteractiveFlag.pinchMove |
                InteractiveFlag.doubleTapZoom,
          ),
        ),
        children: [
          PolylineLayer(
            polylines: [
              Polyline(
                points: [pickup, dropoff],
                color: GudbiColors.navy,
                strokeWidth: 3,
                pattern: StrokePattern.dashed(segments: const [10, 8]),
              ),
            ],
          ),
          MarkerLayer(
            markers: [
              _marker(pickup, LucideIcons.mapPin, GudbiColors.navy),
              _marker(dropoff, LucideIcons.flag, GudbiColors.orangeText),
            ],
          ),
        ],
      ),
    ),
  );
}

/// The delivered receipt. It celebrates only if this session saw the delivery active and the
/// server then confirmed it delivered; reopened later, it is still.
class _Receipt extends ConsumerStatefulWidget {
  const _Receipt({super.key, required this.delivery});

  final Delivery delivery;

  @override
  ConsumerState<_Receipt> createState() => _ReceiptState();
}

class _ReceiptState extends ConsumerState<_Receipt> {
  late final bool _celebrate = ref
      .read(deliveryCelebrationsProvider)
      .shouldCelebrate(widget.delivery.id);

  @override
  Widget build(BuildContext context) => DeliveredReceipt(
    destination: widget.delivery.dropoffText,
    celebrate: _celebrate,
  );
}

/// The status pill and the automatic timeline (BR-01), and what ended the delivery.
class _ProgressCard extends ConsumerWidget {
  const _ProgressCard({required this.delivery});

  final Delivery delivery;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final d = delivery;
    final events = ref.watch(deliveryEventsProvider(d.id)).value ?? [];
    final ended = switch (d.status) {
      DeliveryStatus.cancelled => l10n.deliveryCancelledBody,
      DeliveryStatus.failed => l10n.deliveryFailedBody(d.failureReason ?? ''),
      DeliveryStatus.delivered => l10n.deliveredBody,
      _ => null,
    };
    return GudbiCard(
      key: const Key('progress-card'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(l10n.progressTitle, style: GudbiTypography.h4),
              ),
              StatusPill(d.status),
            ],
          ),
          const SizedBox(height: GudbiSpacing.md),
          DeliveryStepper(steps: stepsFor(d, events)),
          if (ended != null) ...[
            const SizedBox(height: GudbiSpacing.md),
            Text(
              ended,
              key: const Key('progress-ended'),
              style: GudbiTypography.bodyMedium,
            ),
          ],
          if (d.isActive) ...[
            const SizedBox(height: GudbiSpacing.sm),
            Row(
              children: [
                const Icon(
                  LucideIcons.refreshCw,
                  size: GudbiSizes.iconSmall,
                  color: GudbiColors.slate500,
                ),
                const SizedBox(width: GudbiSpacing.xs),
                Flexible(
                  child: Text(
                    l10n.liveUpdating,
                    style: GudbiTypography.caption.copyWith(
                      color: GudbiColors.slate600,
                    ),
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

/// Opens the phone's dialer or messages app for [phone].
Future<void> _contact(BuildContext context, String scheme, String phone) async {
  final messenger = ScaffoldMessenger.of(context);
  final failed = context.l10n.contactFailed;
  var opened = false;
  try {
    opened = await launchUrl(Uri(scheme: scheme, path: phone));
  } catch (_) {
    opened = false;
  }
  if (!opened) {
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(failed)));
  }
}

/// "Omar Driver" → "OD".
String initialsOf(String name) {
  final words = name.trim().split(RegExp(r'\s+')).where((w) => w.isNotEmpty);
  return words.take(2).map((w) => w.characters.first.toUpperCase()).join();
}

class _PersonCard extends StatelessWidget {
  const _PersonCard({
    super.key,
    required this.title,
    required this.icon,
    required this.name,
    this.lines = const [],
    this.empty,
    this.phone,
    this.badge,
  });

  final String title;
  final IconData icon;
  final String? name;
  final List<String> lines;
  final String? empty;

  /// Shown as Call and Message while the delivery is active.
  final String? phone;

  /// A small icon on the avatar (the driver's vehicle).
  final IconData? badge;

  @override
  Widget build(BuildContext context) {
    if (name == null && empty == null) return const SizedBox.shrink();
    final l10n = context.l10n;
    final initials = name == null ? '' : initialsOf(name!);
    return GudbiCard(
      child: Column(
        children: [
          Row(
            children: [
              Stack(
                clipBehavior: Clip.none,
                children: [
                  CircleAvatar(
                    radius: 24,
                    backgroundColor: GudbiColors.navySurface,
                    child: initials.isEmpty
                        ? Icon(icon, color: GudbiColors.navy)
                        : Text(
                            initials,
                            style: GudbiTypography.h4.copyWith(
                              color: GudbiColors.navy,
                            ),
                          ),
                  ),
                  if (badge != null)
                    Positioned(
                      right: -4,
                      bottom: -4,
                      child: Container(
                        padding: const EdgeInsets.all(GudbiSpacing.xs),
                        decoration: BoxDecoration(
                          color: GudbiColors.orange,
                          shape: BoxShape.circle,
                          border: Border.all(
                            color: GudbiColors.white,
                            width: 2,
                          ),
                        ),
                        child: Icon(
                          badge,
                          size: GudbiSizes.iconSmall - 2,
                          color: GudbiColors.navy,
                        ),
                      ),
                    ),
                ],
              ),
              const SizedBox(width: GudbiSpacing.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: GudbiTypography.caption.copyWith(
                        color: GudbiColors.slate600,
                      ),
                    ),
                    Text(
                      name ?? empty!,
                      style: name == null
                          ? GudbiTypography.bodyMedium.copyWith(
                              color: GudbiColors.slate600,
                            )
                          : GudbiTypography.h4,
                    ),
                    for (final line in lines)
                      if (line.isNotEmpty)
                        Text(line, style: GudbiTypography.bodySmall),
                  ],
                ),
              ),
            ],
          ),
          if (phone != null && phone!.isNotEmpty) ...[
            const SizedBox(height: GudbiSpacing.md),
            Row(
              children: [
                Expanded(
                  child: GudbiButton(
                    key: const Key('contact-call'),
                    label: l10n.callAction,
                    icon: LucideIcons.phone,
                    variant: GudbiButtonVariant.secondary,
                    onPressed: () => _contact(context, 'tel', phone!),
                  ),
                ),
                const SizedBox(width: GudbiSpacing.sm),
                Expanded(
                  child: GudbiButton(
                    key: const Key('contact-message'),
                    label: l10n.messageAction,
                    icon: LucideIcons.messageCircle,
                    variant: GudbiButtonVariant.secondary,
                    onPressed: () => _contact(context, 'sms', phone!),
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

class _Section extends StatelessWidget {
  const _Section({required this.title, required this.children});

  final String title;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => GudbiCard(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(title, style: GudbiTypography.h4),
        for (final child in children) ...[
          const SizedBox(height: GudbiSpacing.md),
          child,
        ],
      ],
    ),
  );
}

class _Line extends StatelessWidget {
  const _Line({
    required this.icon,
    required this.label,
    required this.value,
    this.detail,
  });

  final IconData icon;
  final String label;
  final String value;
  final String? detail;

  @override
  Widget build(BuildContext context) => Row(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Icon(icon, color: GudbiColors.slate500, size: GudbiSizes.iconMedium),
      const SizedBox(width: GudbiSpacing.md),
      Expanded(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              label,
              style: GudbiTypography.caption.copyWith(
                color: GudbiColors.slate600,
              ),
            ),
            Text(value, style: GudbiTypography.bodyMedium),
            if (detail != null && detail!.isNotEmpty)
              Text(
                detail!,
                style: GudbiTypography.bodySmall.copyWith(
                  color: GudbiColors.slate600,
                ),
              ),
          ],
        ),
      ),
    ],
  );
}

class _Timeline extends ConsumerWidget {
  const _Timeline({required this.id});

  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final events = ref.watch(deliveryEventsProvider(id));
    final time = MaterialLocalizations.of(context);
    return GudbiCard(
      padding: EdgeInsets.zero,
      child: Theme(
        data: Theme.of(context)
            .copyWith(dividerColor: GudbiColors.white.withValues(alpha: 0)),
        child: ExpansionTile(
          key: const Key('history-toggle'),
          tilePadding: const EdgeInsets.symmetric(horizontal: GudbiSpacing.lg),
          childrenPadding: const EdgeInsets.fromLTRB(
            GudbiSpacing.lg,
            0,
            GudbiSpacing.lg,
            GudbiSpacing.lg,
          ),
          leading: const Icon(LucideIcons.history, color: GudbiColors.slate600),
          title: Text(l10n.timelineAllEvents, style: GudbiTypography.h4),
          children: [
            switch (events) {
              AsyncValue(hasValue: true, :final value?) when value.isEmpty =>
                Text(l10n.timelineEmpty),
              AsyncValue(hasValue: true, :final value?) => Column(
                key: const Key('timeline'),
                children: [
                  for (final (i, e) in value.reversed.indexed)
                    _TimelineRow(
                      event: e,
                      first: i == 0,
                      last: i == value.length - 1,
                      when:
                          '${time.formatMediumDate(e.createdAt.toLocal())} · '
                          '${time.formatTimeOfDay(TimeOfDay.fromDateTime(e.createdAt.toLocal()))}',
                    ),
                ],
              ),
              AsyncError(:final error) => Text(
                messageFor(l10n, error),
                style: GudbiTypography.bodySmall.copyWith(
                  color: GudbiColors.errorText,
                ),
              ),
              _ => const LinearProgressIndicator(),
            },
          ],
        ),
      ),
    );
  }
}

class _TimelineRow extends StatelessWidget {
  const _TimelineRow({
    required this.event,
    required this.first,
    required this.last,
    required this.when,
  });

  final DeliveryEvent event;
  final bool first;
  final bool last;
  final String when;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final style = StatusPillStyle.of(event.toStatus);
    final by = event.actorName == null
        ? l10n.timelineSystem
        : l10n.timelineBy(event.actorName!);
    final meta = [when, by].join(' · ');
    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SizedBox(
            width: 28,
            child: Column(
              children: [
                Container(
                  width: 28,
                  height: 28,
                  decoration: BoxDecoration(
                    color: first ? style.background : GudbiColors.slate100,
                    shape: BoxShape.circle,
                  ),
                  child: Icon(
                    style.icon,
                    size: GudbiSizes.iconSmall,
                    color: first ? style.foreground : GudbiColors.slate500,
                  ),
                ),
                if (!last)
                  Expanded(
                    child: Container(width: 2, color: GudbiColors.slate200),
                  ),
              ],
            ),
          ),
          const SizedBox(width: GudbiSpacing.md),
          Expanded(
            child: Padding(
              padding: EdgeInsets.only(bottom: last ? 0 : GudbiSpacing.lg),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    event.toStatus.label(l10n),
                    style: GudbiTypography.bodyMedium.copyWith(
                      fontWeight: first ? FontWeight.w700 : null,
                    ),
                  ),
                  Text(
                    meta,
                    style: GudbiTypography.caption.copyWith(
                      color: GudbiColors.slate600,
                    ),
                  ),
                  if (event.note != null && event.note!.isNotEmpty)
                    Text(event.note!, style: GudbiTypography.bodySmall),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// The actions the viewer may take now, pinned to the bottom.
class _Actions extends ConsumerStatefulWidget {
  const _Actions({required this.delivery, required this.isDriver});

  final Delivery delivery;
  final bool isDriver;

  @override
  ConsumerState<_Actions> createState() => _ActionsState();
}

class _ActionsState extends ConsumerState<_Actions> {
  bool _busy = false;

  Future<void> _run(Future<void> Function() action, String done) async {
    final l10n = context.l10n;
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _busy = true);
    try {
      await action();
      messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(done)));
    } catch (e) {
      messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            key: const Key('action-error'),
            content: Text(_errorText(l10n, e)),
          ),
        );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<bool> _confirm(
    String title,
    String body,
    String yes,
    String no,
  ) async =>
      await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: Text(title),
          content: Text(body),
          actions: [
            TextButton(
              key: const Key('dialog-no'),
              onPressed: () => Navigator.pop(context, false),
              child: Text(no),
            ),
            TextButton(
              key: const Key('dialog-yes'),
              onPressed: () => Navigator.pop(context, true),
              child: Text(yes),
            ),
          ],
        ),
      ) ??
      false;

  /// Asks for one line of text; null when the driver backs out.
  Future<String?> _ask({
    required String title,
    required String label,
    required String confirm,
    String? hint,
    int minLength = 0,
  }) => showDialog<String>(
    context: context,
    builder: (context) => _TextPrompt(
      title: title,
      label: label,
      confirm: confirm,
      hint: hint,
      minLength: minLength,
    ),
  );

  List<Widget> _driverButtons(AppLocalizations l10n, DeliveryActions actions) {
    final d = widget.delivery;
    GudbiButton button(
      String key,
      String label,
      IconData icon,
      VoidCallback onPressed, {
      GudbiButtonVariant variant = GudbiButtonVariant.primary,
    }) => GudbiButton(
      key: Key(key),
      label: label,
      icon: icon,
      variant: variant,
      loading: _busy && variant == GudbiButtonVariant.primary,
      onPressed: _busy ? null : onPressed,
    );

    final fail = button(
      'action-failed',
      l10n.markFailed,
      LucideIcons.circleX,
      () async {
        final reason = await _ask(
          title: l10n.failReasonTitle,
          label: l10n.failReasonLabel,
          hint: l10n.failReasonHint,
          confirm: l10n.confirmFailed,
          minLength: 3,
        );
        if (reason == null) return;
        await _run(
          () => actions.setStatus(d.id, DeliveryStatus.failed, reason: reason),
          l10n.statusSaved,
        );
      },
      variant: GudbiButtonVariant.secondary,
    );

    return switch (d.status) {
      DeliveryStatus.assigned => [
        button(
          'action-accept',
          l10n.acceptJob,
          LucideIcons.check,
          () => _run(() => actions.accept(d.id), l10n.jobAccepted),
        ),
        button('action-decline', l10n.declineJob, LucideIcons.x, () async {
          final yes = await _confirm(
            l10n.declineConfirmTitle,
            l10n.declineConfirmBody,
            l10n.declineJob,
            l10n.cancel,
          );
          if (!yes || !mounted) return;
          await _run(() => actions.decline(d.id), l10n.jobDeclined);
          if (mounted) Navigator.of(context).maybePop();
        }, variant: GudbiButtonVariant.secondary),
      ],
      DeliveryStatus.accepted => [
        button(
          'action-picked-up',
          l10n.markPickedUp,
          LucideIcons.packageCheck,
          () => _run(
            () => actions.setStatus(d.id, DeliveryStatus.pickedUp),
            l10n.statusSaved,
          ),
        ),
      ],
      DeliveryStatus.pickedUp => [
        button(
          'action-in-transit',
          l10n.markInTransit,
          LucideIcons.navigation,
          () => _run(
            () => actions.setStatus(d.id, DeliveryStatus.inTransit),
            l10n.statusSaved,
          ),
        ),
        fail,
      ],
      DeliveryStatus.inTransit => [
        button(
          'action-delivered',
          l10n.markDelivered,
          LucideIcons.circleCheck,
          () async {
            final who = await _ask(
              title: l10n.receivedByTitle,
              label: l10n.receivedByLabel,
              confirm: l10n.confirmDelivered,
            );
            if (who == null) return;
            await _run(
              () => actions.setStatus(
                d.id,
                DeliveryStatus.delivered,
                receivedBy: who.isEmpty ? null : who,
              ),
              l10n.statusSaved,
            );
          },
        ),
        fail,
      ],
      _ => const [],
    };
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final actions = ref.read(deliveryActionsProvider);
    final d = widget.delivery;
    final buttons = widget.isDriver
        ? _driverButtons(l10n, actions)
        : [
            if (d.customerCanCancel)
              GudbiButton(
                key: const Key('action-cancel'),
                label: l10n.cancelDelivery,
                icon: LucideIcons.ban,
                variant: GudbiButtonVariant.danger,
                loading: _busy,
                onPressed: _busy
                    ? null
                    : () async {
                        final yes = await _confirm(
                          l10n.cancelConfirmTitle,
                          l10n.cancelConfirmBody,
                          l10n.cancelDelivery,
                          l10n.keepDelivery,
                        );
                        if (!yes) return;
                        await _run(
                          () => actions.cancel(d.id),
                          l10n.deliveryCancelledToast,
                        );
                      },
              ),
          ];
    if (buttons.isEmpty) return const SizedBox.shrink();
    return Material(
      color: GudbiColors.white,
      elevation: 8,
      child: SafeArea(
        minimum: const EdgeInsets.all(GudbiSpacing.lg),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            for (final (i, b) in buttons.indexed) ...[
              if (i > 0) const SizedBox(height: GudbiSpacing.sm),
              b,
            ],
          ],
        ),
      ),
    );
  }
}

/// A dialog with one text field; pops the trimmed text, or null on Cancel.
class _TextPrompt extends StatefulWidget {
  const _TextPrompt({
    required this.title,
    required this.label,
    required this.confirm,
    this.hint,
    this.minLength = 0,
  });

  final String title;
  final String label;
  final String confirm;
  final String? hint;
  final int minLength;

  @override
  State<_TextPrompt> createState() => _TextPromptState();
}

class _TextPromptState extends State<_TextPrompt> {
  final _controller = TextEditingController();
  final _form = GlobalKey<FormState>();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return AlertDialog(
      title: Text(widget.title),
      content: Form(
        key: _form,
        child: TextFormField(
          key: const Key('dialog-field'),
          controller: _controller,
          autofocus: true,
          maxLength: 120,
          decoration: InputDecoration(
            labelText: widget.label,
            hintText: widget.hint,
          ),
          validator: (v) => (v ?? '').trim().length < widget.minLength
              ? l10n.failReasonTooShort
              : null,
        ),
      ),
      actions: [
        TextButton(
          key: const Key('dialog-no'),
          onPressed: () => Navigator.pop(context),
          child: Text(l10n.cancel),
        ),
        TextButton(
          key: const Key('dialog-yes'),
          onPressed: () {
            if (_form.currentState!.validate()) {
              Navigator.pop(context, _controller.text.trim());
            }
          },
          child: Text(widget.confirm),
        ),
      ],
    );
  }
}
