import 'package:flutter_test/flutter_test.dart';
import 'package:gaarsi/core/design/design_system.dart';
import 'package:gaarsi/core/l10n/l10n.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'component_sheet.dart';

Widget host(Widget child, {Widget? bottom}) => MaterialApp(
  locale: const Locale('en'),
  supportedLocales: supportedLocales,
  localizationsDelegates: localizationsDelegates,
  theme: AppTheme.light,
  home: Scaffold(
    body: Center(
      child: Padding(
        padding: const EdgeInsets.all(GaarsiSpacing.lg),
        child: child,
      ),
    ),
    bottomNavigationBar: bottom,
  ),
);

void main() {
  group('GaarsiButton', () {
    testWidgets('each variant is at least 48 dp tall and calls onPressed', (
      tester,
    ) async {
      for (final variant in GaarsiButtonVariant.values) {
        var taps = 0;
        await tester.pumpWidget(
          host(
            GaarsiButton(
              key: const Key('b'),
              label: 'Go',
              variant: variant,
              onPressed: () => taps++,
            ),
          ),
        );
        expect(
          tester.getSize(find.byKey(const Key('b'))).height,
          greaterThanOrEqualTo(GaarsiSizes.minTouchTarget),
          reason: variant.name,
        );
        await tester.tap(find.text('Go'));
        expect(taps, 1, reason: variant.name);
      }
    });

    testWidgets('primary is orange with navy text', (tester) async {
      await tester.pumpWidget(
        host(GaarsiButton(label: 'Go', onPressed: () {})),
      );
      final material = tester.widget<Material>(
        find.descendant(
          of: find.byType(FilledButton),
          matching: find.byType(Material),
        ),
      );
      expect(material.color, GaarsiColors.orange);
      expect(material.textStyle?.color, GaarsiColors.navy);
    });

    testWidgets('loading shows a spinner and ignores taps', (tester) async {
      var taps = 0;
      await tester.pumpWidget(
        host(
          GaarsiButton(label: 'Save', loading: true, onPressed: () => taps++),
        ),
      );
      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      await tester.tap(find.text('Save'));
      expect(taps, 0);
      expect(
        tester.getSemantics(find.byType(GaarsiButton)),
        matchesSemantics(
          label: 'Save, in progress',
          isButton: true,
          hasEnabledState: true,
        ),
      );
    });

    testWidgets('a null onPressed disables the button', (tester) async {
      await tester.pumpWidget(
        host(const GaarsiButton(label: 'Go', onPressed: null)),
      );
      expect(
        tester.widget<FilledButton>(find.byType(FilledButton)).enabled,
        isFalse,
      );
    });

    testWidgets('icon is shown next to the label', (tester) async {
      await tester.pumpWidget(
        host(
          GaarsiButton(
            label: 'Out',
            icon: LucideIcons.logOut,
            onPressed: () {},
          ),
        ),
      );
      expect(find.byIcon(LucideIcons.logOut), findsOneWidget);
    });
  });

  group('GaarsiTextField', () {
    testWidgets('shows label, helper and validation error', (tester) async {
      final form = GlobalKey<FormState>();
      await tester.pumpWidget(
        host(
          Form(
            key: form,
            child: GaarsiTextField(
              label: 'Phone number',
              helperText: 'Start with +252',
              validator: (v) =>
                  (v ?? '').isEmpty ? 'Enter your phone number' : null,
            ),
          ),
        ),
      );
      expect(find.text('Phone number'), findsOneWidget);
      expect(find.text('Start with +252'), findsOneWidget);
      form.currentState!.validate();
      await tester.pump();
      expect(find.text('Enter your phone number'), findsOneWidget);
    });

    testWidgets('password field hides text and can be revealed', (
      tester,
    ) async {
      await tester.pumpWidget(
        host(const GaarsiTextField(label: 'Password', password: true)),
      );
      EditableText editable() => tester.widget(find.byType(EditableText));
      expect(editable().obscureText, isTrue);
      await tester.tap(find.byTooltip('Show password'));
      await tester.pump();
      expect(editable().obscureText, isFalse);
      expect(find.byTooltip('Hide password'), findsOneWidget);
    });
  });

  group('GaarsiCard', () {
    testWidgets('tappable card is one button at least 48 dp tall', (
      tester,
    ) async {
      var taps = 0;
      await tester.pumpWidget(
        host(GaarsiCard(onTap: () => taps++, child: const Text('Parcel'))),
      );
      await tester.tap(find.text('Parcel'));
      expect(taps, 1);
      expect(
        tester.getSize(find.byType(InkWell)).height,
        greaterThanOrEqualTo(GaarsiSizes.minTouchTarget),
      );
    });
  });

  group('StatusPill', () {
    testWidgets('shows the word and icon for every status', (tester) async {
      final en = lookupAppLocalizations(const Locale('en'));
      for (final status in DeliveryStatus.values) {
        await tester.pumpWidget(host(StatusPill(status)));
        expect(find.text(status.label(en)), findsOneWidget);
        expect(find.byIcon(StatusPillStyle.of(status).icon), findsOneWidget);
        expect(
          tester.getSemantics(find.byType(StatusPill)),
          matchesSemantics(label: 'Status: ${status.label(en)}'),
        );
      }
    });

    test('maps every API value and nothing else', () {
      const api = [
        'PENDING',
        'ASSIGNED',
        'ACCEPTED',
        'PICKED_UP',
        'IN_TRANSIT',
        'DELIVERED',
        'FAILED',
        'CANCELLED',
      ];
      expect(DeliveryStatus.values.map((s) => s.apiValue), api);
      for (final v in api) {
        expect(DeliveryStatus.fromApi(v).apiValue, v);
      }
      expect(() => DeliveryStatus.fromApi('LOST'), throwsStateError);
    });
  });

  group('GaarsiBottomNav', () {
    testWidgets('selects tabs and marks the selected one navy', (tester) async {
      var selected = 0;
      await tester.pumpWidget(
        StatefulBuilder(
          builder: (context, setState) => host(
            const SizedBox(),
            bottom: GaarsiBottomNav(
              selectedIndex: selected,
              onSelected: (i) => setState(() => selected = i),
              items: const [
                GaarsiNavItem(icon: LucideIcons.house, label: 'Home'),
                GaarsiNavItem(icon: LucideIcons.package, label: 'Deliveries'),
                GaarsiNavItem(icon: LucideIcons.user, label: 'Profile'),
              ],
            ),
          ),
        ),
      );
      await tester.tap(find.text('Deliveries'));
      await tester.pumpAndSettle();
      expect(selected, 1);
      Color? iconColor(IconData icon) =>
          IconTheme.of(tester.element(find.byIcon(icon))).color;
      expect(iconColor(LucideIcons.package), GaarsiColors.navy);
      expect(iconColor(LucideIcons.house), GaarsiColors.slate500);
    });
  });

  testWidgets('the wordmark is text, navy on light and white on dark', (
    tester,
  ) async {
    await tester.pumpWidget(host(const GaarsiWordmark()));
    expect(
      tester.widget<Text>(find.text('GAARSI')).style?.color,
      GaarsiColors.navy,
    );
    await tester.pumpWidget(host(const GaarsiWordmark(onDark: true)));
    expect(
      tester.widget<Text>(find.text('GAARSI')).style?.color,
      GaarsiColors.white,
    );
  });

  testWidgets(
    'a full component sheet meets tap-target and contrast guidelines',
    (tester) async {
      final handle = tester.ensureSemantics();
      await tester.pumpWidget(
        host(
          const ComponentSheet(),
          bottom: GaarsiBottomNav(
            selectedIndex: 0,
            onSelected: (_) {},
            items: const [
              GaarsiNavItem(icon: LucideIcons.house, label: 'Home'),
              GaarsiNavItem(icon: LucideIcons.user, label: 'Profile'),
            ],
          ),
        ),
      );
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      await expectLater(tester, meetsGuideline(textContrastGuideline));
      handle.dispose();
    },
  );
}
