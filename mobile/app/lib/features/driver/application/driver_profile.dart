import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../auth/application/auth_controller.dart';
import '../data/driver_repository.dart';
import '../domain/driver_profile.dart';

/// The signed-in driver's vehicle. Loaded when the Profile tab first opens.
class DriverProfileController extends AsyncNotifier<DriverProfile> {
  @override
  Future<DriverProfile> build() {
    final auth = ref.watch(authControllerProvider);
    if (auth is! SignedIn) throw StateError('Not signed in');
    return ref.read(driverRepositoryProvider).profile(auth.accessToken);
  }

  /// Saves new vehicle details. Throws [ApiException] so the edit screen can explain.
  Future<void> saveVehicle(String vehicleType, String plateNumber) async {
    final auth = ref.read(authControllerProvider);
    if (auth is! SignedIn) return;
    final plate = plateNumber.trim();
    final saved = await ref
        .read(driverRepositoryProvider)
        .updateVehicle(
          auth.accessToken,
          vehicleType: vehicleType.trim(),
          plateNumber: plate.isEmpty ? null : plate,
        );
    state = AsyncData(saved);
  }
}

final driverProfileProvider =
    AsyncNotifierProvider<DriverProfileController, DriverProfile>(
      DriverProfileController.new,
      // Show the error and let the driver tap Try again, instead of retrying forever.
      retry: (_, _) => null,
    );
