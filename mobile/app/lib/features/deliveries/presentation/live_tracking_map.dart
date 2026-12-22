import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart' hide Path;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/design/ambient_motion.dart';
import '../../../core/design/design_system.dart';
import '../../../core/l10n/l10n.dart';
import '../../../core/map/gudbi_map.dart';
import '../../../core/map/map_markers.dart';
import '../../../core/map/route_geometry.dart';
import '../../../core/map/vehicle_kind.dart';
import '../../../core/realtime/realtime.dart';
import '../application/delivery_detail.dart';
import '../application/live_route.dart';
import '../application/live_tracking.dart';
import '../domain/delivery.dart';
import '../domain/delivery_route.dart';

export '../../../core/map/map_markers.dart' show snapBeyondMetres;
export '../../../core/map/route_geometry.dart'
    show metresBetween, bearingDegrees;

/// Older than this, a position is shown as last known, without an estimate (the server
/// uses the same limit).
const staleAfter = Duration(minutes: 2);

/// How the camera behaves. A pan, pinch or double tap by the user switches to [free] until
/// they choose Follow or Overview again; automatic updates never move a free camera.
enum CameraMode { follow, overview, free }

/// Camera zoom while following, from how far the driver still has to go: closer in near
/// the stop. Whole levels, so the map keeps the tiles it has.
double followZoomFor(double? remainingMetres) => switch (remainingMetres) {
  null => 16,
  > 4000 => 15,
  > 1500 => 16,
  _ => 17,
};

/// FR-CUS-04 / FR-DRV-06: the live map of an active delivery, filling its parent. The
/// vehicle (the kind on the driver's profile) moves between the positions the driver's
/// phone actually sent, along the server's road route; the road still to drive shortens as
/// it goes and the road already driven is drawn in grey. The camera follows, shows the whole
/// route, or stays where the user put it.
class LiveTrackingMap extends ConsumerStatefulWidget {
  const LiveTrackingMap({
    super.key,
    required this.delivery,
    this.forDriver = false,
    this.fullScreen = false,
    this.bottomInset,
  });

  final Delivery delivery;

  /// The driver's own navigation map: follows by default.
  final bool forDriver;

  /// Shown on its own page: the full-screen button closes it.
  final bool fullScreen;

  /// Height of a sheet drawn over the bottom of the map, kept clear when framing.
  final ValueListenable<double>? bottomInset;

  @override
  ConsumerState<LiveTrackingMap> createState() => _LiveTrackingMapState();
}

class _LiveTrackingMapState extends ConsumerState<LiveTrackingMap>
    with TickerProviderStateMixin {
  final _map = MapController();
  late final AnimationController _camera;
  late final AnimationController _routeFade;
  late final VehicleMotion _motion;
  StreamSubscription<MapEvent>? _events;
  late CameraMode _mode = widget.forDriver
      ? CameraMode.follow
      : CameraMode.overview;
  bool _ready = false;
  Animation<LatLng>? _center;
  Animation<double>? _zoom;

  /// A zoom the user chose with the buttons while following: kept until they choose again.
  double? _userZoom;

  /// The positions received while this map is open: the road actually driven.
  final _trail = <LatLng>[];
  static const _trailMax = 720;

  /// The road ahead from the latest estimate, measured once per estimate.
  RoadPath? _road;
  List<LatLng>? _roadSource;

  /// The previous road, fading out after a new route.
  List<LatLng>? _oldRoad;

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
    _routeFade = AnimationController(vsync: this, duration: GudbiMotion.page);
    _motion = VehicleMotion(vsync: this)..addListener(_followTick);
    final first = ref.read(liveTrackingProvider(widget.delivery.id));
    if (first != null) {
      _motion.moveTo(first);
      _trail.add(first.point);
    }
    _events = _map.mapEventStream.listen((event) {
      if (_manual.contains(event.source) && _mode != CameraMode.free) {
        _camera.stop();
        setState(() {
          _mode = CameraMode.free;
          _userZoom = null;
        });
      }
    });
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _motion.reduced = MediaQuery.disableAnimationsOf(context);
  }

  /// Rebuilds when the shown position turns stale, even if nothing else changes.
  Timer? _staleTimer;
  DateTime? _staleFor;

  void _watchStale(DriverPosition? position) {
    final at = position?.recordedAt;
    if (at == _staleFor) return;
    _staleFor = at;
    _staleTimer?.cancel();
    if (at == null) return;
    final left = staleAfter - DateTime.now().difference(at);
    if (left.isNegative) return;
    _staleTimer = Timer(left + const Duration(seconds: 1), () {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _staleTimer?.cancel();
    _events?.cancel();
    _camera.dispose();
    _routeFade.dispose();
    _motion
      ..removeListener(_followTick)
      ..dispose();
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

  double get _inset => widget.bottomInset?.value ?? 0;

  RouteEstimate? get _estimate {
    final route = ref.read(liveRouteProvider(widget.delivery.id)).route;
    return route is RouteEstimate && route.leg == legFor(widget.delivery.status)
        ? route
        : null;
  }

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

  /// Where the camera looks when following: the vehicle, nudged up so it sits in the middle
  /// of the part of the map the sheet leaves visible.
  LatLng _followCenter(LatLng point, double zoom) {
    if (!_ready || _inset <= 0) return point;
    final camera = _map.camera.withPosition(center: point, zoom: zoom);
    final shifted = camera.projectAtZoom(point) + Offset(0, _inset / 2);
    return camera.unprojectAtZoom(shifted);
  }

  double get _followZoom => _userZoom ?? followZoomFor(_estimate?.distanceM);

  /// While following, the camera stays on the vehicle as it moves, frame by frame.
  void _followTick() {
    if (!_ready || _mode != CameraMode.follow || _camera.isAnimating) return;
    final point = _motion.point;
    if (point == null) return;
    final camera = _map.camera;
    final target = _followZoom;
    final zoom = (target - camera.zoom).abs() < .02
        ? target
        : camera.zoom + (target - camera.zoom) * .08;
    _map.move(_followCenter(point, zoom), zoom);
  }

  void _fitOverview() {
    if (!_ready) return;
    final estimate = _estimate;
    final position = ref.read(liveTrackingProvider(widget.delivery.id));
    final points = [
      ?_motion.point ?? position?.point,
      _stop,
      if (position == null) ...[_pickup, _dropoff],
      ...?estimate?.path,
    ];
    final fitted = CameraFit.coordinates(
      coordinates: points,
      padding: EdgeInsets.fromLTRB(64, 72, 72, 48 + _inset),
      maxZoom: 17,
    ).fit(_map.camera);
    // Whole zoom levels: the map keeps the tiles it already has.
    _moveTo(fitted.center, fitted.zoom.floorToDouble());
  }

  /// In overview, frame again only when the vehicle is about to leave the screen.
  void _keepInView(LatLng point) {
    if (!_ready || _mode != CameraMode.overview || _camera.isAnimating) return;
    final camera = _map.camera;
    final p = camera.projectAtZoom(point) - camera.projectAtZoom(camera.center);
    final half = camera.nonRotatedSize / 2;
    final margin = 56.0;
    if (p.dx.abs() > half.width - margin ||
        p.dy < -half.height + margin ||
        p.dy > half.height - margin - _inset) {
      _fitOverview();
    }
  }

  void _apply() {
    if (!_ready) return;
    switch (_mode) {
      case CameraMode.free:
        return;
      case CameraMode.follow:
        final point =
            _motion.point ??
            ref.read(liveTrackingProvider(widget.delivery.id))?.point;
        if (point == null) return;
        _moveTo(_followCenter(point, _followZoom), _followZoom);
      case CameraMode.overview:
        _fitOverview();
    }
  }

  void _choose(CameraMode mode) {
    setState(() {
      _mode = mode;
      _userZoom = null;
    });
    _apply();
  }

  void _zoomBy(double delta) {
    if (!_ready) return;
    final camera = _map.camera;
    final zoom = (camera.zoom.roundToDouble() + delta).clamp(3.0, mapMaxZoom);
    if (_mode == CameraMode.follow) {
      setState(() => _userZoom = zoom);
      final point = _motion.point;
      _moveTo(point == null ? camera.center : _followCenter(point, zoom), zoom);
    } else {
      setState(() => _mode = CameraMode.free);
      _moveTo(camera.center, zoom);
    }
  }

  void _openFullScreen() => Navigator.of(context).push(
    MaterialPageRoute<void>(
      fullscreenDialog: true,
      builder: (_) => FullScreenTrackingPage(
        id: widget.delivery.id,
        forDriver: widget.forDriver,
      ),
    ),
  );

  void _onPosition(DriverPosition? previous, DriverPosition? next) {
    if (next == null || !next.isNewerThan(previous)) return;
    _motion.moveTo(next, road: _estimate?.path);
    _trail.add(next.point);
    if (_trail.length > _trailMax) _trail.removeRange(0, 60);
    _keepInView(next.point);
  }

  void _onRoute(LiveRouteState? previous, LiveRouteState next) {
    final r = next.route;
    if (r is! RouteEstimate || r.leg != legFor(widget.delivery.status)) return;
    final before = previous?.route;
    final changedLeg = before is! RouteEstimate || before.leg != r.leg;
    if (r.rerouted && before is RouteEstimate) {
      _oldRoad = _road?.points ?? before.path;
      _routeFade.forward(from: 0);
    }
    if (changedLeg || r.rerouted) {
      if (_mode == CameraMode.overview) _fitOverview();
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final id = widget.delivery.id;
    final position = ref.watch(liveTrackingProvider(id));
    final leg = legFor(widget.delivery.status);
    final answer = ref.watch(liveRouteProvider(id));
    final connected = ref.watch(realtimeConnectedProvider).value ?? false;
    final route = answer.route;
    final estimate = route is RouteEstimate && route.leg == leg ? route : null;
    ref
      ..listen<DriverPosition?>(liveTrackingProvider(id), _onPosition)
      ..listen<LiveRouteState>(liveRouteProvider(id), _onRoute);
    if (!identical(estimate?.path, _roadSource)) {
      _roadSource = estimate?.path;
      _road = estimate == null ? null : RoadPath(estimate.path);
    }
    _watchStale(position);
    final stale =
        position != null &&
        DateTime.now().difference(position.recordedAt) > staleAfter;
    final kind = VehicleKind.fromLabel(widget.delivery.driver?.vehicleType);
    final toPickup = leg == RouteLeg.pickup;

    Marker stop(
      LatLng p,
      IconData icon,
      Color color,
      String key,
      bool active,
      bool done,
    ) => Marker(
      key: Key(key),
      point: p,
      width: 72,
      height: 72,
      child: StopMarker(
        icon: icon,
        color: color,
        active: active && !stale,
        done: done,
      ),
    );

    return Stack(
      key: const Key('route-map'),
      children: [
        Positioned.fill(
          child: GudbiMap(
            mapController: _map,
            bottomInset: widget.bottomInset,
            options: gudbiMapOptions(
              initialCameraFit: CameraFit.coordinates(
                coordinates: [_pickup, _dropoff, ?position?.point],
                // Clear of the buttons on the right and the sheet below.
                padding: EdgeInsets.fromLTRB(
                  GudbiSpacing.xxxl,
                  GudbiSpacing.xxxl,
                  80,
                  GudbiSpacing.xxxl + _inset,
                ),
                maxZoom: 16,
              ),
              interactionOptions: const InteractionOptions(
                flags:
                    InteractiveFlag.drag |
                    InteractiveFlag.pinchZoom |
                    InteractiveFlag.pinchMove |
                    InteractiveFlag.doubleTapZoom |
                    InteractiveFlag.doubleTapDragZoom |
                    InteractiveFlag.flingAnimation |
                    InteractiveFlag.scrollWheelZoom,
              ),
              onMapReady: () {
                _ready = true;
                _apply();
              },
            ),
            children: [
              AnimatedBuilder(
                animation: Listenable.merge([_motion, _routeFade]),
                builder: (_, _) {
                  final here = _motion.point;
                  final road = _road;
                  final ahead = road == null
                      ? null
                      : here == null
                      ? road.points
                      : road.remainingFrom(road.locate(here).along);
                  final old = _oldRoad;
                  final fade = _routeFade.value;
                  return PolylineLayer(
                    key: Key(road == null ? 'road-trail' : 'road-route'),
                    polylines: [
                      if (_trail.length > 1 ||
                          (here != null && _trail.isNotEmpty))
                        Polyline(
                          points: [..._trail, ?here],
                          color: GudbiColors.routeDriven,
                          strokeWidth: 5,
                          pattern: StrokePattern.dotted(spacingFactor: 1.6),
                        ),
                      if (old != null && _routeFade.isAnimating)
                        Polyline(
                          points: old,
                          color: GudbiColors.slate500.withValues(
                            alpha: .7 * (1 - fade),
                          ),
                          strokeWidth: 5,
                        ),
                      if (ahead != null && ahead.length > 1) ...[
                        Polyline(
                          points: ahead,
                          color: GudbiColors.white,
                          strokeWidth: 9,
                        ),
                        Polyline(
                          points: ahead,
                          color: stale
                              ? GudbiColors.slate500
                              : GudbiColors.navy,
                          strokeWidth: 5.5,
                        ),
                      ],
                    ],
                  );
                },
              ),
              MarkerLayer(
                markers: [
                  stop(
                    _pickup,
                    LucideIcons.mapPin,
                    GudbiColors.navy,
                    'pickup-marker',
                    toPickup,
                    !toPickup,
                  ),
                  stop(
                    _dropoff,
                    LucideIcons.flag,
                    GudbiColors.orangeText,
                    'dropoff-marker',
                    !toPickup,
                    false,
                  ),
                ],
              ),
              if (position != null)
                VehicleMarkerLayer(
                  motion: _motion,
                  kind: kind,
                  label: l10n.driverOnMap,
                  dimmed: stale,
                ),
            ],
          ),
        ),
        Positioned(
          top: GudbiSpacing.sm,
          left: GudbiSpacing.sm,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (connected && position != null && !stale)
                const LiveBadge(key: Key('live-badge')),
              if (stale)
                _MapChip(
                  key: const Key('map-stale'),
                  icon: LucideIcons.history,
                  text: l10n.staleTitle,
                ),
            ],
          ),
        ),
        Positioned(
          top: GudbiSpacing.sm,
          right: GudbiSpacing.sm,
          child: Column(
            children: [
              _CameraButton(
                key: const Key('map-zoom-in'),
                icon: LucideIcons.plus,
                tooltip: l10n.mapZoomIn,
                selected: false,
                onPressed: () => _zoomBy(1),
              ),
              _CameraButton(
                key: const Key('map-zoom-out'),
                icon: LucideIcons.minus,
                tooltip: l10n.mapZoomOut,
                selected: false,
                onPressed: () => _zoomBy(-1),
              ),
              const SizedBox(height: GudbiSpacing.sm),
              _CameraButton(
                key: const Key('camera-follow'),
                icon: LucideIcons.locateFixed,
                tooltip: widget.forDriver
                    ? l10n.cameraFollowMe
                    : l10n.cameraFollow,
                selected: _mode == CameraMode.follow,
                onPressed: position == null
                    ? null
                    : () => _choose(CameraMode.follow),
              ),
              _CameraButton(
                key: const Key('camera-overview'),
                icon: LucideIcons.route,
                tooltip: l10n.cameraOverview,
                selected: _mode == CameraMode.overview,
                onPressed: () => _choose(CameraMode.overview),
              ),
              const SizedBox(height: GudbiSpacing.sm),
              _CameraButton(
                key: const Key('map-full-screen'),
                icon: widget.fullScreen
                    ? LucideIcons.minimize2
                    : LucideIcons.maximize2,
                tooltip: widget.fullScreen
                    ? l10n.mapCloseFullScreen
                    : l10n.mapFullScreen,
                selected: false,
                onPressed: widget.fullScreen
                    ? () => Navigator.of(context).maybePop()
                    : _openFullScreen,
              ),
            ],
          ),
        ),
      ],
    );
  }
}

/// The live map on its own page, with the estimate in a compact card. It closes by itself
/// when the delivery stops being tracked (delivered, failed or cancelled).
class FullScreenTrackingPage extends ConsumerWidget {
  const FullScreenTrackingPage({
    super.key,
    required this.id,
    this.forDriver = false,
  });

  final String id;
  final bool forDriver;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final delivery = ref.watch(deliveryDetailProvider(id)).value;
    if (delivery != null && !delivery.isTracked) {
      // Every rebuild schedules this, and the page rebuilds while it animates away: pop
      // only while it is still the top route, or the screen below would close too.
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!context.mounted) return;
        if (ModalRoute.of(context)?.isCurrent ?? false) {
          Navigator.of(context).pop();
        }
      });
    }
    final position = ref.watch(liveTrackingProvider(id));
    final route = ref.watch(liveRouteProvider(id));
    final connected = ref.watch(realtimeConnectedProvider).value ?? false;
    // Dark status-bar icons: the page has no app bar, and the bar sits on a light surface.
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.dark.copyWith(
        statusBarColor: Colors.transparent,
      ),
      child: Scaffold(
        key: const Key('full-screen-map'),
        body: delivery == null || !delivery.isTracked
            ? const SizedBox.shrink()
            : Stack(
                children: [
                  Positioned.fill(
                    child: SafeArea(
                      bottom: false,
                      child: LiveTrackingMap(
                        delivery: delivery,
                        forDriver: forDriver,
                        fullScreen: true,
                      ),
                    ),
                  ),
                  Positioned(
                    left: GudbiSpacing.md,
                    right: GudbiSpacing.md,
                    bottom: GudbiSpacing.md,
                    child: SafeArea(
                      top: false,
                      child: TrackingPanel(
                        position: position,
                        state: route,
                        connected: connected,
                        leg: legFor(delivery.status),
                        compact: true,
                      ),
                    ),
                  ),
                ],
              ),
      ),
    );
  }
}

class _LatLngTween extends Tween<LatLng> {
  _LatLngTween({required LatLng begin, required LatLng end})
    : super(begin: begin, end: end);

  @override
  LatLng lerp(double t) => lerpLatLng(begin!, end!, t);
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
        elevation: 2,
        shadowColor: GudbiColors.markerShadow,
        minimumSize: const Size.square(GudbiSizes.minTouchTarget),
      ),
      icon: Icon(icon, size: GudbiSizes.iconMedium),
    ),
  );
}

class _MapChip extends StatelessWidget {
  const _MapChip({super.key, required this.icon, required this.text});

  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(top: GudbiSpacing.xs),
    child: Material(
      color: GudbiColors.warningSurface,
      borderRadius: BorderRadius.circular(GudbiRadius.full),
      elevation: 2,
      child: Padding(
        padding: const EdgeInsets.symmetric(
          horizontal: GudbiSpacing.sm,
          vertical: GudbiSpacing.xs,
        ),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 220),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                icon,
                size: GudbiSizes.iconSmall,
                color: GudbiColors.warningText,
              ),
              const SizedBox(width: GudbiSpacing.xs),
              Flexible(
                child: Text(
                  text,
                  style: GudbiTypography.caption.copyWith(
                    color: GudbiColors.warningText,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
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
          GudbiPulse(
            builder: (_, t) => Container(
              width: 8,
              height: 8,
              decoration: BoxDecoration(
                color: GudbiColors.orange,
                shape: BoxShape.circle,
                boxShadow: [
                  BoxShadow(
                    color: GudbiColors.orange.withValues(alpha: .6 * (1 - t)),
                    spreadRadius: 4 * t,
                  ),
                ],
              ),
            ),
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

/// The estimate: time and distance left, the arrival time and progress on this leg, or why
/// there is none, with how fresh the position is and whether the live connection is up.
/// [compact] is the one-card version over a full-screen map.
class TrackingPanel extends StatefulWidget {
  const TrackingPanel({
    super.key,
    required this.position,
    required this.state,
    required this.connected,
    this.leg,
    this.compact = false,
    this.card = true,
  });

  final DriverPosition? position;
  final LiveRouteState state;
  final bool connected;

  /// The leg the delivery's status says the driver is on.
  final RouteLeg? leg;
  final bool compact;

  /// Drawn as a card (false inside a sheet that is already one).
  final bool card;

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
    } else if (route is RouteEstimate && route.leg == leg) {
      final progress = route.progress;
      children.addAll([
        Wrap(
          crossAxisAlignment: WrapCrossAlignment.end,
          spacing: GudbiSpacing.sm,
          children: [
            AnimatedSwitcher(
              duration: GudbiMotion.slow,
              transitionBuilder: (child, animation) => FadeTransition(
                opacity: animation,
                child: SlideTransition(
                  position: Tween(
                    begin: const Offset(0, .3),
                    end: Offset.zero,
                  ).animate(animation),
                  child: child,
                ),
              ),
              child: Text(
                formatDuration(l10n, route.duration),
                key: const Key('eta-duration'),
                style: GudbiTypography.h2.copyWith(color: GudbiColors.navy),
              ),
            ),
            Padding(
              padding: const EdgeInsets.only(bottom: GudbiSpacing.xs),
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
                child: TweenAnimationBuilder<double>(
                  tween: Tween(end: progress),
                  duration: GudbiMotion.page,
                  curve: Curves.easeOut,
                  builder: (_, value, _) => LinearProgressIndicator(
                    key: const Key('leg-progress'),
                    value: value,
                    minHeight: 8,
                    color: GudbiColors.orange,
                    backgroundColor: GudbiColors.slate100,
                  ),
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
        if (!widget.compact)
          Text(
            l10n.estimateNote,
            style: GudbiTypography.caption.copyWith(
              color: GudbiColors.slate600,
            ),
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

    final body = Semantics(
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
    );
    return widget.card
        ? GudbiCard(key: const Key('tracking-panel'), child: body)
        : KeyedSubtree(key: const Key('tracking-panel'), child: body);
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
