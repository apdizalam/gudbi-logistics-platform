import 'package:material_ui/material_ui.dart';

import 'tokens.dart';
import 'typography.dart';

/// Material 3 light theme from the GAARSI tokens (the MVP is light only; dark tokens later).
abstract final class AppTheme {
  static ThemeData get light {
    const scheme = ColorScheme.light(
      primary: GaarsiColors.navy,
      onPrimary: GaarsiColors.white,
      primaryContainer: GaarsiColors.navySurface,
      onPrimaryContainer: GaarsiColors.navy,
      secondary: GaarsiColors.orange,
      onSecondary: GaarsiColors.navy, // never white on orange
      secondaryContainer: GaarsiColors.orangeSurface,
      onSecondaryContainer: GaarsiColors.navy,
      surface: GaarsiColors.white,
      onSurface: GaarsiColors.slate900,
      onSurfaceVariant: GaarsiColors.slate600,
      surfaceContainerHighest: GaarsiColors.slate100,
      error: GaarsiColors.errorText,
      onError: GaarsiColors.white,
      outline: GaarsiColors.slate200,
      outlineVariant: GaarsiColors.slate200,
    );
    const roundedMd = RoundedRectangleBorder(
      borderRadius: BorderRadius.all(Radius.circular(GaarsiRadius.md)),
    );
    const minButton = Size(
      GaarsiSizes.minTouchTarget,
      GaarsiSizes.controlLarge,
    );
    const buttonPadding = EdgeInsets.symmetric(horizontal: GaarsiSpacing.xl);

    OutlineInputBorder inputBorder(Color color, [double width = 1]) =>
        OutlineInputBorder(
          borderRadius: const BorderRadius.all(
            Radius.circular(GaarsiRadius.sm),
          ),
          borderSide: BorderSide(color: color, width: width),
        );

    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      fontFamily: GaarsiTypography.body,
      textTheme: GaarsiTypography.textTheme,
      scaffoldBackgroundColor: GaarsiColors.slate50,
      materialTapTargetSize: MaterialTapTargetSize.padded,
      appBarTheme: AppBarTheme(
        backgroundColor: GaarsiColors.navy,
        foregroundColor: GaarsiColors.white,
        elevation: 0,
        titleTextStyle: GaarsiTypography.h4.copyWith(color: GaarsiColors.white),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: GaarsiColors.orange,
          foregroundColor: GaarsiColors.navy, // never white on orange
          disabledBackgroundColor: GaarsiColors.slate200,
          disabledForegroundColor: GaarsiColors.slate600,
          minimumSize: minButton,
          padding: buttonPadding,
          textStyle: GaarsiTypography.button,
          shape: roundedMd,
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: GaarsiColors.navy,
          side: const BorderSide(color: GaarsiColors.navy),
          minimumSize: minButton,
          padding: buttonPadding,
          textStyle: GaarsiTypography.button,
          shape: roundedMd,
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: GaarsiColors.navy,
          minimumSize: minButton,
          textStyle: GaarsiTypography.button,
          shape: roundedMd,
        ),
      ),
      inputDecorationTheme: InputDecorationThemeData(
        filled: true,
        fillColor: GaarsiColors.white,
        contentPadding: const EdgeInsets.symmetric(
          horizontal: GaarsiSpacing.lg,
          vertical: GaarsiSpacing.md,
        ),
        labelStyle: GaarsiTypography.bodyMedium.copyWith(
          color: GaarsiColors.slate500,
        ),
        floatingLabelStyle: GaarsiTypography.bodySmall.copyWith(
          color: GaarsiColors.navy,
        ),
        helperStyle: GaarsiTypography.caption.copyWith(
          color: GaarsiColors.slate500,
        ),
        errorStyle: GaarsiTypography.caption.copyWith(
          color: GaarsiColors.errorText,
        ),
        border: inputBorder(GaarsiColors.slate200),
        enabledBorder: inputBorder(GaarsiColors.slate200),
        disabledBorder: inputBorder(GaarsiColors.slate200),
        focusedBorder: inputBorder(GaarsiColors.navy, 2),
        errorBorder: inputBorder(GaarsiColors.errorText),
        focusedErrorBorder: inputBorder(GaarsiColors.errorText, 2),
      ),
      cardTheme: const CardThemeData(
        color: GaarsiColors.white,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.all(Radius.circular(GaarsiRadius.md)),
          side: BorderSide(color: GaarsiColors.slate200),
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: GaarsiColors.white,
        indicatorColor: GaarsiColors.navySurface,
        height: 64,
        labelTextStyle: WidgetStateProperty.resolveWith(
          (states) => GaarsiTypography.caption.copyWith(
            color: states.contains(WidgetState.selected)
                ? GaarsiColors.navy
                : GaarsiColors.slate500,
            fontWeight: states.contains(WidgetState.selected)
                ? FontWeight.w600
                : FontWeight.w400,
          ),
        ),
        iconTheme: WidgetStateProperty.resolveWith(
          (states) => IconThemeData(
            size: GaarsiSizes.iconLarge,
            color: states.contains(WidgetState.selected)
                ? GaarsiColors.navy
                : GaarsiColors.slate500,
          ),
        ),
      ),
      dividerTheme: const DividerThemeData(
        color: GaarsiColors.slate200,
        thickness: 1,
      ),
      progressIndicatorTheme: const ProgressIndicatorThemeData(
        color: GaarsiColors.orange,
      ),
    );
  }
}
