import 'package:material_ui/material_ui.dart';

import 'tokens.dart';

/// The brand type scale. Plus Jakarta Sans for display and headings, Inter for everything else.
///
/// The font files are not bundled yet (brand/fonts is empty), so the device's system font is
/// used until they are; sizes, weights and line heights already follow the brand scale.
abstract final class GaarsiTypography {
  static const display = 'Plus Jakarta Sans';
  static const body = 'Inter';
  static const code = 'JetBrains Mono';

  static TextStyle _style(
    String family,
    double size,
    double lineHeight,
    FontWeight weight, {
    double? letterSpacing,
  }) => TextStyle(
    fontFamily: family,
    fontSize: size,
    height: lineHeight / size,
    fontWeight: weight,
    letterSpacing: letterSpacing,
    color: GaarsiColors.slate900,
  );

  // Display 48/56 · H1 32/40 · H2 24/32 · H3 20/28 · H4 18/26
  static final displayLarge = _style(display, 48, 56, FontWeight.w800);
  static final h1 = _style(display, 32, 40, FontWeight.w800);
  static final h2 = _style(display, 24, 32, FontWeight.w700);
  static final h3 = _style(display, 20, 28, FontWeight.w700);
  static final h4 = _style(body, 18, 26, FontWeight.w600);

  // Body Large 18/28 · Body 16/24 · Body Small 14/20 · Caption 12/16 · Label 12/16 caps
  static final bodyLarge = _style(body, 18, 28, FontWeight.w400);
  static final bodyMedium = _style(body, 16, 24, FontWeight.w400);
  static final bodySmall = _style(body, 14, 20, FontWeight.w400);
  static final caption = _style(body, 12, 16, FontWeight.w400);
  static final label = _style(
    body,
    12,
    16,
    FontWeight.w600,
    letterSpacing: 0.6,
  );

  // Button 15/20 · Code 13/20
  static final button = _style(body, 15, 20, FontWeight.w600);
  static final codeText = _style(code, 13, 20, FontWeight.w500);

  /// The wordmark: "GAARSI" in Plus Jakarta Sans ExtraBold (no symbol until a logo is approved).
  static final wordmark = _style(
    display,
    28,
    32,
    FontWeight.w800,
    letterSpacing: 1.5,
  );

  static TextTheme get textTheme => TextTheme(
    displayLarge: displayLarge,
    headlineLarge: h1,
    headlineMedium: h2,
    headlineSmall: h3,
    titleLarge: h3,
    titleMedium: h4,
    titleSmall: bodySmall.copyWith(fontWeight: FontWeight.w600),
    bodyLarge: bodyLarge,
    bodyMedium: bodyMedium,
    bodySmall: bodySmall,
    labelLarge: button,
    labelMedium: label,
    labelSmall: caption,
  );
}
