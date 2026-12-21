import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'tokens.dart';

/// Whether looping decorative motion (a pulsing map marker, the current timeline step)
/// runs. It also stops when the user asks the system for reduced motion. Widget tests turn
/// it off so screens settle.
final ambientMotionProvider = Provider<bool>((ref) => true);

/// Repeats [GudbiMotion.pulse] while ambient motion is on and [active] is true, and calls
/// [builder] with the phase (0 → 1). Otherwise it builds once with 0 and does not tick.
class GudbiPulse extends ConsumerStatefulWidget {
  const GudbiPulse({super.key, required this.builder, this.active = true});

  final Widget Function(BuildContext context, double phase) builder;
  final bool active;

  @override
  ConsumerState<GudbiPulse> createState() => _GudbiPulseState();
}

class _GudbiPulseState extends ConsumerState<GudbiPulse>
    with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(
    vsync: this,
    duration: GudbiMotion.pulse,
  );

  void _sync() {
    final run =
        widget.active &&
        ref.read(ambientMotionProvider) &&
        !MediaQuery.disableAnimationsOf(context);
    if (run && !_c.isAnimating) {
      _c.repeat();
    } else if (!run && _c.isAnimating) {
      _c
        ..stop()
        ..value = 0;
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _sync();
  }

  @override
  void didUpdateWidget(GudbiPulse oldWidget) {
    super.didUpdateWidget(oldWidget);
    _sync();
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    ref.watch(ambientMotionProvider);
    return AnimatedBuilder(
      animation: _c,
      builder: (context, _) => widget.builder(context, _c.value),
    );
  }
}
