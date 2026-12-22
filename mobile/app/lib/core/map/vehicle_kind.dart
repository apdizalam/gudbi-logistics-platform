import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../l10n/l10n.dart';

/// The kind of vehicle a driver uses, read from the vehicle type on their profile. The
/// profile field is free text ("Motorbike", "Toyota Vitz", "Mooto"), so it is matched on
/// words; anything not recognised is [other] and is drawn as a plain direction marker rather
/// than guessed.
enum VehicleKind {
  motorcycle,
  bicycle,
  car,
  van,
  truck,
  other;

  /// Words, in English and Somali, that name each kind. Checked in this order, so
  /// "bicycle" is not read as a motorbike and "pickup truck" is a truck.
  static const _words = <VehicleKind, List<String>>{
    bicycle: ['bicycle', 'bicycl', 'pedal', 'baaskiil', 'bushkuleeti'],
    motorcycle: ['motor', 'moto', 'mooto', 'bike', 'scooter', 'boda'],
    truck: ['truck', 'lorry', 'xamuul', 'fuso', 'hino', 'tipper', 'pickup'],
    van: ['van', 'hiace', 'minibus', 'bus', 'noah', 'voxy'],
    car: [
      'car',
      'sedan',
      'saloon',
      'taxi',
      'suv',
      'hatch',
      'baabuur',
      'gaadhi',
      'gaari',
      'vitz',
      'corolla',
      'toyota',
    ],
  };

  /// The kind a profile's vehicle type names, or [other].
  static VehicleKind fromLabel(String? label) {
    final text = (label ?? '').toLowerCase();
    if (text.trim().isEmpty) return other;
    for (final MapEntry(key: kind, value: words) in _words.entries) {
      if (words.any(text.contains)) return kind;
    }
    return other;
  }

  /// The kind in the user's language.
  String label(AppLocalizations l10n) => switch (this) {
    motorcycle => l10n.vehicleMotorcycle,
    bicycle => l10n.vehicleBicycle,
    car => l10n.vehicleCar,
    van => l10n.vehicleVan,
    truck => l10n.vehicleTruck,
    other => l10n.vehicleOther,
  };

  /// A small icon for cards and lists (the map draws its own top-down marker).
  IconData get icon => switch (this) {
    motorcycle => LucideIcons.motorbike,
    bicycle => LucideIcons.bike,
    car => LucideIcons.carFront,
    van => LucideIcons.van,
    truck => LucideIcons.truck,
    other => LucideIcons.navigation,
  };
}
