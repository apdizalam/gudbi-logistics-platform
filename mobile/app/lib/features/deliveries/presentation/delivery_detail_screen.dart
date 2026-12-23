import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/design/design_system.dart';
import '../../../core/l10n/l10n.dart';
import '../../../core/map/gaarsi_map.dart';
import '../../auth/application/auth_controller.dart';
import '../../auth/domain/auth_models.dart';
import '../../auth/presentation/widgets/auth_form.dart' show messageFor;
import '../../../core/realtime/realtime.dart';
import '../application/delivery_detail.dart';
import '../application/live_tracking.dart';
import '../domain/delivery.dart';
import 'delivery_list.dart' show ListMessage;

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
    return Scaffold(
      key: const Key('delivery-detail'),
      appBar: AppBar(
        title: Text(delivery?.trackingCode ?? l10n.deliveryDetailTitle),
      ),
      body: switch (detail) {
        AsyncValue(hasValue: true, :final value?) => RefreshIndicator(
          onRefresh: () => ref.refresh(deliveryDetailProvider(id).future),
          child: _Body(delivery: value, isDriver: isDriver),
        ),
        AsyncError(:final error) => ListMessage(
          key: const Key('detail-error'),
          icon: LucideIcons.cloudOff,
          iconColor: GaarsiColors.errorText,
          title: l10n.detailLoadFailed,
          body: _errorText(l10n, error),
          action: GaarsiButton(
            key: const Key('detail-retry'),
            label: l10n.tryAgain,
            icon: LucideIcons.refreshCw,
            variant: GaarsiButtonVariant.secondary,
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
    final l10n = context.l10n;
    final d = delivery;
    const gap = SizedBox(height: GaarsiSpacing.md);
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.all(GaarsiSpacing.lg),
      children: [
        if (d.isDemo) ...[_DemoBanner(), gap],
        if (d.pickupPoint != null && d.dropoffPoint != null) ...[
          if (d.isTracked)
            _LiveRouteMap(delivery: d)
          else
            _RouteMap(pickup: d.pickupPoint!, dropoff: d.dropoffPoint!),
          gap,
        ],
        _ProgressCard(delivery: d),
        gap,
        if (isDriver)
          _PersonCard(
            key: const Key('customer-card'),
            title: l10n.customerTitle,
            icon: LucideIcons.user,
            name: d.customerName ?? d.recipientName ?? '',
            lines: [?d.customerPhone],
          )
        else
          _PersonCard(
            key: const Key('driver-card'),
            title: l10n.driverTitle,
            icon: LucideIcons.bike,
            name: d.driver?.fullName,
            lines: [
              if (d.driver != null)
                [?d.driver!.vehicleType, ?d.driver!.plateNumber].join(' · '),
              ?d.driver?.phone,
            ],
            empty: d.isActive ? l10n.noDriverYet : null,
          ),
        gap,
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
                value: l10n.distanceKm(
                  (d.distanceM! / 1000).toStringAsFixed(1),
                ),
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
        gap,
        _Timeline(id: d.id),
        const SizedBox(height: GaarsiSpacing.xl),
      ],
    );
  }
}

class _DemoBanner extends StatelessWidget {
  @override
  Widget build(BuildContext context) => DecoratedBox(
    key: const Key('demo-banner'),
    decoration: BoxDecoration(
      color: GaarsiColors.warningSurface,
      borderRadius: BorderRadius.circular(GaarsiRadius.md),
    ),
    child: Padding(
      padding: const EdgeInsets.all(GaarsiSpacing.md),
      child: Row(
        children: [
          const Icon(LucideIcons.flaskConical, color: GaarsiColors.warningText),
          const SizedBox(width: GaarsiSpacing.sm),
          Expanded(
            child: Text(
              context.l10n.demoRecordBanner,
              style: GaarsiTypography.bodySmall.copyWith(
                color: GaarsiColors.warningText,
              ),
            ),
          ),
        ],
      ),
    ),
  );
}

/// Pickup (navy pin) and destination (orange flag), framed together, with the driver's
/// live position when there is one (FR-CUS-04).
class _RouteMap extends StatelessWidget {
  const _RouteMap({
    required this.pickup,
    required this.dropoff,
    this.driver,
    this.live = false,
  });

  final LatLng pickup;
  final LatLng dropoff;
  final DriverPosition? driver;
  final bool live;

  static Marker _marker(LatLng p, IconData icon, Color color) => Marker(
    point: p,
    width: 40,
    height: 40,
    alignment: Alignment.topCenter,
    child: DecoratedBox(
      decoration: BoxDecoration(
        color: GaarsiColors.white,
        shape: BoxShape.circle,
        border: Border.all(color: color, width: 2),
      ),
      child: Icon(icon, color: color, size: GaarsiSizes.iconMedium),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final driver = this.driver;
    return ClipRRect(
      borderRadius: BorderRadius.circular(GaarsiRadius.lg),
      child: SizedBox(
        key: const Key('route-map'),
        height: 240,
        child: Stack(
          children: [
            Positioned.fill(
              child: GaarsiMap(
                options: MapOptions(
                  initialCameraFit: CameraFit.bounds(
                    bounds: LatLngBounds.fromPoints([
                      pickup,
                      dropoff,
                      ?driver?.point,
                    ]),
                    padding: const EdgeInsets.all(GaarsiSpacing.xxxl),
                    maxZoom: 16,
                  ),
                  interactionOptions: const InteractionOptions(
                    flags: InteractiveFlag.drag | InteractiveFlag.pinchZoom,
                  ),
                ),
                children: [
                  PolylineLayer(
                    polylines: [
                      Polyline(
                        points: [pickup, dropoff],
                        color: GaarsiColors.navy,
                        strokeWidth: 3,
                        pattern: StrokePattern.dashed(segments: const [10, 8]),
                      ),
                    ],
                  ),
                  MarkerLayer(
                    markers: [
                      _marker(pickup, LucideIcons.mapPin, GaarsiColors.navy),
                      _marker(
                        dropoff,
                        LucideIcons.flag,
                        GaarsiColors.orangeText,
                      ),
                    ],
                  ),
                  if (driver != null)
                    // The marker glides to each new position instead of jumping.
                    TweenAnimationBuilder<LatLng>(
                      tween: _LatLngTween(end: driver.point),
                      duration: const Duration(milliseconds: 900),
                      curve: Curves.easeInOut,
                      builder: (context, point, _) => MarkerLayer(
                        markers: [
                          Marker(
                            key: const Key('driver-marker'),
                            point: point,
                            width: 44,
                            height: 44,
                            child: Semantics(
                              label: context.l10n.driverOnMap,
                              child: DecoratedBox(
                                decoration: BoxDecoration(
                                  color: GaarsiColors.navy,
                                  shape: BoxShape.circle,
                                  border: Border.all(
                                    color: GaarsiColors.orange,
                                    width: 3,
                                  ),
                                  boxShadow: [
                                    BoxShadow(
                                      color: GaarsiColors.slate900.withValues(
                                        alpha: 0.2,
                                      ),
                                      blurRadius: 6,
                                      offset: const Offset(0, 2),
                                    ),
                                  ],
                                ),
                                child: const Icon(
                                  LucideIcons.bike,
                                  color: GaarsiColors.white,
                                  size: GaarsiSizes.iconMedium,
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                ],
              ),
            ),
            if (live)
              Positioned(
                top: GaarsiSpacing.sm,
                left: GaarsiSpacing.sm,
                child: _LiveBadge(key: const Key('live-badge')),
              ),
          ],
        ),
      ),
    );
  }
}

class _LatLngTween extends Tween<LatLng> {
  _LatLngTween({required LatLng end}) : super(begin: end, end: end);

  @override
  LatLng lerp(double t) => LatLng(
    begin!.latitude + (end!.latitude - begin!.latitude) * t,
    begin!.longitude + (end!.longitude - begin!.longitude) * t,
  );
}

class _LiveBadge extends StatelessWidget {
  const _LiveBadge({super.key});

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: GaarsiColors.navy,
      borderRadius: BorderRadius.circular(GaarsiRadius.full),
    ),
    child: Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: GaarsiSpacing.sm,
        vertical: GaarsiSpacing.xs,
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          const DecoratedBox(
            decoration: BoxDecoration(
              color: GaarsiColors.orange,
              shape: BoxShape.circle,
            ),
            child: SizedBox(width: 8, height: 8),
          ),
          const SizedBox(width: GaarsiSpacing.xs),
          Text(
            context.l10n.liveBadge,
            style: GaarsiTypography.caption.copyWith(color: GaarsiColors.white),
          ),
        ],
      ),
    ),
  );
}

/// The route with the driver following it live, and a line on how fresh the position is.
class _LiveRouteMap extends ConsumerWidget {
  const _LiveRouteMap({required this.delivery});

  final Delivery delivery;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final position = ref.watch(liveTrackingProvider(delivery.id));
    final connected = ref.watch(realtimeConnectedProvider).value ?? false;
    final String caption;
    if (!connected) {
      caption = l10n.liveConnectionLost;
    } else if (position == null) {
      caption = l10n.waitingForDriverPosition;
    } else {
      caption = l10n.driverSeenAt(
        MaterialLocalizations.of(context).formatTimeOfDay(
          TimeOfDay.fromDateTime(position.recordedAt.toLocal()),
        ),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _RouteMap(
          pickup: delivery.pickupPoint!,
          dropoff: delivery.dropoffPoint!,
          driver: position,
          live: connected && position != null,
        ),
        const SizedBox(height: GaarsiSpacing.xs),
        Row(
          key: const Key('live-caption'),
          children: [
            Icon(
              connected ? LucideIcons.radio : LucideIcons.wifiOff,
              size: GaarsiSizes.iconSmall,
              color: connected
                  ? GaarsiColors.orangeText
                  : GaarsiColors.slate600,
            ),
            const SizedBox(width: GaarsiSpacing.xs),
            Expanded(
              child: Text(
                caption,
                style: GaarsiTypography.bodySmall.copyWith(
                  color: GaarsiColors.slate600,
                ),
              ),
            ),
          ],
        ),
      ],
    );
  }
}

/// The status pill and a six-step bar (BR-01), or what ended the delivery.
class _ProgressCard extends StatelessWidget {
  const _ProgressCard({required this.delivery});

  final Delivery delivery;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final d = delivery;
    const path = DeliveryStatusPhase.path;
    final step = path.indexOf(d.status);
    final ended = switch (d.status) {
      DeliveryStatus.cancelled => l10n.deliveryCancelledBody,
      DeliveryStatus.failed => l10n.deliveryFailedBody(d.failureReason ?? ''),
      DeliveryStatus.delivered => l10n.deliveredBody,
      _ => null,
    };
    return GaarsiCard(
      key: const Key('progress-card'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(l10n.progressTitle, style: GaarsiTypography.h4),
              ),
              StatusPill(d.status),
            ],
          ),
          const SizedBox(height: GaarsiSpacing.md),
          if (step >= 0)
            Semantics(
              label: l10n.stepOf(step + 1, path.length),
              child: Row(
                children: [
                  for (var i = 0; i < path.length; i++) ...[
                    if (i > 0) const SizedBox(width: GaarsiSpacing.xs),
                    Expanded(
                      child: AnimatedContainer(
                        duration: GaarsiMotion.slow,
                        height: 6,
                        decoration: BoxDecoration(
                          color: i <= step
                              ? GaarsiColors.orange
                              : GaarsiColors.slate200,
                          borderRadius: BorderRadius.circular(
                            GaarsiRadius.full,
                          ),
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          if (ended != null) ...[
            if (step >= 0) const SizedBox(height: GaarsiSpacing.md),
            Text(
              ended,
              key: const Key('progress-ended'),
              style: GaarsiTypography.bodyMedium,
            ),
          ],
          if (d.isActive) ...[
            const SizedBox(height: GaarsiSpacing.sm),
            Row(
              children: [
                const Icon(
                  LucideIcons.refreshCw,
                  size: GaarsiSizes.iconSmall,
                  color: GaarsiColors.slate500,
                ),
                const SizedBox(width: GaarsiSpacing.xs),
                Flexible(
                  child: Text(
                    l10n.liveUpdating,
                    style: GaarsiTypography.caption.copyWith(
                      color: GaarsiColors.slate600,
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

class _PersonCard extends StatelessWidget {
  const _PersonCard({
    super.key,
    required this.title,
    required this.icon,
    required this.name,
    this.lines = const [],
    this.empty,
  });

  final String title;
  final IconData icon;
  final String? name;
  final List<String> lines;
  final String? empty;

  @override
  Widget build(BuildContext context) {
    if (name == null && empty == null) return const SizedBox.shrink();
    return GaarsiCard(
      child: Row(
        children: [
          CircleAvatar(
            radius: 24,
            backgroundColor: GaarsiColors.navySurface,
            child: Icon(icon, color: GaarsiColors.navy),
          ),
          const SizedBox(width: GaarsiSpacing.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: GaarsiTypography.caption.copyWith(
                    color: GaarsiColors.slate600,
                  ),
                ),
                Text(
                  name ?? empty!,
                  style: name == null
                      ? GaarsiTypography.bodyMedium.copyWith(
                          color: GaarsiColors.slate600,
                        )
                      : GaarsiTypography.h4,
                ),
                for (final line in lines)
                  if (line.isNotEmpty)
                    Text(line, style: GaarsiTypography.bodySmall),
              ],
            ),
          ),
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
  Widget build(BuildContext context) => GaarsiCard(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(title, style: GaarsiTypography.h4),
        for (final child in children) ...[
          const SizedBox(height: GaarsiSpacing.md),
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
      Icon(icon, color: GaarsiColors.slate500, size: GaarsiSizes.iconMedium),
      const SizedBox(width: GaarsiSpacing.md),
      Expanded(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              label,
              style: GaarsiTypography.caption.copyWith(
                color: GaarsiColors.slate600,
              ),
            ),
            Text(value, style: GaarsiTypography.bodyMedium),
            if (detail != null && detail!.isNotEmpty)
              Text(
                detail!,
                style: GaarsiTypography.bodySmall.copyWith(
                  color: GaarsiColors.slate600,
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
    return _Section(
      title: l10n.timelineTitle,
      children: [
        switch (events) {
          AsyncValue(hasValue: true, :final value?) when value.isEmpty => Text(
            l10n.timelineEmpty,
          ),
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
            style: GaarsiTypography.bodySmall.copyWith(
              color: GaarsiColors.errorText,
            ),
          ),
          _ => const LinearProgressIndicator(),
        },
      ],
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
                    color: first ? style.background : GaarsiColors.slate100,
                    shape: BoxShape.circle,
                  ),
                  child: Icon(
                    style.icon,
                    size: GaarsiSizes.iconSmall,
                    color: first ? style.foreground : GaarsiColors.slate500,
                  ),
                ),
                if (!last)
                  Expanded(
                    child: Container(width: 2, color: GaarsiColors.slate200),
                  ),
              ],
            ),
          ),
          const SizedBox(width: GaarsiSpacing.md),
          Expanded(
            child: Padding(
              padding: EdgeInsets.only(bottom: last ? 0 : GaarsiSpacing.lg),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    event.toStatus.label(l10n),
                    style: GaarsiTypography.bodyMedium.copyWith(
                      fontWeight: first ? FontWeight.w700 : null,
                    ),
                  ),
                  Text(
                    meta,
                    style: GaarsiTypography.caption.copyWith(
                      color: GaarsiColors.slate600,
                    ),
                  ),
                  if (event.note != null && event.note!.isNotEmpty)
                    Text(event.note!, style: GaarsiTypography.bodySmall),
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
    GaarsiButton button(
      String key,
      String label,
      IconData icon,
      VoidCallback onPressed, {
      GaarsiButtonVariant variant = GaarsiButtonVariant.primary,
    }) => GaarsiButton(
      key: Key(key),
      label: label,
      icon: icon,
      variant: variant,
      loading: _busy && variant == GaarsiButtonVariant.primary,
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
      variant: GaarsiButtonVariant.secondary,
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
        }, variant: GaarsiButtonVariant.secondary),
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
              GaarsiButton(
                key: const Key('action-cancel'),
                label: l10n.cancelDelivery,
                icon: LucideIcons.ban,
                variant: GaarsiButtonVariant.danger,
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
      color: GaarsiColors.white,
      elevation: 8,
      child: SafeArea(
        minimum: const EdgeInsets.all(GaarsiSpacing.lg),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            for (final (i, b) in buttons.indexed) ...[
              if (i > 0) const SizedBox(height: GaarsiSpacing.sm),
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
