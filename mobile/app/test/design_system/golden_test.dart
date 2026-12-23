@Tags(['golden'])
library;

import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gaarsi/core/design/design_system.dart';
import 'package:gaarsi/core/l10n/l10n.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'component_sheet.dart';

/// Golden images of the components (test/design_system/goldens/).
///
/// Text uses Flutter's test font (block glyphs), because the brand fonts are not bundled
/// yet; the Lucide icon font is loaded so icons render.
///
/// The images are the Linux (CI) rendering. Windows and macOS anti-alias text edges a little
/// differently, so on those systems a larger difference is accepted: enough to catch a changed
/// colour, size or layout of a large element, while CI checks every pill and border closely.
/// After an intended visual change, take the new images from the "golden-failures" artifact of
/// the failed Mobile CI run (files ending in _testImage.png) and copy them over goldens/.
void main() {
  setUpAll(() async {
    final font = FontLoader('packages/lucide_icons_flutter/Lucide')
      ..addFont(
        rootBundle.load('packages/lucide_icons_flutter/assets/lucide.ttf'),
      );
    await font.load();
    // Rendering differs by a few anti-aliased pixels between Windows, macOS and Linux.
    final local = goldenFileComparator as LocalFileComparator;
    goldenFileComparator = _TolerantComparator(
      local.basedir.resolve('golden_test.dart'),
    );
  });

  Future<void> pumpPhone(
    WidgetTester tester,
    Widget child, {
    Widget? bottom,
  }) async {
    tester.view.physicalSize = const Size(390, 1000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      MaterialApp(
        locale: const Locale('en'),
        supportedLocales: supportedLocales,
        localizationsDelegates: localizationsDelegates,
        debugShowCheckedModeBanner: false,
        theme: AppTheme.light,
        home: Scaffold(
          body: SafeArea(
            child: Padding(
              padding: const EdgeInsets.all(GaarsiSpacing.lg),
              child: child,
            ),
          ),
          bottomNavigationBar: bottom,
        ),
      ),
    );
    await tester.pump(const Duration(milliseconds: 300));
  }

  testWidgets('component sheet', (tester) async {
    await pumpPhone(
      tester,
      const ComponentSheet(),
      bottom: GaarsiBottomNav(
        selectedIndex: 1,
        onSelected: (_) {},
        items: const [
          GaarsiNavItem(icon: LucideIcons.house, label: 'Home'),
          GaarsiNavItem(icon: LucideIcons.package, label: 'Deliveries'),
          GaarsiNavItem(icon: LucideIcons.user, label: 'Profile'),
        ],
      ),
    );
    await expectLater(
      find.byType(MaterialApp),
      matchesGoldenFile('goldens/component_sheet.png'),
    );
  });

  testWidgets('text field: focused and with an error', (tester) async {
    final form = GlobalKey<FormState>();
    await pumpPhone(
      tester,
      Form(
        key: form,
        child: Column(
          children: [
            const GaarsiTextField(key: Key('focused'), label: 'Recipient name'),
            const SizedBox(height: GaarsiSpacing.lg),
            GaarsiTextField(
              label: 'Phone number',
              prefixIcon: LucideIcons.phone,
              validator: (_) => 'Enter a Somaliland phone number',
            ),
            const SizedBox(height: GaarsiSpacing.lg),
            const GaarsiTextField(label: 'Notes', enabled: false),
          ],
        ),
      ),
    );
    form.currentState!.validate();
    await tester.tap(find.byKey(const Key('focused')));
    // One frame starts the focus and error animations, the next one finishes them.
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    await expectLater(
      find.byType(MaterialApp),
      matchesGoldenFile('goldens/text_field_states.png'),
    );
  });
}

/// Accepts up to 0.5% differing pixels on Linux (CI) and 3% elsewhere.
class _TolerantComparator extends LocalFileComparator {
  _TolerantComparator(super.testFile);

  static final _maxDiff = Platform.isLinux ? 0.005 : 0.03;

  @override
  Future<bool> compare(Uint8List imageBytes, Uri golden) async {
    final result = await GoldenFileComparator.compareLists(
      imageBytes,
      await getGoldenBytes(golden),
    );
    if (result.passed || result.diffPercent <= _maxDiff) {
      result.dispose();
      return true;
    }
    final error = await generateFailureOutput(result, golden, basedir);
    result.dispose();
    throw FlutterError(error);
  }
}
