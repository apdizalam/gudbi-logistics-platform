import 'dart:math' as math;

import 'package:flutter_test/flutter_test.dart';
import 'package:gaarsi/core/design/design_system.dart';
import 'package:material_ui/material_ui.dart';

/// WCAG 2.x contrast ratio between two opaque colours.
double contrast(Color a, Color b) {
  double lum(Color c) {
    double ch(double v) => v <= 0.03928
        ? v / 12.92
        : math.pow((v + 0.055) / 1.055, 2.4).toDouble();
    return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
  }

  final l1 = lum(a), l2 = lum(b);
  return (math.max(l1, l2) + 0.05) / (math.min(l1, l2) + 0.05);
}

void main() {
  group('brand contrast rules (doc 02, section 8)', () {
    test('navy text on orange passes; white on orange does not', () {
      expect(
        contrast(GaarsiColors.navy, GaarsiColors.orange),
        greaterThan(6.2),
      );
      expect(contrast(GaarsiColors.white, GaarsiColors.orange), lessThan(3));
    });

    test('orange-toned text on white passes AA', () {
      expect(
        contrast(GaarsiColors.orangeText, GaarsiColors.white),
        greaterThanOrEqualTo(4.5),
      );
    });

    test('secondary text passes AA on the surfaces it is allowed on', () {
      for (final bg in [GaarsiColors.white, GaarsiColors.slate50]) {
        expect(contrast(GaarsiColors.slate500, bg), greaterThanOrEqualTo(4.5));
      }
      expect(
        contrast(GaarsiColors.slate600, GaarsiColors.slate100),
        greaterThanOrEqualTo(4.5),
      );
    });

    test('white on navy and main text on the page pass AA', () {
      expect(contrast(GaarsiColors.white, GaarsiColors.navy), greaterThan(4.5));
      expect(
        contrast(GaarsiColors.slate900, GaarsiColors.slate50),
        greaterThan(4.5),
      );
    });
  });

  test('every status pill has AA contrast between its words and its fill', () {
    for (final status in DeliveryStatus.values) {
      final style = StatusPillStyle.of(status);
      expect(
        contrast(style.foreground, style.background),
        greaterThanOrEqualTo(4.5),
        reason: status.name,
      );
    }
  });

  test('button colours from the theme pass AA', () {
    final theme = AppTheme.light;
    Color resolve(WidgetStateProperty<Color?>? p) => p!.resolve({})!;
    final filled = theme.filledButtonTheme.style!;
    expect(
      contrast(
        resolve(filled.foregroundColor),
        resolve(filled.backgroundColor),
      ),
      greaterThanOrEqualTo(4.5),
    );
    expect(resolve(filled.foregroundColor), GaarsiColors.navy);
    expect(
      contrast(GaarsiColors.white, GaarsiColors.errorText),
      greaterThanOrEqualTo(4.5),
      reason: 'danger button',
    );
  });
}
