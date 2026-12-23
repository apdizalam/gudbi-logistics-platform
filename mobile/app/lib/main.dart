import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'app.dart';

void main() {
  // Keeps only the Lucide glyphs the app uses in release builds.
  LucideIcons.forceCompileTimeTreeShaking();
  runApp(const ProviderScope(child: GaarsiApp()));
}
