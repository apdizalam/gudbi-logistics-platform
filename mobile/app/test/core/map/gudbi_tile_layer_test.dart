import 'package:flutter/widgets.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gudbi/core/l10n/l10n.dart';
import 'package:gudbi/core/map/gudbi_map.dart';
import 'package:material_ui/material_ui.dart' show MaterialApp, Scaffold;

Widget _maps(int count) => MaterialApp(
  supportedLocales: supportedLocales,
  localizationsDelegates: localizationsDelegates,
  home: Scaffold(
    body: Column(
      children: [
        for (var i = 0; i < count; i++)
          SizedBox(
            key: ValueKey(i),
            height: 200,
            child: FlutterMap(
              options: gudbiMapOptions(),
              children: const [GudbiTileLayer()],
            ),
          ),
      ],
    ),
  ),
);

List<TileProvider> _providers(WidgetTester tester) => tester
    .widgetList<TileLayer>(find.byType(TileLayer))
    .map((l) => l.tileProvider)
    .toList();

void main() {
  // flutter_map closes a provider's HTTP client when its tile layer is disposed. A provider
  // shared between maps then made every other map draw blank tiles, silently.
  testWidgets('every map has its own tile provider, so closing one leaves the '
      'others loading', (tester) async {
    await tester.pumpWidget(_maps(2));
    final both = _providers(tester);
    expect(both, hasLength(2));
    expect(identical(both[0], both[1]), isFalse);

    await tester.pumpWidget(_maps(1));
    expect(identical(_providers(tester).single, both[0]), isTrue);

    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 30));
  });
}
