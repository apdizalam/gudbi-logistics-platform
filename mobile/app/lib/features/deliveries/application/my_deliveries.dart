import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../auth/application/auth_controller.dart';
import '../data/deliveries_repository.dart';
import '../domain/delivery.dart';

/// The signed-in customer's deliveries, newest first. Empty when nobody is signed in.
/// Kept while the app runs, so switching tabs does not reload it; rebuilt when the user
/// changes. Refresh with `ref.invalidate(myDeliveriesProvider)`.
///
/// No automatic retry: Riverpod would otherwise keep calling the backend after an error
/// (even a 401). The error state shows instead, and the customer chooses Try again.
final myDeliveriesProvider = FutureProvider<List<Delivery>>((ref) async {
  final auth = ref.watch(authControllerProvider);
  if (auth is! SignedIn) return const [];
  final list = await ref
      .watch(deliveriesRepositoryProvider)
      .mine(auth.accessToken);
  return [...list]..sort((a, b) => b.createdAt.compareTo(a.createdAt));
}, retry: (_, _) => null);

/// Only the deliveries still in progress, for the home screen.
final activeDeliveriesProvider = Provider<AsyncValue<List<Delivery>>>(
  (ref) => ref
      .watch(myDeliveriesProvider)
      .whenData(
        (all) => [
          for (final d in all)
            if (d.isActive) d,
        ],
      ),
);
