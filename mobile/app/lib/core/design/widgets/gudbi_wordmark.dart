import 'package:material_ui/material_ui.dart';

import '../tokens.dart';
import '../typography.dart';

/// "GUDBI" as text. The logo is not approved yet, so no symbol is drawn (brand doc §5).
class GudbiWordmark extends StatelessWidget {
  const GudbiWordmark({super.key, this.onDark = false, this.size = 28});

  /// White on navy or dark backgrounds; navy otherwise.
  final bool onDark;
  final double size;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      header: true,
      label: 'GUDBI',
      excludeSemantics: true,
      child: Text(
        'GUDBI',
        style: GudbiTypography.wordmark.copyWith(
          fontSize: size,
          height: 1.15,
          color: onDark ? GudbiColors.white : GudbiColors.navy,
        ),
      ),
    );
  }
}
