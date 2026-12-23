import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gudbi/app.dart';
import 'package:gudbi/features/auth/domain/auth_models.dart';
import 'package:gudbi/features/deliveries/domain/delivery.dart';
import 'package:gudbi/l10n/app_localizations_en.dart';
import 'package:gudbi/l10n/app_localizations_so.dart';

import '../../support/fakes.dart';

final en = AppLocalizationsEn();
final so = AppLocalizationsSo();

final loading = find.byKey(const Key('deliveries-loading'));
final empty = find.byKey(const Key('deliveries-empty'));
final failed = find.byKey(const Key('deliveries-error'));

/// Opens the app with a saved customer session, so it goes straight to the customer shell.
/// Pumps frames instead of settling, because a loading spinner never settles.
Future<void> launch(
  WidgetTester tester,
  FakeDeliveriesRepository deliveries, {
  String? language,
}) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.5;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    ProviderScope(
      overrides: appOverrides(
        FakeAuthRepository({'+252634000001': ('passphrase 1', customer())}),
        MemoryTokenStore('refresh:u-customer'),
        language: MemoryLocaleStore(language),
        deliveries: deliveries,
      ),
      child: const GudbiApp(),
    ),
  );
  for (var i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 50));
  }
}

void main() {
  group('home screen', () {
    testWidgets('greets the customer; New delivery opens the form', (
      tester,
    ) async {
      await launch(tester, FakeDeliveriesRepository());
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('customer-home')), findsOneWidget);
      expect(find.text(en.greeting('Amina')), findsOneWidget);
      expect(find.text(en.activeDeliveries), findsOneWidget);

      await tester.tap(find.byKey(const Key('new-delivery')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('new-delivery-screen')), findsOneWidget);
    });

    testWidgets('loading state while the deliveries are on their way', (
      tester,
    ) async {
      final pending = Completer<List<Delivery>>();
      final repo = FakeDeliveriesRepository(pending);
      await launch(tester, repo);

      expect(loading, findsOneWidget);
      expect(find.text(en.deliveriesLoading), findsOneWidget);
      expect(repo.tokens, ['access:u-customer']);

      pending.complete([delivery('d1', 'PENDING')]);
      await tester.pumpAndSettle();
      expect(loading, findsNothing);
      expect(find.byKey(const Key('delivery-d1')), findsOneWidget);
    });

    testWidgets('empty state when nothing is in progress', (tester) async {
      await launch(
        tester,
        FakeDeliveriesRepository([
          delivery('old', 'DELIVERED'),
          delivery('gone', 'CANCELLED'),
        ]),
      );
      await tester.pumpAndSettle();

      expect(empty, findsOneWidget);
      expect(find.text(en.noActiveDeliveries), findsOneWidget);
      expect(find.text(en.noActiveDeliveriesBody), findsOneWidget);
      expect(find.byKey(const Key('delivery-old')), findsNothing);
    });

    testWidgets('lists only active deliveries, with status and route', (
      tester,
    ) async {
      await launch(
        tester,
        FakeDeliveriesRepository([
          delivery(
            'moving',
            'IN_TRANSIT',
            code: 'GA-7Q2K',
            from: 'Jigjiga Yar',
            to: 'Masalaha',
          ),
          delivery('done', 'DELIVERED', code: 'GA-DONE'),
          delivery('waiting', 'PENDING', code: 'GA-WAIT'),
        ]),
      );
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('delivery-moving')), findsOneWidget);
      expect(find.byKey(const Key('delivery-waiting')), findsOneWidget);
      expect(find.byKey(const Key('delivery-done')), findsNothing);
      expect(find.text('GA-7Q2K'), findsOneWidget);
      expect(find.text(en.statusInTransit), findsOneWidget);
      expect(find.text(en.statusPending), findsOneWidget);
      expect(find.textContaining('Jigjiga Yar', findRichText: true), findsOne);
      expect(find.textContaining('Masalaha', findRichText: true), findsOne);
      // The card reads as one button: code, status, route, then what happens next.
      expect(
        find.bySemanticsLabel(
          RegExp(
            '^${RegExp.escape(en.deliveryCardLabel('GA-7Q2K', en.statusInTransit, 'Jigjiga Yar', 'Masalaha'))}'
            ', ${RegExp.escape(en.nextInTransit)}.*${RegExp.escape(en.trackParcel)}\$',
          ),
        ),
        findsOneWidget,
      );
      expect(find.text(en.nextInTransit), findsOneWidget);
      expect(find.text(en.trackParcel), findsOneWidget);
    });

    testWidgets('cards swipe horizontally and open the delivery', (
      tester,
    ) async {
      await launch(
        tester,
        FakeDeliveriesRepository([
          delivery('first', 'ACCEPTED', code: 'GA-ONE'),
          delivery('second', 'PENDING', code: 'GA-TWO'),
        ]),
      );
      await tester.pumpAndSettle();
      expect(find.bySemanticsLabel(en.pageOf(1, 2)), findsOneWidget);
      await tester.drag(
        find.byKey(const Key('active-cards')),
        const Offset(-300, 0),
      );
      await tester.pumpAndSettle();
      expect(find.bySemanticsLabel(en.pageOf(2, 2)), findsOneWidget);
      expect(find.text(en.noDriverYet), findsOneWidget);
      await tester.tap(find.text('GA-TWO'));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('delivery-detail')), findsOneWidget);
    });

    testWidgets(
      'Home has the scene header with one language control; View all opens Deliveries',
      (tester) async {
        await launch(tester, FakeDeliveriesRepository());
        await tester.pumpAndSettle();
        expect(find.byKey(const Key('language-menu')), findsOneWidget);
        expect(find.byKey(const Key('scene-still-home')), findsOneWidget);
        await tester.tap(find.byKey(const Key('all-deliveries')));
        await tester.pumpAndSettle();
        expect(find.byKey(const Key('customer-home')), findsNothing);
        expect(find.byKey(const Key('language-menu')), findsOneWidget);
        // Profile has its own language switch, so no menu there.
        await tester.tap(find.byKey(const Key('nav-profile')));
        await tester.pumpAndSettle();
        expect(find.byKey(const Key('language-switch')), findsOneWidget);
        expect(find.byKey(const Key('language-menu')), findsNothing);
      },
    );

    testWidgets('error state with Try again that recovers', (tester) async {
      final repo = FakeDeliveriesRepository(const ApiException.network());
      await launch(tester, repo);
      await tester.pumpAndSettle();

      expect(failed, findsOneWidget);
      expect(find.text(en.deliveriesLoadFailed), findsOneWidget);
      expect(find.text(en.errorNetwork), findsOneWidget);

      // No hidden retries: the backend is asked again only when the customer chooses to.
      await tester.pump(const Duration(seconds: 30));
      expect(repo.tokens, hasLength(1));
      expect(failed, findsOneWidget);

      final pending = Completer<List<Delivery>>();
      repo.next = pending;
      await tester.tap(find.byKey(const Key('deliveries-retry')));
      await tester.pump();
      expect(loading, findsOneWidget, reason: 'retry shows the spinner');
      expect(failed, findsNothing);

      pending.complete([delivery('d1', 'ASSIGNED')]);
      await tester.pumpAndSettle();
      expect(failed, findsNothing);
      expect(find.byKey(const Key('delivery-d1')), findsOneWidget);
      expect(repo.tokens, hasLength(2));
    });

    testWidgets('an expired session shows its own message', (tester) async {
      await launch(
        tester,
        FakeDeliveriesRepository(
          const ApiException(
            statusCode: 401,
            code: 'UNAUTHENTICATED',
            message: 'expired',
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text(en.errorSessionEnded), findsOneWidget);
    });

    testWidgets('pull down to refresh asks the backend again', (tester) async {
      final repo = FakeDeliveriesRepository([delivery('d1', 'PENDING')]);
      await launch(tester, repo);
      await tester.pumpAndSettle();
      expect(repo.tokens, hasLength(1));

      repo.next = [delivery('d1', 'PENDING'), delivery('d2', 'ACCEPTED')];
      await tester.fling(
        find.byKey(const Key('customer-home')),
        const Offset(0, 400),
        1000,
      );
      await tester.pumpAndSettle();
      expect(repo.tokens, hasLength(2));
      expect(find.byKey(const Key('delivery-d2')), findsOneWidget);
    });

    testWidgets('speaks Somali when Somali is chosen', (tester) async {
      await launch(tester, FakeDeliveriesRepository(), language: 'so');
      await tester.pumpAndSettle();
      expect(find.text(so.greeting('Amina')), findsOneWidget);
      expect(find.text(so.activeDeliveries), findsOneWidget);
      expect(find.text(so.noActiveDeliveries), findsOneWidget);
    });

    testWidgets('meets tap target and text contrast guidelines', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await launch(
        tester,
        FakeDeliveriesRepository([
          delivery('a', 'IN_TRANSIT'),
          delivery('b', 'PENDING'),
        ]),
      );
      await tester.pumpAndSettle();
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(textContrastGuideline));
      handle.dispose();
    });
  });

  group('bottom navigation', () {
    testWidgets('switching tabs keeps the list instead of reloading it', (
      tester,
    ) async {
      final repo = FakeDeliveriesRepository([delivery('d1', 'PENDING')]);
      await launch(tester, repo);
      await tester.pumpAndSettle();
      for (final tab in ['nav-deliveries', 'nav-profile', 'nav-home']) {
        await tester.tap(find.byKey(Key(tab)));
        await tester.pumpAndSettle();
      }
      expect(find.byKey(const Key('delivery-d1')), findsOneWidget);
      expect(repo.tokens, hasLength(1));
    });
  });
}
