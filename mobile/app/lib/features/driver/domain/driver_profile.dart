/// The driver's own vehicle record from GET or PATCH /api/v1/driver/me (FR-DRV-02).
class DriverProfile {
  const DriverProfile({required this.vehicleType, this.plateNumber});

  final String vehicleType;
  final String? plateNumber;

  /// Reads `{ driver: { vehicleType, plateNumber } }`.
  factory DriverProfile.fromResponse(Map<String, dynamic>? body) {
    final driver = body?['driver'];
    if (driver is! Map<String, dynamic> || driver['vehicleType'] is! String) {
      throw const FormatException('No driver in the response');
    }
    final plate = driver['plateNumber'];
    return DriverProfile(
      vehicleType: driver['vehicleType'] as String,
      plateNumber: plate is String && plate.isNotEmpty ? plate : null,
    );
  }
}

/// The same limits as the backend's driver schema (vehicle type 2–40, plate 2–20, optional).
abstract final class VehicleRules {
  static const typeMin = 2;
  static const typeMax = 40;
  static const plateMin = 2;
  static const plateMax = 20;
}

/// Up to two capital initials for the avatar: "Galaxy Tester" → "GT", "Amina" → "A".
String initialsOf(String fullName) {
  final words = fullName
      .trim()
      .split(RegExp(r'\s+'))
      .where((w) => w.isNotEmpty);
  return words
      .take(2)
      .map((w) => String.fromCharCode(w.runes.first).toUpperCase())
      .join();
}
