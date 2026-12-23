import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/design/ambient_motion.dart';
import '../../../core/design/design_system.dart';
import '../../../core/l10n/l10n.dart';
import '../domain/delivery.dart';

/// Where a step of the delivery stands.
enum StepState { done, current, upcoming, ended }

/// One row of the stepper: a status on the happy path, or how the delivery ended.
class DeliveryStep {
  const DeliveryStep({
    required this.status,
    required this.state,
    this.at,
    this.note,
    this.reassigned = false,
  });

  final DeliveryStatus status;
  final StepState state;

  /// When the delivery reached this step, from the recorded events (never invented).
  final DateTime? at;
  final String? note;

  /// The delivery went back to pending and was assigned again before this step.
  final bool reassigned;
}

/// The steps for [delivery] from its recorded [events] (oldest first). A step's time is the
/// latest time the delivery entered it; going back (a decline or an expired assignment
/// returns it to Pending) clears the later steps, which are reached again on reassignment.
/// A cancelled or failed delivery keeps the steps it reached and ends with that outcome.
List<DeliveryStep> stepsFor(Delivery delivery, List<DeliveryEvent> events) {
  const path = DeliveryStatusPhase.path;
  final at = <DeliveryStatus, DateTime>{
    DeliveryStatus.pending: delivery.createdAt,
  };
  var reassigned = false;
  DeliveryEvent? ending;
  final sorted = [...events]
    ..sort((a, b) => a.createdAt.compareTo(b.createdAt));
  for (final e in sorted) {
    final i = path.indexOf(e.toStatus);
    if (i < 0) {
      ending = e;
      continue;
    }
    if (e.fromStatus != null && path.indexOf(e.fromStatus!) > i) {
      reassigned = true;
    }
    at[e.toStatus] = e.createdAt;
    for (final later in path.skip(i + 1)) {
      at.remove(later);
    }
  }

  final status = delivery.status;
  final ended =
      status == DeliveryStatus.cancelled || status == DeliveryStatus.failed;
  final current = path.indexOf(status);
  final steps = <DeliveryStep>[];
  if (ended) {
    final reached = path.lastIndexWhere(at.containsKey);
    for (var i = 0; i <= reached; i++) {
      steps.add(
        DeliveryStep(
          status: path[i],
          state: StepState.done,
          at: at[path[i]],
          reassigned: reassigned && path[i] == DeliveryStatus.assigned,
        ),
      );
    }
    steps.add(
      DeliveryStep(
        status: status,
        state: StepState.ended,
        at: ending?.toStatus == status ? ending!.createdAt : delivery.updatedAt,
        note: status == DeliveryStatus.failed
            ? delivery.failureReason
            : ending?.note,
      ),
    );
    return steps;
  }
  for (var i = 0; i < path.length; i++) {
    final s = path[i];
    final state = status == DeliveryStatus.delivered || i < current
        ? StepState.done
        : i == current
        ? StepState.current
        : StepState.upcoming;
    steps.add(
      DeliveryStep(
        status: s,
        state: state,
        at: state == StepState.upcoming ? null : at[s],
        reassigned: reassigned && s == DeliveryStatus.assigned,
      ),
    );
  }
  return steps;
}

/// A vertical stepper of the delivery's progress: completed steps with a green check and
/// their time, the current step highlighted in orange (breathing while the delivery moves),
/// the steps still to come in grey without a time.
class DeliveryStepper extends StatelessWidget {
  const DeliveryStepper({super.key, required this.steps});

  final List<DeliveryStep> steps;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final time = MaterialLocalizations.of(context);
    String when(DateTime t) {
      final local = t.toLocal();
      final today = DateUtils.isSameDay(local, DateTime.now());
      final clock = time.formatTimeOfDay(TimeOfDay.fromDateTime(local));
      return today ? clock : '${time.formatShortMonthDay(local)} · $clock';
    }

    return Semantics(
      container: true,
      child: Column(
        key: const Key('status-stepper'),
        children: [
          for (final (i, step) in steps.indexed)
            _StepRow(
              key: Key('step-${step.status.apiValue}-${step.state.name}'),
              step: step,
              label: step.status.label(l10n),
              time: step.at == null ? null : when(step.at!),
              note: [
                if (step.reassigned) l10n.stepReassigned,
                if (step.note != null && step.note!.isNotEmpty) step.note!,
              ].join(' · '),
              last: i == steps.length - 1,
              nextDone:
                  i + 1 < steps.length &&
                  steps[i + 1].state != StepState.upcoming,
            ),
        ],
      ),
    );
  }
}

class _StepRow extends StatelessWidget {
  const _StepRow({
    super.key,
    required this.step,
    required this.label,
    required this.time,
    required this.note,
    required this.last,
    required this.nextDone,
  });

  final DeliveryStep step;
  final String label;
  final String? time;
  final String note;
  final bool last;

  /// The line below is complete (the next step was reached).
  final bool nextDone;

  @override
  Widget build(BuildContext context) {
    final state = step.state;
    const dot = 28.0;
    final Widget indicator = switch (state) {
      StepState.done => const _Dot(
        color: GudbiColors.success,
        child: Icon(
          LucideIcons.check,
          size: GudbiSizes.iconSmall,
          color: GudbiColors.white,
        ),
      ),
      StepState.current => GudbiPulse(
        builder: (_, t) => Stack(
          alignment: Alignment.center,
          clipBehavior: Clip.none,
          children: [
            Container(
              width: dot + 14 * t,
              height: dot + 14 * t,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: GudbiColors.orange.withValues(alpha: .35 * (1 - t)),
              ),
            ),
            const _Dot(color: GudbiColors.orange, child: _InnerDot()),
          ],
        ),
      ),
      StepState.upcoming => Container(
        width: dot,
        height: dot,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: GudbiColors.white,
          border: Border.all(color: GudbiColors.slate200, width: 2),
        ),
      ),
      StepState.ended => const _Dot(
        color: GudbiColors.error,
        child: Icon(
          LucideIcons.x,
          size: GudbiSizes.iconSmall,
          color: GudbiColors.white,
        ),
      ),
    };
    final titleColor = switch (state) {
      StepState.upcoming => GudbiColors.slate500,
      StepState.ended => GudbiColors.errorText,
      _ => GudbiColors.slate900,
    };
    return Semantics(
      label: [label, ?time].join(', '),
      excludeSemantics: true,
      child: IntrinsicHeight(
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            SizedBox(
              width: dot + 8,
              child: Column(
                children: [
                  SizedBox(
                    width: dot + 8,
                    height: dot + 4,
                    child: Center(child: indicator),
                  ),
                  if (!last)
                    Expanded(
                      child: AnimatedContainer(
                        duration: GudbiMotion.slow,
                        width: 3,
                        decoration: BoxDecoration(
                          color: nextDone
                              ? GudbiColors.success
                              : GudbiColors.slate200,
                          borderRadius: BorderRadius.circular(GudbiRadius.full),
                        ),
                      ),
                    ),
                ],
              ),
            ),
            const SizedBox(width: GudbiSpacing.sm),
            Expanded(
              child: Padding(
                padding: EdgeInsets.only(
                  top: GudbiSpacing.xs,
                  bottom: last ? 0 : GudbiSpacing.md,
                ),
                child: AnimatedContainer(
                  duration: GudbiMotion.slow,
                  padding: state == StepState.current
                      ? const EdgeInsets.symmetric(
                          horizontal: GudbiSpacing.sm,
                          vertical: GudbiSpacing.xs,
                        )
                      : EdgeInsets.zero,
                  decoration: BoxDecoration(
                    color: state == StepState.current
                        ? GudbiColors.orangeSurface
                        : GudbiColors.white.withValues(alpha: 0),
                    borderRadius: BorderRadius.circular(GudbiRadius.sm),
                  ),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              label,
                              style: GudbiTypography.bodyMedium.copyWith(
                                color: titleColor,
                                fontWeight: state == StepState.upcoming
                                    ? null
                                    : FontWeight.w700,
                              ),
                            ),
                            if (note.isNotEmpty)
                              Text(
                                note,
                                style: GudbiTypography.caption.copyWith(
                                  color: GudbiColors.slate600,
                                ),
                              ),
                          ],
                        ),
                      ),
                      if (time != null)
                        Text(
                          time!,
                          style: GudbiTypography.caption.copyWith(
                            color: state == StepState.current
                                ? GudbiColors.orangeText
                                : GudbiColors.slate600,
                            fontWeight: state == StepState.current
                                ? FontWeight.w700
                                : null,
                          ),
                        ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Dot extends StatelessWidget {
  const _Dot({required this.color, required this.child});

  final Color color;
  final Widget child;

  @override
  Widget build(BuildContext context) => Container(
    width: 28,
    height: 28,
    decoration: BoxDecoration(color: color, shape: BoxShape.circle),
    child: Center(child: child),
  );
}

class _InnerDot extends StatelessWidget {
  const _InnerDot();

  @override
  Widget build(BuildContext context) => Container(
    width: 10,
    height: 10,
    decoration: const BoxDecoration(
      color: GudbiColors.white,
      shape: BoxShape.circle,
    ),
  );
}
