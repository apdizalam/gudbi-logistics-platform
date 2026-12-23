import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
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

List<TileLayer> _layers(WidgetTester tester) =>
    tester.widgetList<TileLayer>(find.byType(TileLayer)).toList();

/// The tile image the provider builds (flutter_map keeps its type internal, so its
/// `httpClient` and `abortTrigger` are read dynamically).
dynamic _image(TileLayer layer) =>
    layer.tileProvider.getImageWithCancelLoadingSupport(
      const TileCoordinates(0, 0, 0),
      layer,
      Completer<void>().future,
    );

void main() {
  // Maps share each tile's download (images are cached by URL), so a download belongs to
  // whichever map asked first. Closing that map's client, or aborting the download when
  // the tile left its view, used to leave the other maps with blank tiles and no error.
  testWidgets('maps share one client that outlives any map, and never abort a '
      'download', (tester) async {
    await tester.pumpWidget(_maps(2));
    final layers = _layers(tester);
    expect(layers, hasLength(2));
    final first = _image(layers[0]);
    final second = _image(layers[1]);
    expect(identical(first.httpClient, second.httpClient), isTrue);
    expect(first.abortTrigger, isNull);
    expect(second.abortTrigger, isNull);

    // One map goes away: the client the other one uses still works.
    await tester.pumpWidget(_maps(1));
    final client = _image(_layers(tester).single).httpClient as http.Client;
    expect(identical(client, first.httpClient), isTrue);
    final failure = await tester.runAsync<Object?>(() async {
      try {
        await client.get(Uri.parse('http://localhost:9/tile.png'));
        return null;
      } catch (e) {
        return e;
      }
    });
    expect('$failure', isNot(contains('closed')));

    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 30));
  });
}
