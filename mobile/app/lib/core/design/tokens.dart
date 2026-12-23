import 'package:flutter/painting.dart';

/// GUDBI design tokens for Flutter (docs/02-brand-identity-design-system.md, sections 8, 9, 12).
///
/// This file is the ONLY place raw colour values are allowed in `lib/`
/// (enforced by test/design_system/no_raw_colors_test.dart).
abstract final class GudbiColors {
  // Brand (approved, fixed)
  /// Deep Navy Blue: structure (navigation, headers, selected states).
  static const navy = Color(0xFF172554);

  /// Vibrant Orange: action and motion. Fills only; text on orange must be navy.
  static const orange = Color(0xFFFF8A24);
  static const white = Color(0xFFFFFFFF);

  /// Orange-toned text on white (5.53:1). Never use [orange] for text on white (2.36:1).
  static const orangeText = Color(0xFF9E5616);

  // Neutrals
  /// Page background.
  static const slate50 = Color(0xFFF8FAFC);
  static const slate100 = Color(0xFFF1F5F9);

  /// Borders, dividers, inputs.
  static const slate200 = Color(0xFFE2E8F0);

  /// Secondary text on white or the page background only.
  static const slate500 = Color(0xFF64748B);

  /// Secondary text on muted surfaces (6.92:1).
  static const slate600 = Color(0xFF475569);

  /// Main text.
  static const slate900 = Color(0xFF0F172A);

  // Status: fills and icons, plus darker text variants for words.
  static const success = Color(0xFF16A34A);
  static const successText = Color(0xFF15803D);
  static const successSurface = Color(0xFFDCFCE7);
  static const error = Color(0xFFDC2626);
  static const errorText = Color(0xFFB91C1C);
  static const errorSurface = Color(0xFFFEE2E2);
  static const warning = Color(0xFFF59E0B);
  static const warningText = Color(0xFFB45309);
  static const warningSurface = Color(0xFFFEF3C7);
  static const info = Color(0xFF2563EB);
  static const infoText = Color(0xFF1D4ED8);
  static const infoSurface = Color(0xFFDBEAFE);

  /// Navy at low opacity: selected states and subtle navy discs.
  static const navySurface = Color(0xFFE6E9F2);

  /// Orange at low opacity: active-delivery highlights.
  static const orangeSurface = Color(0xFFFFEEDD);

  // Brand scenes (onboarding, customer Home): the night sky of the scene artwork.
  /// Behind the brand scenes; white text on it is 16.0:1.
  static const night = Color(0xFF101F48);

  /// Secondary text on [night] or [navy] (10.9:1 on night).
  static const onNightMuted = Color(0xFFCBD6EC);

  /// Inactive page marks on [night]; decoration only, never text.
  static const onNightSubtle = Color(0xFF506086);

  /// Hairlines and translucent fills on [night].
  static const onNightLine = Color(0x33FFFFFF);
  static const onNightFill = Color(0x18FFFFFF);

  // Maps
  /// Behind the map tiles while they load: the land colour of the OSM style, so a tile
  /// still on its way reads as quiet land rather than a broken grid.
  static const mapLand = Color(0xFFF2EFE9);

  /// The road already driven on a live map.
  static const routeDriven = Color(0xFF94A3B8);

  /// Soft shadow under map markers.
  static const markerShadow = Color(0x330F172A);
}

/// 4 px base spacing.
abstract final class GudbiSpacing {
  static const xxs = 2.0;
  static const xs = 4.0;
  static const sm = 8.0;
  static const md = 12.0;
  static const lg = 16.0;
  static const xl = 24.0;
  static const xxl = 32.0;
  static const xxxl = 48.0;
}

/// Radius: 6 / 10 / 12 / 16 / 24 / full.
abstract final class GudbiRadius {
  static const xs = 6.0;
  static const sm = 10.0;
  static const md = 12.0;
  static const lg = 16.0;
  static const xl = 24.0;
  static const full = 999.0;
}

/// Component heights 32 / 40 / 48; every touch target is at least 48 dp.
abstract final class GudbiSizes {
  static const minTouchTarget = 48.0;
  static const controlSmall = 32.0;
  static const controlMedium = 40.0;
  static const controlLarge = 48.0;
  static const iconSmall = 16.0;
  static const iconMedium = 20.0;
  static const iconLarge = 24.0;
}

/// Motion durations.
abstract final class GudbiMotion {
  static const fast = Duration(milliseconds: 120);
  static const base = Duration(milliseconds: 180);
  static const slow = Duration(milliseconds: 260);

  /// Moving between onboarding pages and Home cards.
  static const page = Duration(milliseconds: 360);

  /// The vehicle gliding from one received position to the next when the time between
  /// them is unknown. Otherwise it glides for as long as the positions were apart (up to
  /// [vehicleMax]), so it moves steadily instead of jumping and waiting.
  static const vehicle = Duration(milliseconds: 900);
  static const vehicleMax = Duration(milliseconds: 6000);

  /// One breath of a pulsing map marker or the current timeline step.
  static const pulse = Duration(milliseconds: 1600);

  /// The camera following the vehicle.
  static const camera = Duration(milliseconds: 700);

  /// The one-time delivered celebration.
  static const celebrate = Duration(milliseconds: 1550);
}
