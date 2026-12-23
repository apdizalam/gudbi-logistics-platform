import 'package:material_ui/material_ui.dart';

import '../tokens.dart';

/// White card with a slate border; tappable when [onTap] is set (whole card is the target).
class GaarsiCard extends StatelessWidget {
  const GaarsiCard({
    super.key,
    required this.child,
    this.onTap,
    this.padding = const EdgeInsets.all(GaarsiSpacing.lg),
    this.semanticLabel,
  });

  final Widget child;
  final VoidCallback? onTap;
  final EdgeInsetsGeometry padding;
  final String? semanticLabel;

  @override
  Widget build(BuildContext context) {
    final body = Padding(padding: padding, child: child);
    return Semantics(
      container: true,
      button: onTap != null,
      label: semanticLabel,
      child: Card(
        clipBehavior: Clip.antiAlias,
        child: onTap == null
            ? body
            : InkWell(
                onTap: onTap,
                child: ConstrainedBox(
                  constraints: const BoxConstraints(
                    minHeight: GaarsiSizes.minTouchTarget,
                  ),
                  child: body,
                ),
              ),
      ),
    );
  }
}
