import 'package:material_ui/material_ui.dart';

import '../../l10n/l10n.dart';
import '../tokens.dart';
import '../typography.dart';

enum GudbiButtonVariant {
  /// Orange fill, navy text: the one main action on a screen.
  primary,

  /// Navy outline: other actions.
  secondary,

  /// Text only: low-emphasis actions and links.
  tertiary,

  /// Red fill, white text: destructive actions (cancel a delivery, delete).
  danger,
}

/// The GUDBI button: 48 dp tall, optional icon and loading state.
class GudbiButton extends StatelessWidget {
  const GudbiButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.variant = GudbiButtonVariant.primary,
    this.icon,
    this.loading = false,
    this.expand = true,
  });

  final String label;
  final VoidCallback? onPressed;
  final GudbiButtonVariant variant;
  final IconData? icon;

  /// Shows a spinner and ignores taps (e.g. while a request runs).
  final bool loading;

  /// Fills the available width (the default on forms).
  final bool expand;

  @override
  Widget build(BuildContext context) {
    final action = loading ? null : onPressed;
    final content = _content();
    final button = switch (variant) {
      GudbiButtonVariant.primary => FilledButton(
        onPressed: action,
        child: content,
      ),
      GudbiButtonVariant.secondary => OutlinedButton(
        onPressed: action,
        child: content,
      ),
      GudbiButtonVariant.tertiary => TextButton(
        onPressed: action,
        child: content,
      ),
      GudbiButtonVariant.danger => FilledButton(
        onPressed: action,
        style: FilledButton.styleFrom(
          backgroundColor: GudbiColors.errorText,
          foregroundColor: GudbiColors.white,
        ),
        child: content,
      ),
    };
    return Semantics(
      button: true,
      enabled: action != null,
      label: loading ? context.l10n.inProgress(label) : null,
      child: expand ? SizedBox(width: double.infinity, child: button) : button,
    );
  }

  Widget _content() {
    if (loading) {
      return Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          const SizedBox.square(
            dimension: GudbiSizes.iconMedium,
            child: CircularProgressIndicator(strokeWidth: 2),
          ),
          const SizedBox(width: GudbiSpacing.sm),
          Flexible(child: Text(label, style: GudbiTypography.button)),
        ],
      );
    }
    if (icon == null) return Text(label);
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: GudbiSizes.iconMedium),
        const SizedBox(width: GudbiSpacing.sm),
        // A long label (Somali is often longer) wraps instead of overflowing.
        Flexible(child: Text(label, textAlign: TextAlign.center)),
      ],
    );
  }
}
