import 'dart:async';
import 'dart:math' as math;

import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart' hide Path;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/design/design_system.dart';
import '../../../core/l10n/l10n.dart';
import '../../../core/map/gudbi_map.dart';
import '../../../core/realtime/realtime.dart';
import '../application/live_route.dart';
import '../application/live_tracking.dart';
import '../domain/delivery.dart';
import '../domain/delivery_route.dart';

/// Older than this, a position is shown as last known, without an estimate (the server
/// uses the same limit).
const staleAfter = Duration(minutes: 2);

/// A jump longer than this between two positions is not animated: the vehicle is placed.
const snapBeyondMetres = 200.0;

/// How the camera behaves. A pan or zoom by the user switches to [free] until they choose
/// Follow or Overview again.
enum CameraMode { follow, overview, free }

/// FR-CUS-04: the live map of an active delivery. The vehicle glides between the positions
/// the driver's phone actually sent and turns to their heading; the road ahead comes from
/// the server's routing. Below it, the estimate, its freshness and the connection state.
class LiveTrackingMap extends ConsumerStatefulWidget {
  const LiveTrackingMap({super.key, required this.delivery});

  final Delivery delivery;

  @override
  ConsumerState<LiveTrackingMap> createState() => _LiveTrackingMapState();
}

class _LiveTrackingMapState extends ConsumerState<LiveTrackingMap>
    with SingleTickerProviderStateMixin {
  final _map = MapController();
  late final AnimationController _camera;
  StreamSubscription<MapEvent>? _events;
  CameraMode _mode = CameraMode.overview;
  bool _ready = false;
  Animation<LatLng>? _center;
  Animation<double>? _zoom;

  static const _manual = {
    MapEventSource.dragStart,
    MapEventSource.onDrag,
    MapEventSource.multiFingerGestureStart,
    MapEventSource.onMultiFinger,
    MapEventSource.doubleTap,
    MapEventSource.doubleTapHold,
    MapEventSource.scrollWheel,
    MapEventSource.keyboard,
    MapEventSource.flingAnimationController,
    MapEventSource.doubleTapZoomAnimationController,
  };

  @override
  void initState() {
    super.initState();
    _camera = AnimationController(vsync: this, duration: GudbiMotion.camera)
      ..addListener(() {
        final c = _center, z = _zoom;
        if (c != null && z != null && _ready) _map.move(c.value, z.value);
      });
    _events = _map.mapEventStream.listen((event) {
      if (_manual.contains(event.source) && _mode != CameraMode.free) {
        _camera.stop();
        setState(() => _mode = CameraMode.free);
      }
    });
  }

  @override
  void dispose() {
    _events?.cancel();
    _camera.dispose();
    _map.dispose();
    super.dispose();
  }

  @override
  void didUpdateWidget(LiveTrackingMap oldWidget) {
    super.didUpdateWidget(oldWidget);
    // Picked up: the estimate to the pickup is over, ask for the one to the recipient.
    if (legFor(oldWidget.delivery.status) != legFor(widget.delivery.status)) {
      ref.read(liveRouteProvider(widget.delivery.id).notifier).refresh();
    }
  }

  LatLng get _pickup => widget.delivery.pickupPoint!;
  LatLng get _dropoff => widget.delivery.dropoffPoint!;

  /// The stop the driver is heading for now.
  LatLng get _stop =>
      widget.delivery.status == DeliveryStatus.accepted ? _pickup : _dropoff;

  void _moveTo(LatLng center, double zoom) {
    if (!_ready) return;
    final camera = _map.camera;
    if (MediaQuery.disableAnimationsOf(context)) {
      _map.move(center, zoom);
      return;
    }
    final curve = CurvedAnimation(parent: _camera, curve: Curves.easeInOut);
    _center = _LatLngTween(begin: camera.center, end: center).animate(curve);
    _zoom = Tween(begin: camera.zoom, end: zoom).animate(curve);
    _camera.forward(from: 0);
  }

  void _apply(DriverPosition? position, RouteEstimate? route) {
    if (!_ready) return;
    switch (_mode) {
      case CameraMode.free:
        return;
      case CameraMode.follow:
        if (position == null) return;
        _moveTo(position.point, math.max(_map.camera.zoom, 15));
      case CameraMode.overview:
        final points = [
          ?position?.point,
          _stop,
          if (position == null) ...[_pickup, _dropoff],
          ...?route?.path,
        ];
        final fitted = CameraFit.coordinates(
          coordinates: points,
          padding: const EdgeInsets.fromLTRB(56, 56, 56, 72),
          maxZoom: 17,
        ).fit(_map.camera);
        _moveTo(fitted.center, fitted.zoom);
    }
  }

  void _choose(CameraMode mode) {
    setState(() => _mode = mode);
    final route = ref.read(liveRouteProvider(widget.delivery.id)).route;
    _apply(
      ref.read(liveTrackingProvider(widget.delivery.id)),
      route is RouteEstimate ? route : null,
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final id = widget.delivery.id;
    final position = ref.watch(liveTrackingProvider(id));
    final leg = legFor(widget.delivery.status);
    final answer = ref.watch(liveRouteProvider(id));
    // An answer for the previous leg (just picked up) is not shown while the new one comes.
    final live = answer.route?.leg == null || answer.route?.leg == leg
        ? answer
        : LiveRouteState(failed: answer.failed);
    final connected = ref.watch(realtimeConnectedProvider).value ?? false;
    final route = live.route;
    final estimate = route is RouteEstimate ? route : null;
    // Move the camera when the vehicle or the route changes, never per frame.
    ref.listen(liveTrackingProvider(id), (previous, next) {
      if (next != null && next.isNewerThan(previous)) {
        _apply(next, estimate);
      }
    });
    ref.listen(liveRouteProvider(id), (previous, next) {
      final r = next.route;
      if (r is RouteEstimate && r.leg == leg && previous?.route != r) {
        _apply(position, r);
      }
    });

    Marker stopMarker(LatLng p, IconData icon, Color color, String key) =>
        Marker(
          key: Key(key),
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

    final stale =
        position != null &&
        DateTime.now().difference(position.recordedAt) > staleAfter;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(GudbiRadius.lg),
          child: SizedBox(
            key: const Key('route-map'),
            height: 300,
            child: Stack(
              children: [
                Positioned.fill(
                  child: GudbiMap(
                    mapController: _map,
                    options: MapOptions(
                      initialCameraFit: CameraFit.coordinates(
                        coordinates: [_pickup, _dropoff, ?position?.point],
                        padding: const EdgeInsets.all(GudbiSpacing.xxxl),
                        maxZoom: 16,
                      ),
                      interactionOptions: const InteractionOptions(
                        flags:
                            InteractiveFlag.drag |
                            InteractiveFlag.pinchZoom |
                            InteractiveFlag.doubleTapZoom,
                      ),
                      onMapReady: () {
                        _ready = true;
                        _apply(position, estimate);
                      },
                    ),
                    children: [
                      if (estimate != null)
                        PolylineLayer(
                          key: const Key('road-route'),
                          polylines: [
                            Polyline(
                              points: estimate.path,
                              color: GudbiColors.white,
                              strokeWidth: 8,
                            ),
                            Polyline(
                              points: estimate.path,
                              color: stale
                                  ? GudbiColors.slate500
                                  : GudbiColors.navy,
                              strokeWidth: 5,
                            ),
                          ],
                        ),
                      MarkerLayer(
                        markers: [
                          stopMarker(
                            _pickup,
                            LucideIcons.mapPin,
                            GudbiColors.navy,
                            'pickup-marker',
                          ),
                          stopMarker(
                            _dropoff,
                            LucideIcons.flag,
                            GudbiColors.orangeText,
                            'dropoff-marker',
                          ),
                        ],
                      ),
                      if (position != null)
                        GudbiVehicleLayer(
                          position: position,
                          label: l10n.driverOnMap,
                          dimmed: stale,
                        ),
                    ],
                  ),
                ),
                if (connected && position != null && !stale)
                  const Positioned(
                    top: GudbiSpacing.sm,
                    left: GudbiSpacing.sm,
                    child: LiveBadge(key: Key('live-badge')),
                  ),
                Positioned(
                  top: GudbiSpacing.sm,
                  right: GudbiSpacing.sm,
                  child: Column(
                    children: [
                      _CameraButton(
                        key: const Key('camera-follow'),
                        icon: LucideIcons.locateFixed,
                        tooltip: l10n.cameraFollow,
                        selected: _mode == CameraMode.follow,
                        onPressed: position == null
                            ? null
                            : () => _choose(CameraMode.follow),
                      ),
                      const SizedBox(height: GudbiSpacing.sm),
                      _CameraButton(
                        key: const Key('camera-overview'),
                        icon: LucideIcons.route,
                        tooltip: l10n.cameraOverview,
                        selected: _mode == CameraMode.overview,
                        onPressed: () => _choose(CameraMode.overview),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: GudbiSpacing.sm),
        TrackingPanel(
          position: position,
          state: live,
          connected: connected,
          leg: leg,
        ),
      ],
    );
  }
}

class _LatLngTween extends Tween<LatLng> {
  _LatLngTween({required LatLng begin, required LatLng end})
    : super(begin: begin, end: end);

  @override
  LatLng lerp(double t) => LatLng(
    begin!.latitude + (end!.latitude - begin!.latitude) * t,
    begin!.longitude + (end!.longitude - begin!.longitude) * t,
  );
}

class _CameraButton extends StatelessWidget {
  const _CameraButton({
    super.key,
    required this.icon,
    required this.tooltip,
    required this.selected,
    required this.onPressed,
  });

  final IconData icon;
  final String tooltip;
  final bool selected;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) => Semantics(
    selected: selected,
    child: IconButton.filled(
      tooltip: tooltip,
      onPressed: onPressed,
      isSelected: selected,
      style: IconButton.styleFrom(
        backgroundColor: selected ? GudbiColors.navy : GudbiColors.white,
        foregroundColor: selected ? GudbiColors.white : GudbiColors.navy,
        disabledBackgroundColor: GudbiColors.slate100,
        side: const BorderSide(color: GudbiColors.slate200),
        minimumSize: const Size.square(GudbiSizes.minTouchTarget),
      ),
      icon: Icon(icon, size: GudbiSizes.iconMedium),
    ),
  );
}

class LiveBadge extends StatelessWidget {
  const LiveBadge({super.key});

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: GudbiColors.navy,
      borderRadius: BorderRadius.circular(GudbiRadius.full),
    ),
    child: Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: GudbiSpacing.sm,
        vertical: GudbiSpacing.xs,
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          const DecoratedBox(
            decoration: BoxDecoration(
              color: GudbiColors.orange,
              shape: BoxShape.circle,
            ),
            child: SizedBox(width: 8, height: 8),
          ),
          const SizedBox(width: GudbiSpacing.xs),
          Text(
            context.l10n.liveBadge,
            style: GudbiTypography.caption.copyWith(color: GudbiColors.white),
          ),
        ],
      ),
    ),
  );
}

/// The stop a delivery in [status] is heading for, or null when it is not on the road.
RouteLeg? legFor(DeliveryStatus status) => switch (status) {
  DeliveryStatus.accepted => RouteLeg.pickup,
  DeliveryStatus.pickedUp || DeliveryStatus.inTransit => RouteLeg.dropoff,
  _ => null,
};

/// Screen angle (radians, clockwise from east) for a compass heading (degrees, clockwise
/// from north). The van is drawn facing east.
double headingToAngle(double degrees) => (degrees - 90) * math.pi / 180;

/// Metres between two points (equirectangular; exact enough between two fixes).
double metresBetween(LatLng a, LatLng b) {
  final north = (b.latitude - a.latitude) * 111320;
  final east =
      (b.longitude - a.longitude) *
      111320 *
      math.cos(a.latitude * math.pi / 180);
  return math.sqrt(north * north + east * east);
}

/// The driver's vehicle. It moves only between positions the driver actually sent: it glides
/// to each new one, turns to the heading the phone reported (or the direction of travel when
/// there is none), is placed directly after a long jump or with reduced motion, and stays put
/// when no new position comes.
class GudbiVehicleLayer extends StatefulWidget {
  const GudbiVehicleLayer({
    super.key,
    required this.position,
    required this.label,
    this.dimmed = false,
  });

  final DriverPosition position;
  final String label;

  /// An old position: drawn without the pulse.
  final bool dimmed;

  @override
  State<GudbiVehicleLayer> createState() => _VehicleLayerState();
}

class _VehicleLayerState extends State<GudbiVehicleLayer>
    with SingleTickerProviderStateMixin {
  late final AnimationController _move;
  late LatLng _from;
  late double _start;
  double _turn = 0;
  bool _reduced = false;

  double get _t => Curves.easeInOut.transform(_move.value);
  double get angle => _start + _turn * _t;

  LatLng _at(LatLng to) => LatLng(
    _from.latitude + (to.latitude - _from.latitude) * _t,
    _from.longitude + (to.longitude - _from.longitude) * _t,
  );

  @override
  void initState() {
    super.initState();
    _from = widget.position.point;
    _start = headingToAngle(widget.position.heading ?? 90);
    _move = AnimationController(
      vsync: this,
      duration: GudbiMotion.vehicle,
      value: 1,
    );
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _reduced = MediaQuery.disableAnimationsOf(context);
    if (_reduced && _move.isAnimating) _move.value = 1;
  }

  @override
  void didUpdateWidget(GudbiVehicleLayer oldWidget) {
    super.didUpdateWidget(oldWidget);
    final to = widget.position.point;
    final heading = widget.position.heading;
    if (to == oldWidget.position.point &&
        heading == oldWidget.position.heading) {
      return;
    }
    _from = _at(oldWidget.position.point);
    _start = angle;
    final metres = metresBetween(_from, to);
    final double target;
    if (heading != null) {
      target = headingToAngle(heading);
    } else if (metres >= 2) {
      final north = to.latitude - _from.latitude;
      final east =
          (to.longitude - _from.longitude) *
          math.cos(_from.latitude * math.pi / 180);
      target = math.atan2(-north, east);
    } else {
      target = _start;
    }
    final delta = target - _start;
    _turn = math.atan2(math.sin(delta), math.cos(delta)); // the short way round
    if (_reduced || metres > snapBeyondMetres) {
      _move.value = 1;
      _from = to;
      _start = target;
      _turn = 0;
    } else {
      _move.forward(from: 0);
    }
  }

  @override
  void dispose() {
    _move.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
    animation: _move,
    builder: (_, _) => MarkerLayer(
      markers: [
        Marker(
          key: const Key('driver-marker'),
          point: _at(widget.position.point),
          width: 62,
          height: 62,
          child: Semantics(
            label: widget.label,
            child: Transform.rotate(
              angle: angle,
              child: CustomPaint(
                painter: VanPainter(
                  pulse: widget.dimmed || _reduced ? 1 : _move.value,
                  dimmed: widget.dimmed,
                ),
              ),
            ),
          ),
        ),
      ],
    ),
  );
}

/// The GUDBI van seen from above, facing east: navy body, orange cargo box, white chevrons.
class VanPainter extends CustomPainter {
  const VanPainter({required this.pulse, this.dimmed = false});

  /// 0 → 1 while moving to a new position: a soft orange halo that settles.
  final double pulse;
  final bool dimmed;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.translate(size.width / 2, size.height / 2);
    final paint = Paint();
    void panel(double x, double y, double w, double h, Color color, double r) {
      canvas.drawRRect(
        RRect.fromRectAndRadius(Rect.fromLTWH(x, y, w, h), Radius.circular(r)),
        paint..color = color,
      );
    }

    final body = dimmed ? GudbiColors.slate500 : GudbiColors.navy;
    final cargo = dimmed ? GudbiColors.slate200 : GudbiColors.orange;
    if (!dimmed) {
      canvas.drawCircle(
        Offset.zero,
        24 + 6 * pulse,
        paint..color = GudbiColors.orange.withValues(alpha: .26 - .15 * pulse),
      );
    }
    panel(-22, -10, 44, 25, body.withValues(alpha: .2), 8); // shadow
    for (final x in [-15.0, 9.0]) {
      panel(x, -13, 7, 26, body, 2); // wheels
    }
    panel(-22, -12, 44, 24, body, 6);
    panel(-21, -11, 42, 22, GudbiColors.white, 5);
    panel(-20, -10, 25, 20, cargo, 4);
    panel(7, -9, 9, 18, body, 3); // cab roof
    panel(8, -7, 2, 14, GudbiColors.navySurface, 1); // windscreen
    for (final y in [-8.0, 4.0]) {
      panel(19, y, 3, 4, GudbiColors.warningSurface, 1); // headlights
    }
    final chevron = Paint()
      ..color = GudbiColors.white
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    for (final x in [-13.0, -7.0]) {
      canvas.drawPath(
        Path()
          ..moveTo(x, -4)
          ..lineTo(x + 4, 0)
          ..lineTo(x, 4),
        chevron,
      );
    }
  }

  @override
  bool shouldRepaint(VanPainter oldDelegate) =>
      oldDelegate.pulse != pulse || oldDelegate.dimmed != dimmed;
}

/// "12 min", "1 h 5 min", "Under a minute".
String formatDuration(AppLocalizations l10n, Duration d) {
  final minutes = (d.inSeconds / 60).round();
  if (minutes < 1) return l10n.etaUnderMinute;
  if (minutes < 60) return l10n.etaMinutes(minutes);
  return l10n.etaHoursMinutes(minutes ~/ 60, minutes % 60);
}

/// "2.4 km left by road", "350 m left by road".
String formatRemaining(AppLocalizations l10n, double metres) => metres < 1000
    ? l10n.remainingM((metres / 10).round() * 10)
    : l10n.remainingKm((metres / 1000).toStringAsFixed(1));

/// How long ago the driver's phone recorded the position.
String formatFreshness(AppLocalizations l10n, Duration age) {
  if (age.inSeconds < 10) return l10n.updatedJustNow;
  if (age.inSeconds < 60) return l10n.updatedSecondsAgo(age.inSeconds);
  return l10n.updatedMinutesAgo(age.inMinutes);
}

/// The estimate under the map, or why there is none, with how fresh the position is and
/// whether the live connection is up.
class TrackingPanel extends StatefulWidget {
  const TrackingPanel({
    super.key,
    required this.position,
    required this.state,
    required this.connected,
    this.leg,
  });

  final DriverPosition? position;
  final LiveRouteState state;
  final bool connected;

  /// The leg the delivery's status says the driver is on.
  final RouteLeg? leg;

  @override
  State<TrackingPanel> createState() => _TrackingPanelState();
}

class _TrackingPanelState extends State<TrackingPanel> {
  /// Re-renders "updated 12 s ago" as time passes; it does not ask the server anything.
  late final Timer _tick;

  @override
  void initState() {
    super.initState();
    _tick = Timer.periodic(const Duration(seconds: 5), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _tick.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final time = MaterialLocalizations.of(context);
    final position = widget.position;
    final route = widget.state.route;
    final age = position == null
        ? null
        : DateTime.now().difference(position.recordedAt);
    final stale = age != null && age > staleAfter;
    final muted = GudbiTypography.bodySmall.copyWith(
      color: GudbiColors.slate600,
    );
    String clock(DateTime t) =>
        time.formatTimeOfDay(TimeOfDay.fromDateTime(t.toLocal()));

    // The delivery's own status says the leg; the estimate's leg only fills in.
    final leg = widget.leg ?? route?.leg;
    final children = <Widget>[
      if (leg != null)
        Text(
          leg == RouteLeg.pickup ? l10n.legToPickup : l10n.legToRecipient,
          key: const Key('route-leg'),
          style: GudbiTypography.label.copyWith(color: GudbiColors.slate600),
        ),
    ];

    if (position == null) {
      children.add(
        _Notice(
          key: const Key('waiting-position'),
          icon: LucideIcons.clock,
          text: l10n.waitingForDriverPosition,
        ),
      );
    } else if (stale) {
      children.addAll([
        Text(
          l10n.staleTitle,
          key: const Key('stale-position'),
          style: GudbiTypography.h4.copyWith(color: GudbiColors.warningText),
        ),
        Text(l10n.staleBody(clock(position.recordedAt)), style: muted),
      ]);
    } else if (route is RouteEstimate) {
      final progress = route.progress;
      children.addAll([
        Row(
          crossAxisAlignment: CrossAxisAlignment.baseline,
          textBaseline: TextBaseline.alphabetic,
          children: [
            Text(
              formatDuration(l10n, route.duration),
              key: const Key('eta-duration'),
              style: GudbiTypography.h2.copyWith(color: GudbiColors.navy),
            ),
            const SizedBox(width: GudbiSpacing.sm),
            Expanded(
              child: Text(
                formatRemaining(l10n, route.distanceM),
                key: const Key('eta-distance'),
                style: GudbiTypography.bodyMedium.copyWith(
                  color: GudbiColors.slate900,
                ),
              ),
            ),
          ],
        ),
        Text(
          l10n.arrivesAround(clock(route.etaAt)),
          key: const Key('eta-time'),
          style: GudbiTypography.bodyMedium.copyWith(
            color: GudbiColors.slate900,
          ),
        ),
        if (progress != null)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: GudbiSpacing.xs),
            child: Semantics(
              label: l10n.legProgress((progress * 100).round()),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(GudbiRadius.full),
                child: LinearProgressIndicator(
                  key: const Key('leg-progress'),
                  value: progress,
                  minHeight: 6,
                  color: GudbiColors.orange,
                  backgroundColor: GudbiColors.slate100,
                ),
              ),
            ),
          ),
        if (route.rerouted)
          _Notice(
            key: const Key('rerouted'),
            icon: LucideIcons.split,
            text: l10n.rerouted,
          ),
        Text(
          l10n.estimateNote,
          style: GudbiTypography.caption.copyWith(color: GudbiColors.slate600),
        ),
      ]);
    } else if (route is NoEstimate) {
      final text = switch (route.reason) {
        RouteUnavailable.routingUnavailable => l10n.routingUnavailable,
        RouteUnavailable.noRoute => l10n.noRoadRoute,
        RouteUnavailable.noPosition => l10n.waitingForDriverPosition,
        // The server saw an old position before this phone did.
        RouteUnavailable.stalePosition => l10n.staleTitle,
        RouteUnavailable.notActive => null,
      };
      if (text != null) {
        children.add(
          _Notice(
            key: const Key('no-estimate'),
            icon: LucideIcons.info,
            text: text,
          ),
        );
      }
    }

    if (widget.state.failed && route is RouteEstimate && !stale) {
      children.add(
        _Notice(
          key: const Key('estimate-refresh-failed'),
          icon: LucideIcons.refreshCwOff,
          text: l10n.estimateRefreshFailed,
        ),
      );
    }

    // Before the first position the notice above already says so: show only a lost
    // connection here, never the same sentence twice.
    if (!widget.connected || age != null) {
      children.add(
        Row(
          key: const Key('live-caption'),
          children: [
            Icon(
              widget.connected ? LucideIcons.radio : LucideIcons.wifiOff,
              size: GudbiSizes.iconSmall,
              color: widget.connected
                  ? GudbiColors.orangeText
                  : GudbiColors.slate600,
            ),
            const SizedBox(width: GudbiSpacing.xs),
            Expanded(
              child: Text(
                !widget.connected || age == null
                    ? l10n.liveConnectionLost
                    : formatFreshness(l10n, age),
                style: muted,
              ),
            ),
          ],
        ),
      );
    }

    return GudbiCard(
      key: const Key('tracking-panel'),
      child: Semantics(
        liveRegion: true,
        container: true,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            for (final (i, child) in children.indexed) ...[
              if (i > 0) const SizedBox(height: GudbiSpacing.xs),
              child,
            ],
          ],
        ),
      ),
    );
  }
}

class _Notice extends StatelessWidget {
  const _Notice({super.key, required this.icon, required this.text});

  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) => Row(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Icon(icon, size: GudbiSizes.iconSmall, color: GudbiColors.slate600),
      const SizedBox(width: GudbiSpacing.xs),
      Expanded(
        child: Text(
          text,
          style: GudbiTypography.bodySmall.copyWith(
            color: GudbiColors.slate900,
          ),
        ),
      ),
    ],
  );
}
