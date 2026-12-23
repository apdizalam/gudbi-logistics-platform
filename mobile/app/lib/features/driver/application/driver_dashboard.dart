import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../auth/application/auth_controller.dart';
import '../../deliveries/domain/delivery.dart';
import '../data/driver_repository.dart';

/// The current time; tests replace it to fix "today".
final clockProvider = Provider<DateTime Function()>((ref) => DateTime.now);

/// Everything assigned to the signed-in driver. No automatic retry: the error state shows
/// and the driver chooses Try again (see myDeliveriesProvider).
final driverJobsProvider = FutureProvider<List<Delivery>>((ref) async {
  final auth = ref.watch(authControllerProvider);
  if (auth is! SignedIn) return const [];
  return ref.watch(driverRepositoryProvider).jobs(auth.accessToken);
}, retry: (_, _) => null);

/// Today's jobs: every job still in progress (whatever day it was created), then the ones
/// finished today. Within each group, newest first.
final todaysJobsProvider = Provider<AsyncValue<List<Delivery>>>((ref) {
  final now = ref.watch(clockProvider)();
  bool today(DateTime t) {
    final l = t.toLocal();
    return l.year == now.year && l.month == now.month && l.day == now.day;
  }

  int newestFirst(Delivery a, Delivery b) => b.createdAt.compareTo(a.createdAt);
  return ref.watch(driverJobsProvider).whenData((all) {
    final active = [
      for (final d in all)
        if (d.isActive) d,
    ]..sort(newestFirst);
    final doneToday = [
      for (final d in all)
        if (!d.isActive && today(d.createdAt)) d,
    ]..sort(newestFirst);
    return [...active, ...doneToday];
  });
});

/// Whether the driver is online, and whether a change is being saved.
class Availability {
  const Availability({required this.online, this.saving = false});

  final bool online;
  final bool saving;
}

/// Online/offline (FR-DRV-03). A driver starts offline after signing in and goes online on
/// purpose: the backend has no read endpoint yet, and offline is the safe assumption
/// (no jobs, no location sharing).
class AvailabilityController extends Notifier<Availability> {
  @override
  Availability build() {
    ref.watch(authControllerProvider.select((a) => a is SignedIn));
    return const Availability(online: false);
  }

  /// Saves [online] on the backend. The switch shows the saved value only; on failure it
  /// stays where it was and the [ApiException] is rethrown for the screen to explain.
  Future<void> set(bool online) async {
    final auth = ref.read(authControllerProvider);
    if (auth is! SignedIn || state.saving || state.online == online) return;
    state = Availability(online: state.online, saving: true);
    try {
      final saved = await ref
          .read(driverRepositoryProvider)
          .setOnline(auth.accessToken, online);
      state = Availability(online: saved);
    } catch (_) {
      state = Availability(online: state.online);
      rethrow;
    }
  }
}

final availabilityProvider =
    NotifierProvider<AvailabilityController, Availability>(
      AvailabilityController.new,
    );
