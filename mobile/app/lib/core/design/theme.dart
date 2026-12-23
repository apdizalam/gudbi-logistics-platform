import 'package:material_ui/material_ui.dart';

import 'tokens.dart';
import 'typography.dart';

/// Material 3 light theme from the GUDBI tokens (the MVP is light only; dark tokens later).
abstract final class AppTheme {
  static ThemeData get light {
    const scheme = ColorScheme.light(
      primary: GudbiColors.navy,
      onPrimary: GudbiColors.white,
      primaryContainer: GudbiColors.navySurface,
      onPrimaryContainer: GudbiColors.navy,
      secondary: GudbiColors.orange,
      onSecondary: GudbiColors.navy, // never white on orange
      secondaryContainer: GudbiColors.orangeSurface,
      onSecondaryContainer: GudbiColors.navy,
      surface: GudbiColors.white,
      onSurface: GudbiColors.slate900,
      onSurfaceVariant: GudbiColors.slate600,
      surfaceContainerHighest: GudbiColors.slate100,
      error: GudbiColors.errorText,
      onError: GudbiColors.white,
      outline: GudbiColors.slate200,
      outlineVariant: GudbiColors.slate200,
    );
    const roundedMd = RoundedRectangleBorder(
      borderRadius: BorderRadius.all(Radius.circular(GudbiRadius.md)),
    );
    const minButton = Size(GudbiSizes.minTouchTarget, GudbiSizes.controlLarge);
    const buttonPadding = EdgeInsets.symmetric(horizontal: GudbiSpacing.xl);

    OutlineInputBorder inputBorder(Color color, [double width = 1]) =>
        OutlineInputBorder(
          borderRadius: const BorderRadius.all(Radius.circular(GudbiRadius.sm)),
          borderSide: BorderSide(color: color, width: width),
        );

    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      fontFamily: GudbiTypography.body,
      textTheme: GudbiTypography.textTheme,
      scaffoldBackgroundColor: GudbiColors.slate50,
      materialTapTargetSize: MaterialTapTargetSize.padded,
      appBarTheme: AppBarTheme(
        backgroundColor: GudbiColors.navy,
        foregroundColor: GudbiColors.white,
        elevation: 0,
        titleTextStyle: GudbiTypography.h4.copyWith(color: GudbiColors.white),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: GudbiColors.orange,
          foregroundColor: GudbiColors.navy, // never white on orange
          disabledBackgroundColor: GudbiColors.slate200,
          disabledForegroundColor: GudbiColors.slate600,
          minimumSize: minButton,
          padding: buttonPadding,
          textStyle: GudbiTypography.button,
          shape: roundedMd,
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: GudbiColors.navy,
          side: const BorderSide(color: GudbiColors.navy),
          minimumSize: minButton,
          padding: buttonPadding,
          textStyle: GudbiTypography.button,
          shape: roundedMd,
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: GudbiColors.navy,
          minimumSize: minButton,
          textStyle: GudbiTypography.button,
          shape: roundedMd,
        ),
      ),
      inputDecorationTheme: InputDecorationThemeData(
        filled: true,
        fillColor: GudbiColors.white,
        contentPadding: const EdgeInsets.symmetric(
          horizontal: GudbiSpacing.lg,
          vertical: GudbiSpacing.md,
        ),
        labelStyle: GudbiTypography.bodyMedium.copyWith(
          color: GudbiColors.slate500,
        ),
        floatingLabelStyle: GudbiTypography.bodySmall.copyWith(
          color: GudbiColors.navy,
        ),
        helperStyle: GudbiTypography.caption.copyWith(
          color: GudbiColors.slate500,
        ),
        errorStyle: GudbiTypography.caption.copyWith(
          color: GudbiColors.errorText,
        ),
        border: inputBorder(GudbiColors.slate200),
        enabledBorder: inputBorder(GudbiColors.slate200),
        disabledBorder: inputBorder(GudbiColors.slate200),
        focusedBorder: inputBorder(GudbiColors.navy, 2),
        errorBorder: inputBorder(GudbiColors.errorText),
        focusedErrorBorder: inputBorder(GudbiColors.errorText, 2),
      ),
      cardTheme: const CardThemeData(
        color: GudbiColors.white,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.all(Radius.circular(GudbiRadius.md)),
          side: BorderSide(color: GudbiColors.slate200),
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: GudbiColors.white,
        indicatorColor: GudbiColors.navySurface,
        height: 64,
        labelTextStyle: WidgetStateProperty.resolveWith(
          (states) => GudbiTypography.caption.copyWith(
            color: states.contains(WidgetState.selected)
                ? GudbiColors.navy
                : GudbiColors.slate500,
            fontWeight: states.contains(WidgetState.selected)
                ? FontWeight.w600
                : FontWeight.w400,
          ),
        ),
        iconTheme: WidgetStateProperty.resolveWith(
          (states) => IconThemeData(
            size: GudbiSizes.iconLarge,
            color: states.contains(WidgetState.selected)
                ? GudbiColors.navy
                : GudbiColors.slate500,
          ),
        ),
      ),
      dividerTheme: const DividerThemeData(
        color: GudbiColors.slate200,
        thickness: 1,
      ),
      progressIndicatorTheme: const ProgressIndicatorThemeData(
        color: GudbiColors.orange,
      ),
    );
  }
}
