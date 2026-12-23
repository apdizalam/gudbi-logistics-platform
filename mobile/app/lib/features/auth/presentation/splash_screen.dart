import 'package:material_ui/material_ui.dart';

import '../../../core/design/design_system.dart';

/// Shown while the app checks for a saved session.
class SplashScreen extends StatelessWidget {
  const SplashScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: GaarsiColors.navy,
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const GaarsiWordmark(onDark: true, size: 36),
            const SizedBox(height: GaarsiSpacing.xl),
            const CircularProgressIndicator(color: GaarsiColors.orange),
          ],
        ),
      ),
    );
  }
}
