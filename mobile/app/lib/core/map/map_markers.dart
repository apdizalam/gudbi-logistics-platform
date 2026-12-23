import 'dart:math' as math;

import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart' hide Path;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../design/ambient_motion.dart';
import '../design/tokens.dart';
import '../realtime/driver_position.dart';
import 'route_geometry.dart';
import 'vehicle_kind.dart';

/// A jump longer than this between two positions is not animated: the vehicle is placed.
const snapBeyondMetres = 400.0;

/// Positions within this distance of the road route are moved along the road.
const onRoadMetres = 35.0;

/// Where the driver's vehicle is drawn, frame by frame. It only ever moves between positions
/// the driver's phone actually sent: towards each new one, along the road route when both
/// lie on it, for as long as the two fixes were apart, so it moves steadily rather than
/// jumping and waiting. A long jump, or reduced motion, places it directly. Without new
/// positions it stays where it is.
class VehicleMotion extends ChangeNotifier {
  VehicleMotion({required TickerProvider vsync})
    : _c = AnimationController(vsync: vsync, value: 1) {
    _c.addListener(_tick);
  }

  final AnimationController _c;
  DriverPosition? _target;
  LatLng? _from;
  LatLng? _to;
  RoadPath? _road;
  double _fromAlong = 0, _toAlong = 0;
  // GPS offsets from the road at both ends, blended so the end is exactly the fix.
  LatLng _fromOffset = const LatLng(0, 0), _toOffset = const LatLng(0, 0);
  double _bearing = 0;
  double _targetBearing = 0;
  Duration _lastTick = Duration.zero;

  /// Placed without animation (reduced motion).
  bool reduced = false;

  /// The position on screen now, or null before the first fix.
  LatLng? get point {
    final from = _from, to = _to;
    if (from == null || to == null) return null;
    final t = _c.value;
    if (t >= 1) return to;
    final road = _road;
    if (road == null) return lerpLatLng(from, to, t);
    final onRoad = road.pointAt(_fromAlong + (_toAlong - _fromAlong) * t);
    return LatLng(
      onRoad.latitude +
          _fromOffset.latitude +
          (_toOffset.latitude - _fromOffset.latitude) * t,
      onRoad.longitude +
          _fromOffset.longitude +
          (_toOffset.longitude - _fromOffset.longitude) * t,
    );
  }

  /// Compass heading drawn now, degrees clockwise from north.
  double get bearing => _bearing;

  /// 0 → 1 over each move; 1 at rest.
  double get settle => _c.value;

  bool get moving => _c.isAnimating;

  void _tick() {
    final road = _road;
    if (road != null && _c.isAnimating) {
      final along = _fromAlong + (_toAlong - _fromAlong) * _c.value;
      _targetBearing = road.bearingAt(along + 3);
    }
    // Ease the heading towards the target, the short way round.
    final now = _c.lastElapsedDuration ?? Duration.zero;
    final dt = (now - _lastTick).inMicroseconds / 1e6;
    _lastTick = now;
    final delta = ((_targetBearing - _bearing + 540) % 360) - 180;
    final k = _c.isAnimating ? (dt <= 0 ? 0.0 : math.min(1.0, dt * 6)) : 1.0;
    _bearing = (_bearing + delta * k + 360) % 360;
    notifyListeners();
  }

  /// Moves towards [next]. [road] is the road route the server returned, if any.
  void moveTo(DriverPosition next, {List<LatLng>? road}) {
    final previous = _target;
    if (previous != null && !next.isNewerThan(previous)) return;
    _target = next;
    final current = point;
    final to = next.point;
    if (current == null) {
      _place(next);
      return;
    }
    final metres = metresBetween(current, to);
    if (reduced || metres > snapBeyondMetres) {
      _place(next);
      return;
    }
    _road = null;
    if (road != null && road.length >= 2 && metres >= 1) {
      final path = RoadPath(road);
      final a = path.locate(current), b = path.locate(to);
      final along = b.along - a.along;
      if (a.offset <= onRoadMetres &&
          b.offset <= onRoadMetres &&
          along >= 0 &&
          along <= metres * 3 + 50) {
        _road = path;
        _fromAlong = a.along;
        _toAlong = b.along;
        _fromOffset = LatLng(
          current.latitude - a.point.latitude,
          current.longitude - a.point.longitude,
        );
        _toOffset = LatLng(
          to.latitude - b.point.latitude,
          to.longitude - b.point.longitude,
        );
      }
    }
    if (_road == null) {
      _targetBearing =
          next.heading ??
          (metres >= 2 ? bearingDegrees(current, to) : _targetBearing);
    }
    _from = current;
    _to = to;
    final gap = previous == null
        ? GudbiMotion.vehicle
        : next.recordedAt.difference(previous.recordedAt);
    _c.duration = Duration(
      milliseconds: gap.inMilliseconds.clamp(
        600,
        GudbiMotion.vehicleMax.inMilliseconds,
      ),
    );
    _lastTick = Duration.zero;
    _c.forward(from: 0);
  }

  void _place(DriverPosition next) {
    _c.stop();
    _road = null;
    _from = next.point;
    _to = next.point;
    _bearing = _targetBearing = next.heading ?? _bearing;
    _c.value = 1;
    notifyListeners();
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }
}

/// The driver's vehicle on the map: the kind on their profile, seen from above, turning
/// with their heading inside a white disc so it stays legible at every zoom level.
class VehicleMarkerLayer extends StatelessWidget {
  const VehicleMarkerLayer({
    super.key,
    required this.motion,
    required this.kind,
    required this.label,
    this.dimmed = false,
  });

  final VehicleMotion motion;
  final VehicleKind kind;
  final String label;

  /// An old position: grey, without the halo.
  final bool dimmed;

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
    animation: motion,
    builder: (_, _) {
      final point = motion.point;
      return MarkerLayer(
        markers: [
          if (point != null)
            Marker(
              key: const Key('driver-marker'),
              point: point,
              width: 64,
              height: 64,
              child: Semantics(
                label: label,
                child: CustomPaint(
                  key: ValueKey('vehicle-${kind.name}'),
                  painter: VehicleMarkerPainter(
                    kind: kind,
                    bearing: motion.bearing,
                    pulse: dimmed ? 1 : motion.settle,
                    dimmed: dimmed,
                  ),
                ),
              ),
            ),
        ],
      );
    },
  );
}

/// A top-down GUDBI vehicle in a white disc with a heading pointer. Nose up is north.
class VehicleMarkerPainter extends CustomPainter {
  const VehicleMarkerPainter({
    required this.kind,
    required this.bearing,
    this.pulse = 1,
    this.dimmed = false,
  });

  final VehicleKind kind;

  /// Degrees clockwise from north.
  final double bearing;

  /// 0 → 1 after each new position: an orange halo that settles.
  final double pulse;
  final bool dimmed;

  @override
  void paint(Canvas canvas, Size size) {
    final s = size.shortestSide / 64;
    canvas
      ..translate(size.width / 2, size.height / 2)
      ..scale(s);
    final paint = Paint()..isAntiAlias = true;
    final body = dimmed ? GudbiColors.slate500 : GudbiColors.navy;
    final accent = dimmed ? GudbiColors.slate200 : GudbiColors.orange;
    if (!dimmed) {
      canvas.drawCircle(
        Offset.zero,
        22 + 8 * pulse,
        paint..color = GudbiColors.orange.withValues(alpha: .28 - .2 * pulse),
      );
    }
    canvas
      ..drawCircle(
        const Offset(0, 1.5),
        19.5,
        paint..color = GudbiColors.markerShadow,
      )
      ..drawCircle(Offset.zero, 18.5, paint..color = GudbiColors.white)
      ..drawCircle(
        Offset.zero,
        18.5,
        Paint()
          ..color = body
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2,
      )
      ..save()
      ..rotate(bearing * math.pi / 180)
      // Heading pointer on the rim.
      ..drawPath(
        Path()
          ..moveTo(0, -27)
          ..lineTo(5.5, -18.5)
          ..lineTo(-5.5, -18.5)
          ..close(),
        paint..color = accent,
      );
    _VehicleDrawing(canvas, body, accent).draw(kind);
    canvas.restore();
  }

  @override
  bool shouldRepaint(VehicleMarkerPainter old) =>
      old.kind != kind ||
      old.bearing != bearing ||
      old.pulse != pulse ||
      old.dimmed != dimmed;
}

/// The vehicles, nose up, about 15 × 27 units around the origin.
class _VehicleDrawing {
  _VehicleDrawing(this.canvas, this.body, this.accent);

  final Canvas canvas;
  final Color body;
  final Color accent;
  final _paint = Paint()..isAntiAlias = true;

  void rr(double x, double y, double w, double h, double r, Color color) =>
      canvas.drawRRect(
        RRect.fromRectAndRadius(Rect.fromLTWH(x, y, w, h), Radius.circular(r)),
        _paint
          ..color = color
          ..style = PaintingStyle.fill,
      );

  void poly(List<Offset> points, Color color) => canvas.drawPath(
    Path()..addPolygon(points, true),
    _paint
      ..color = color
      ..style = PaintingStyle.fill,
  );

  void line(Offset a, Offset b, Color color, double width) => canvas.drawLine(
    a,
    b,
    Paint()
      ..color = color
      ..strokeWidth = width
      ..strokeCap = StrokeCap.round,
  );

  void lights(double y, double half) {
    rr(-half, y, 3, 1.6, .8, GudbiColors.warningSurface);
    rr(half - 3, y, 3, 1.6, .8, GudbiColors.warningSurface);
  }

  void draw(VehicleKind kind) {
    switch (kind) {
      case VehicleKind.motorcycle:
        rr(-1.7, -13.5, 3.4, 7.5, 1.7, body); // front wheel
        rr(-2, 5.5, 4, 8, 2, body); // rear wheel
        rr(-3, -8, 6, 15, 3, body); // tank and seat
        rr(-7, -9.5, 14, 2.2, 1.1, body); // handlebar
        rr(-7.5, -10, 2.6, 3.2, 1.2, accent);
        rr(4.9, -10, 2.6, 3.2, 1.2, accent);
        rr(-5, 1.5, 10, 7.5, 1.6, accent); // delivery box
        rr(-5, 4.6, 10, 1.1, .5, GudbiColors.white);
        canvas.drawCircle(
          const Offset(0, -2.5),
          3.8,
          _paint..color = GudbiColors.white,
        );
        canvas.drawCircle(
          const Offset(0, -2.5),
          3.8,
          Paint()
            ..color = body
            ..style = PaintingStyle.stroke
            ..strokeWidth = 1.6,
        );
        rr(-2.2, -5.6, 4.4, 1.6, .8, accent); // visor
      case VehicleKind.bicycle:
        rr(-1.1, -13.5, 2.2, 8.5, 1.1, body);
        rr(-1.1, 5, 2.2, 8.5, 1.1, body);
        line(const Offset(0, -6), const Offset(0, 5), body, 1.8);
        line(const Offset(-6, -7.5), const Offset(6, -7.5), body, 1.8);
        canvas.drawCircle(const Offset(0, -1), 3.4, _paint..color = accent);
        canvas.drawCircle(
          const Offset(0, -1),
          1.4,
          _paint..color = GudbiColors.white,
        );
      case VehicleKind.car:
        rr(-8.6, -5.5, 2.2, 2.6, 1, body); // mirrors
        rr(6.4, -5.5, 2.2, 2.6, 1, body);
        rr(-7, -12.5, 14, 25, 5.5, body);
        poly(const [
          Offset(-5.6, -4.5),
          Offset(5.6, -4.5),
          Offset(4.6, -8.6),
          Offset(-4.6, -8.6),
        ], GudbiColors.navySurface);
        rr(-5.5, -3.5, 11, 10, 2.5, GudbiColors.white);
        rr(-1.2, -3.5, 2.4, 10, 1, accent); // roof stripe
        rr(-5, 7.5, 10, 2.8, 1.4, GudbiColors.navySurface);
        lights(-12.2, 6);
      case VehicleKind.van:
        rr(-7, -13.5, 14, 27, 3.6, body);
        poly(const [
          Offset(-6, -7),
          Offset(6, -7),
          Offset(5, -10.8),
          Offset(-5, -10.8),
        ], GudbiColors.navySurface);
        rr(-6, -5, 12, 17, 2, accent); // cargo roof
        for (final y in [2.0, -2.0]) {
          line(Offset(-3, y + 3), Offset(0, y), GudbiColors.white, 1.6);
          line(Offset(0, y), Offset(3, y + 3), GudbiColors.white, 1.6);
        }
        lights(-13.2, 6.2);
      case VehicleKind.truck:
        rr(-6.5, -14.5, 13, 8.5, 3, body); // cab
        rr(-5, -12.8, 10, 2.6, 1.2, GudbiColors.navySurface);
        rr(-7.5, -4.5, 15, 19, 2, body); // cargo box
        rr(-6.3, -3.3, 12.6, 16.6, 1.4, accent);
        for (final y in [1.0, 5.5, 10.0]) {
          rr(-6.3, y, 12.6, 1, .5, GudbiColors.white);
        }
        lights(-14.3, 5.8);
      case VehicleKind.other:
        poly(const [
          Offset(0, -13),
          Offset(8.5, 10),
          Offset(0, 5),
          Offset(-8.5, 10),
        ], body);
        poly(const [
          Offset(0, -6),
          Offset(3.6, 5),
          Offset(0, 2.8),
          Offset(-3.6, 5),
        ], accent);
    }
  }
}

/// A pickup or destination pin. The stop the driver is heading for breathes; a stop
/// already passed carries a check.
class StopMarker extends StatelessWidget {
  const StopMarker({
    super.key,
    required this.icon,
    required this.color,
    this.active = false,
    this.done = false,
  });

  final IconData icon;
  final Color color;
  final bool active;
  final bool done;

  @override
  Widget build(BuildContext context) => GudbiPulse(
    active: active && !done,
    builder: (context, t) => Stack(
      alignment: Alignment.center,
      clipBehavior: Clip.none,
      children: [
        if (active && !done)
          Container(
            width: 40 + 28 * t,
            height: 40 + 28 * t,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: color.withValues(alpha: .25 * (1 - t)),
            ),
          ),
        Container(
          width: 40,
          height: 40,
          decoration: BoxDecoration(
            color: done ? GudbiColors.successSurface : GudbiColors.white,
            shape: BoxShape.circle,
            border: Border.all(
              color: done ? GudbiColors.success : color,
              width: 2.5,
            ),
            boxShadow: const [
              BoxShadow(
                color: GudbiColors.markerShadow,
                blurRadius: 6,
                offset: Offset(0, 2),
              ),
            ],
          ),
          child: Icon(
            done ? LucideIcons.check : icon,
            color: done ? GudbiColors.successText : color,
            size: GudbiSizes.iconMedium,
          ),
        ),
      ],
    ),
  );
}
