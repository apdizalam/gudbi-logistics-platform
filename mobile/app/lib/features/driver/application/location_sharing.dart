import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/design/widgets/status_pill.dart';
import '../../../core/location/location_source.dart';
import '../../../core/realtime/realtime.dart';
import '../../auth/application/auth_controller.dart';
import '../../auth/domain/auth_models.dart';
import '../../deliveries/domain/delivery.dart';
import '../data/driver_repository.dart';
import 'driver_dashboard.dart';

/// The fewest seconds between two positions sent (PERF-03 asks for 5–10 s while moving).
const shareEvery = Duration(seconds: 5);

/// Where location sharing stands, for the driver's home card.
sealed class SharingState {
  const SharingState();
}

/// Nothing to share: offline, or no accepted delivery (BR-07).
class SharingIdle extends SharingState {
  const SharingIdle();
}

/// Sharing is due; checking whether the app may read the location.
class SharingChecking extends SharingState {
  const SharingChecking(this.delivery);
  final Delivery delivery;
}

/// Sharing is due but the app may not read the location yet.
class SharingBlocked extends SharingState {
  const SharingBlocked(this.access, this.delivery);
  final LocationAccess access;
  final Delivery delivery;
}

/// Positions are going to the customer and the company.
class SharingOn extends SharingState {
  const SharingOn(this.delivery, {this.lastSentAt});
  final Delivery delivery;
  final DateTime? lastSentAt;
}

/// The delivery whose position is shared: the furthest along (in transit, then picked up,
/// then accepted).
Delivery? sharedDelivery(List<Delivery> jobs) {
  for (final status in const [
    DeliveryStatus.inTransit,
    DeliveryStatus.pickedUp,
    DeliveryStatus.accepted,
  ]) {
    for (final job in jobs) {
      if (job.status == status) return job;
    }
  }
  return null;
}

/// BR-07 / PRV-01 / FR-DRV-07: shares the driver's GPS only while they are online with an
/// accepted, picked-up or in-transit delivery, and stops as soon as that is no longer true.
class LocationSharing extends Notifier<SharingState> {
  @override
  SharingState build() {
    final auth = ref.watch(authControllerProvider);
    if (auth is! SignedIn || auth.user.role != AppRole.driver) {
      return const SharingIdle();
    }
    final online = ref.watch(availabilityProvider.select((a) => a.online));
    final jobs = ref.watch(driverJobsProvider).value ?? const <Delivery>[];
    final delivery = online ? sharedDelivery(jobs) : null;
    if (delivery == null) return const SharingIdle();
    Future.microtask(() => _start(auth.accessToken, delivery));
    return SharingChecking(delivery);
  }

  StreamSubscription<LocationFix>? _sub;
  DateTime? _lastSent;

  Future<void> _start(String token, Delivery delivery) async {
    final source = ref.read(locationSourceProvider);
    final access = await source.access();
    if (!ref.mounted) return;
    if (access != LocationAccess.granted) {
      state = SharingBlocked(access, delivery);
      return;
    }
    state = SharingOn(delivery);
    final sub = source.watch().listen(
      (fix) => _send(token, delivery, fix),
      onError: (_) {},
    );
    _sub = sub;
    ref.onDispose(() {
      sub.cancel();
      if (identical(_sub, sub)) _sub = null;
    });
  }

  Future<void> _send(String token, Delivery delivery, LocationFix fix) async {
    final now = DateTime.now();
    if (_lastSent != null && now.difference(_lastSent!) < shareEvery) return;
    _lastSent = now;
    final body = <String, Object?>{
      'deliveryId': delivery.id,
      'lat': fix.point.latitude,
      'lng': fix.point.longitude,
      'accuracy': fix.accuracy,
      'speed': fix.speed,
      'heading': fix.heading,
      'recordedAt': fix.at.toUtc().toIso8601String(),
    };
    var sent = await ref.read(realtimeProvider)?.sendLocation(body) ?? false;
    if (!sent) {
      // NFR-04: the socket is down (or refused); REST is the fallback.
      try {
        await ref.read(driverRepositoryProvider).sendLocation(token, body);
        sent = true;
      } on ApiException catch (e) {
        // The delivery ended or was taken away: reload, which stops sharing.
        if (e.code == 'NO_ACTIVE_DELIVERY' || e.code == 'NOT_FOUND') {
          if (ref.mounted) ref.invalidate(driverJobsProvider);
        }
      } catch (_) {
        // Offline for a moment: the next position tries again.
      }
    }
    if (sent && ref.mounted && state is SharingOn) {
      state = SharingOn(delivery, lastSentAt: now);
    }
  }

  /// After the in-app explanation: asks the system for permission, then starts.
  Future<void> allow() async {
    final current = state;
    if (current is! SharingBlocked) return;
    final source = ref.read(locationSourceProvider);
    switch (current.access) {
      case LocationAccess.blocked:
        await source.openAppSettings();
      case LocationAccess.serviceOff:
        await source.openLocationSettings();
      case LocationAccess.denied:
      case LocationAccess.granted:
        await source.request();
    }
    if (ref.mounted) ref.invalidateSelf();
  }

  /// Checks again (after the driver returns from the system settings).
  void recheck() {
    if (state is SharingBlocked) ref.invalidateSelf();
  }
}

final locationSharingProvider = NotifierProvider<LocationSharing, SharingState>(
  LocationSharing.new,
);
