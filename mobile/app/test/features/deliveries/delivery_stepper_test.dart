import 'package:flutter_test/flutter_test.dart';
import 'package:gudbi/core/design/widgets/status_pill.dart';
import 'package:gudbi/features/deliveries/domain/delivery.dart';
import 'package:gudbi/features/deliveries/presentation/delivery_stepper.dart';

import 'delivery_detail_test.dart' show full;

DateTime t(int minute) => DateTime.utc(2026, 12, 21, 6, minute);

DeliveryEvent e(String id, DeliveryStatus? from, DeliveryStatus to, int at) =>
    DeliveryEvent(id: id, fromStatus: from, toStatus: to, createdAt: t(at));

void main() {
  const s = DeliveryStatus.values;
  final pending = s.byName('pending'), assigned = s.byName('assigned');
  final accepted = s.byName('accepted'), pickedUp = s.byName('pickedUp');
  final inTransit = s.byName('inTransit'), delivered = s.byName('delivered');

  test('completed steps carry their recorded time, upcoming ones none', () {
    final steps = stepsFor(full('PICKED_UP'), [
      e('1', null, pending, 0),
      e('2', pending, assigned, 1),
      e('3', assigned, accepted, 2),
      e('4', accepted, pickedUp, 5),
    ]);
    expect(steps.map((x) => x.state), [
      StepState.done,
      StepState.done,
      StepState.done,
      StepState.current,
      StepState.upcoming,
      StepState.upcoming,
    ]);
    expect(steps[1].at, t(1));
    expect(steps[3].at, t(5));
    expect(steps[4].at, isNull);
    expect(steps.every((x) => !x.reassigned), isTrue);
  });

  test('delivered: every step is done', () {
    final steps = stepsFor(full('DELIVERED'), [
      e('1', null, pending, 0),
      e('6', inTransit, delivered, 20),
    ]);
    expect(steps.every((x) => x.state == StepState.done), isTrue);
    expect(steps.last.at, t(20));
  });

  test('a declined or expired assignment is reached again and noted', () {
    final steps = stepsFor(full('ASSIGNED'), [
      e('1', null, pending, 0),
      e('2', pending, assigned, 1),
      e('3', assigned, accepted, 2),
      e('4', accepted, pending, 12), // expired / declined
      e('5', pending, assigned, 14),
    ]);
    expect(steps[1].state, StepState.current);
    expect(steps[1].at, t(14));
    expect(steps[1].reassigned, isTrue);
    // The old acceptance is not shown as current progress.
    expect(steps[2].state, StepState.upcoming);
    expect(steps[2].at, isNull);
  });

  test('a cancelled delivery ends after the steps it reached', () {
    final steps = stepsFor(full('CANCELLED'), [
      e('1', null, pending, 0),
      e('2', pending, assigned, 1),
      DeliveryEvent(
        id: '3',
        fromStatus: assigned,
        toStatus: DeliveryStatus.cancelled,
        createdAt: t(4),
        note: 'Customer asked',
      ),
    ]);
    expect(steps.map((x) => x.status), [
      pending,
      assigned,
      DeliveryStatus.cancelled,
    ]);
    expect(steps.last.state, StepState.ended);
    expect(steps.last.at, t(4));
    expect(steps.last.note, 'Customer asked');
  });
}
