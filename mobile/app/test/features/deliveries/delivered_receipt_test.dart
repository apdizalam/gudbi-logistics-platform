import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gudbi/core/l10n/l10n.dart';
import 'package:gudbi/features/deliveries/presentation/delivered_receipt.dart';
import 'package:gudbi/l10n/app_localizations_so.dart';
import 'package:material_ui/material_ui.dart' show MaterialApp, Scaffold;

Widget _host(Widget child, {String locale = 'en', bool reduceMotion = false}) =>
    MaterialApp(
      locale: Locale(locale),
      supportedLocales: supportedLocales,
      localizationsDelegates: localizationsDelegates,
      home: Builder(
        builder: (context) => MediaQuery(
          data: MediaQuery.of(context)
              .copyWith(disableAnimations: reduceMotion),
          child: Scaffold(body: child),
        ),
      ),
    );

void main() {
  group(
    'the delivered celebration plays once, only after a confirmed change',
    () {
      test(
        'a delivery seen active celebrates the first time it is seen delivered',
        () {
          final c = DeliveryCelebrations()..sawActive('d-1');
          expect(c.shouldCelebrate('d-1'), isTrue);
          expect(c.shouldCelebrate('d-1'), isFalse);
        },
      );

      test(
        'a delivery first seen already delivered (reopened) never celebrates',
        () {
          final c = DeliveryCelebrations();
          expect(c.shouldCelebrate('d-2'), isFalse);
          c.sawActive('d-3');
          expect(c.shouldCelebrate('d-2'), isFalse);
        },
      );
    },
  );

  testWidgets('the still receipt has the check mark and no confetti', (
    tester,
  ) async {
    await tester.pumpWidget(
      _host(
        const DeliveredReceipt(destination: 'Amoud gate', celebrate: false),
      ),
    );
    expect(find.byKey(const Key('receipt-still')), findsOneWidget);
    expect(find.text('Parcel delivered'), findsOneWidget);
    expect(find.text('Delivered to Amoud gate'), findsOneWidget);
  });

  testWidgets('the celebration runs once and ends on the finished picture', (
    tester,
  ) async {
    await tester.pumpWidget(
      _host(const DeliveredReceipt(destination: 'Amoud gate', celebrate: true)),
    );
    expect(find.byKey(const Key('receipt-animated')), findsOneWidget);
    await tester.pump(const Duration(milliseconds: 400));
    expect(tester.hasRunningAnimations, isTrue);
    await tester.pumpAndSettle();
    expect(tester.hasRunningAnimations, isFalse);
  });

  testWidgets('with reduced motion there is no animation', (tester) async {
    await tester.pumpWidget(
      _host(
        const DeliveredReceipt(destination: 'Amoud gate', celebrate: true),
        reduceMotion: true,
      ),
    );
    expect(find.byKey(const Key('receipt-still')), findsOneWidget);
    expect(tester.hasRunningAnimations, isFalse);
  });

  testWidgets('the receipt is in Somali', (tester) async {
    final so = AppLocalizationsSo();
    await tester.pumpWidget(
      _host(
        const DeliveredReceipt(destination: 'Amoud gate', celebrate: false),
        locale: 'so',
      ),
    );
    expect(find.text(so.parcelDelivered), findsOneWidget);
    expect(find.text(so.deliveredTo('Amoud gate')), findsOneWidget);
  });
}
