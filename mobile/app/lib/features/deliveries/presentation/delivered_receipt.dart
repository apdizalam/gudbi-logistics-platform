import 'dart:math' as math;

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/design/design_system.dart';
import '../../../core/l10n/l10n.dart';

/// Which deliveries this app session has seen while still active, and which have been
/// celebrated. The celebration plays once, and only when a delivery seen active turns
/// DELIVERED on the server; opening an already delivered one shows the receipt still.
class DeliveryCelebrations {
  final _seenActive = <String>{};
  final _celebrated = <String>{};

  void sawActive(String id) => _seenActive.add(id);

  /// True exactly once per delivery: the first time it is seen delivered after being seen
  /// active.
  bool shouldCelebrate(String id) =>
      _seenActive.contains(id) && _celebrated.add(id);
}

final deliveryCelebrationsProvider = Provider<DeliveryCelebrations>(
  (ref) => DeliveryCelebrations(),
);

/// The delivered receipt: a check mark and, when [celebrate], confetti that plays once.
/// With reduced motion the finished picture shows at once.
class DeliveredReceipt extends StatelessWidget {
  const DeliveredReceipt({
    super.key,
    required this.destination,
    required this.celebrate,
  });

  final String destination;
  final bool celebrate;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final animate = celebrate && !MediaQuery.disableAnimationsOf(context);
    return RepaintBoundary(
      child: Container(
        key: const Key('delivered-receipt'),
        width: double.infinity,
        padding: const EdgeInsets.fromLTRB(
          GudbiSpacing.md,
          GudbiSpacing.sm,
          GudbiSpacing.md,
          GudbiSpacing.lg,
        ),
        decoration: BoxDecoration(
          color: GudbiColors.successSurface,
          borderRadius: BorderRadius.circular(GudbiRadius.xl),
        ),
        child: Column(
          children: [
            ExcludeSemantics(
              child: TweenAnimationBuilder<double>(
                key: Key(animate ? 'receipt-animated' : 'receipt-still'),
                tween: Tween(begin: animate ? 0.0 : 1.0, end: 1.0),
                duration: animate ? GudbiMotion.celebrate : Duration.zero,
                builder: (_, t, _) => CustomPaint(
                  size: const Size(295, 100),
                  painter: SuccessPainter(t, confetti: animate),
                ),
              ),
            ),
            Semantics(
              liveRegion: true,
              child: Text(
                l10n.parcelDelivered,
                textAlign: TextAlign.center,
                style: GudbiTypography.h3.copyWith(color: GudbiColors.navy),
              ),
            ),
            const SizedBox(height: GudbiSpacing.xs),
            Text(
              l10n.deliveredTo(destination),
              textAlign: TextAlign.center,
              style: GudbiTypography.bodyMedium.copyWith(
                color: GudbiColors.slate900,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// A check mark drawing itself in a green disc, with brand-coloured confetti falling away.
class SuccessPainter extends CustomPainter {
  const SuccessPainter(this.t, {this.confetti = true});

  final double t;
  final bool confetti;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.clipRect(Offset.zero & size);
    canvas.translate(size.width / 2, 50);
    final grow = Curves.easeOutBack.transform((t * 3.5).clamp(0.0, 1.0));
    final paint = Paint();
    canvas.drawCircle(
      Offset.zero,
      43 * grow,
      paint..color = GudbiColors.success.withValues(alpha: .25),
    );
    canvas.drawCircle(
      Offset.zero,
      33 * grow,
      paint..color = GudbiColors.successText,
    );
    final mark =
        (Path()
              ..moveTo(-14, 0)
              ..lineTo(-4, 10)
              ..lineTo(15, -10))
            .computeMetrics()
            .first;
    final drawn = ((t - .13) * 4).clamp(0.0, 1.0);
    canvas.drawPath(
      mark.extractPath(0, mark.length * drawn),
      Paint()
        ..style = PaintingStyle.stroke
        ..color = GudbiColors.white
        ..strokeWidth = 5
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round,
    );
    if (!confetti || t >= 1) return;
    final random = math.Random(733);
    const colours = [
      GudbiColors.orange,
      GudbiColors.successText,
      GudbiColors.navy,
    ];
    for (var i = 0; i < 38; i++) {
      final side = i.isEven ? 1 : -1;
      final x = side * (36 + t * (40 + random.nextDouble() * 116));
      final y = 12 - t * (160 + random.nextDouble() * 130) + 310 * t * t;
      canvas
        ..save()
        ..translate(x, y)
        ..rotate(t * 6 + i);
      canvas.drawRect(
        const Rect.fromLTWH(-1.6, -4, 3.2, 8),
        paint..color = colours[i % 3].withValues(alpha: 1 - t),
      );
      canvas.restore();
    }
  }

  @override
  bool shouldRepaint(SuccessPainter oldDelegate) =>
      oldDelegate.t != t || oldDelegate.confetti != confetti;
}
