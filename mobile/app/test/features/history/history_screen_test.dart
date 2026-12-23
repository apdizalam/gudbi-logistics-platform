import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gaarsi/app.dart';
import 'package:gaarsi/core/design/widgets/status_pill.dart';
import 'package:gaarsi/features/auth/domain/auth_models.dart';
import 'package:gaarsi/features/deliveries/domain/delivery.dart';
import 'package:gaarsi/features/history/data/history_repository.dart';
import 'package:gaarsi/l10n/app_localizations_en.dart';
import 'package:gaarsi/l10n/app_localizations_so.dart';

import '../../support/fakes.dart';

final en = AppLocalizationsEn();
final so = AppLocalizationsSo();

Finder byKey(String key) => find.byKey(Key(key));

/// [n] deliveries d0 (newest) … d(n-1), cycling through statuses.
List<Delivery> many(int n) => [
  for (var i = 0; i < n; i++)
    delivery(
      'd$i',
      const ['PENDING', 'DELIVERED', 'CANCELLED'][i % 3],
      code: 'GA-${1000 + i}',
      at: DateTime.utc(2026, 12, 17).subtract(Duration(hours: i)),
    ),
];

/// Opens the app signed in as [user] and goes to the history tab.
Future<void> openHistory(
  WidgetTester tester,
  AppUser user,
  FakeHistoryRepository history, {
  String? language,
}) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.5;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    ProviderScope(
      overrides: appOverrides(
        FakeAuthRepository({user.phone: ('passphrase 1', user)}),
        MemoryTokenStore('refresh:${user.id}'),
        language: MemoryLocaleStore(language),
        history: history,
      ),
      child: const GaarsiApp(),
    ),
  );
  await tester.pumpAndSettle();
  await tester.tap(
    byKey(user.role == AppRole.driver ? 'nav-history' : 'nav-deliveries'),
  );
  await tester.pump();
  await tester.pump();
}

/// Scrolls the history list until [finder] is built.
Future<void> scrollTo(WidgetTester tester, Finder finder) async {
  await tester.scrollUntilVisible(
    finder,
    300,
    scrollable: find
        .descendant(
          of: byKey('history-screen'),
          matching: find.byType(Scrollable),
        )
        .first,
  );
  await tester.pumpAndSettle();
}

/// Taps a status chip, scrolling the chip row sideways first if needed.
Future<void> tapChip(WidgetTester tester, String status) async {
  final chip = byKey('history-filter-$status');
  await tester.ensureVisible(chip);
  await tester.pump();
  await tester.tap(chip);
}

void main() {
  group('customer history (FR-CUS-05)', () {
    testWidgets('shows the first page newest first, then loads the next', (
      tester,
    ) async {
      final repo = FakeHistoryRepository(many(25));
      await openHistory(tester, customer(), repo);
      await tester.pumpAndSettle();

      expect(find.text(en.allDeliveries), findsOneWidget);
      expect(repo.calls.first.role, HistoryRole.customer);
      expect(repo.calls.first.cursor, isNull);
      expect(byKey('delivery-d0'), findsOneWidget);
      final y0 = tester.getTopLeft(byKey('delivery-d0')).dy;
      final y1 = tester.getTopLeft(byKey('delivery-d1')).dy;
      expect(y0, lessThan(y1));

      await scrollTo(tester, byKey('history-end'));
      expect(byKey('delivery-d24'), findsOneWidget);
      expect(find.text(en.historyEnd), findsOneWidget);
      expect(repo.calls.map((c) => c.cursor), [null, '20']);
    });

    testWidgets('one page only: no second request, the end is shown', (
      tester,
    ) async {
      final repo = FakeHistoryRepository(many(3));
      await openHistory(tester, customer(), repo);
      await tester.pumpAndSettle();
      expect(byKey('history-end'), findsOneWidget);
      expect(repo.calls, hasLength(1));
    });

    testWidgets('a status chip filters; All removes the filter', (
      tester,
    ) async {
      final repo = FakeHistoryRepository(many(6));
      await openHistory(tester, customer(), repo);
      await tester.pumpAndSettle();

      await tapChip(tester, 'DELIVERED');
      await tester.pumpAndSettle();
      expect(repo.calls.last.status, DeliveryStatus.delivered);
      expect(repo.calls.last.cursor, isNull);
      expect(byKey('delivery-d1'), findsOneWidget);
      expect(byKey('delivery-d4'), findsOneWidget);
      expect(byKey('delivery-d0'), findsNothing);

      await tapChip(tester, 'all');
      await tester.pumpAndSettle();
      expect(repo.calls.last.status, isNull);
      expect(byKey('delivery-d0'), findsOneWidget);
    });

    testWidgets('search waits for typing to pause, then asks the server', (
      tester,
    ) async {
      final repo = FakeHistoryRepository([
        ...many(4),
        delivery('x', 'IN_TRANSIT', code: 'GA-7777', recipient: 'Hodan'),
      ]);
      await openHistory(tester, customer(), repo);
      await tester.pumpAndSettle();
      final before = repo.calls.length;

      await tester.enterText(byKey('history-search'), 'hod');
      await tester.pump(const Duration(milliseconds: 100));
      await tester.enterText(byKey('history-search'), 'hodan');
      await tester.pump(const Duration(milliseconds: 200));
      expect(repo.calls.length, before, reason: 'still typing');

      await tester.pump(const Duration(milliseconds: 500));
      await tester.pumpAndSettle();
      expect(repo.calls.length, before + 1, reason: 'one request');
      expect(repo.calls.last.search, 'hodan');
      expect(byKey('delivery-x'), findsOneWidget);
      expect(byKey('delivery-d0'), findsNothing);
    });

    testWidgets('no match: explains it, and Clear filters resets both', (
      tester,
    ) async {
      final repo = FakeHistoryRepository(many(4));
      await openHistory(tester, customer(), repo);
      await tester.pumpAndSettle();
      await tapChip(tester, 'FAILED');
      await tester.pumpAndSettle();
      await tester.enterText(byKey('history-search'), 'zzz');
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await tester.pumpAndSettle();

      expect(byKey('history-no-match'), findsOneWidget);
      expect(find.text(en.noMatches), findsOneWidget);
      expect(find.text(en.noMatchesBody), findsOneWidget);

      await tester.tap(byKey('history-clear'));
      await tester.pumpAndSettle();
      expect(repo.calls.last.status, isNull);
      expect(repo.calls.last.search, '');
      expect(find.text('zzz'), findsNothing);
      expect(byKey('delivery-d0'), findsOneWidget);
    });

    testWidgets('no deliveries at all: the customer empty state', (
      tester,
    ) async {
      await openHistory(tester, customer(), FakeHistoryRepository());
      await tester.pumpAndSettle();
      expect(byKey('history-empty'), findsOneWidget);
      expect(find.text(en.noDeliveries), findsOneWidget);
      expect(byKey('history-clear'), findsNothing);
    });

    testWidgets('loading, then an error with Try again', (tester) async {
      final pending = Completer<DeliveryPage>();
      final repo = FakeHistoryRepository(many(2))..next = pending;
      await openHistory(tester, customer(), repo);
      expect(byKey('history-loading'), findsOneWidget);

      pending.completeError(const ApiException.network());
      await tester.pumpAndSettle();
      expect(byKey('history-error'), findsOneWidget);
      expect(find.text(en.deliveriesLoadFailed), findsOneWidget);
      expect(find.text(en.errorNetwork), findsOneWidget);
      expect(repo.calls, hasLength(1), reason: 'no automatic retries');

      await tester.tap(byKey('history-retry'));
      await tester.pumpAndSettle();
      expect(byKey('delivery-d0'), findsOneWidget);
      expect(repo.calls, hasLength(2));
    });

    testWidgets('a failed next page keeps the list and can be retried', (
      tester,
    ) async {
      final repo = FakeHistoryRepository(many(25));
      await openHistory(tester, customer(), repo);
      await tester.pumpAndSettle();
      repo.next = const ApiException(
        statusCode: 500,
        code: 'INTERNAL',
        message: 'boom',
      );
      await scrollTo(tester, byKey('history-more-error'));
      expect(find.text(en.historyMoreFailed), findsOneWidget);
      expect(byKey('delivery-d19'), findsOneWidget);

      await tester.tap(byKey('history-more-retry'));
      await tester.pumpAndSettle();
      await scrollTo(tester, byKey('history-end'));
      expect(byKey('delivery-d24'), findsOneWidget);
      expect(repo.calls.map((c) => c.cursor), [null, '20', '20']);
    });

    testWidgets('an answer for an old filter is ignored', (tester) async {
      final slow = Completer<DeliveryPage>();
      final repo = FakeHistoryRepository(many(6))..next = slow;
      await openHistory(tester, customer(), repo);
      await tapChip(tester, 'CANCELLED');
      await tester.pumpAndSettle();
      expect(byKey('delivery-d2'), findsOneWidget);

      slow.complete(DeliveryPage([delivery('stale', 'PENDING')], null));
      await tester.pumpAndSettle();
      expect(byKey('delivery-stale'), findsNothing);
      expect(byKey('delivery-d2'), findsOneWidget);
    });

    testWidgets('switching tabs keeps the filter and the list', (tester) async {
      final repo = FakeHistoryRepository(many(6));
      await openHistory(tester, customer(), repo);
      await tester.pumpAndSettle();
      await tapChip(tester, 'DELIVERED');
      await tester.pumpAndSettle();
      final calls = repo.calls.length;

      await tester.tap(byKey('nav-home'));
      await tester.pumpAndSettle();
      await tester.tap(byKey('nav-deliveries'));
      await tester.pumpAndSettle();
      expect(repo.calls.length, calls);
      expect(byKey('delivery-d1'), findsOneWidget);
      expect(byKey('delivery-d0'), findsNothing);
    });

    testWidgets('pull to refresh reloads the first page', (tester) async {
      final repo = FakeHistoryRepository(many(3));
      await openHistory(tester, customer(), repo);
      await tester.pumpAndSettle();
      repo.all = [delivery('fresh', 'PENDING'), ...many(3)];
      await tester.fling(byKey('delivery-d0'), const Offset(0, 600), 1000);
      await tester.pumpAndSettle();
      expect(byKey('delivery-fresh'), findsOneWidget);
      expect(repo.calls.last.cursor, isNull);
    });

    testWidgets('Somali', (tester) async {
      await openHistory(
        tester,
        customer(),
        FakeHistoryRepository(many(2)),
        language: 'so',
      );
      await tester.pumpAndSettle();
      expect(find.text(so.filterAll), findsOneWidget);
      expect(find.text(so.searchLabel), findsOneWidget);
      expect(find.text(so.historyEnd), findsOneWidget);
    });

    testWidgets('meets tap target and contrast guidelines', (tester) async {
      final handle = tester.ensureSemantics();
      await openHistory(tester, customer(), FakeHistoryRepository(many(3)));
      await tester.pumpAndSettle();
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(textContrastGuideline));
      handle.dispose();
    });
  });

  group('driver history (FR-DRV-09)', () {
    testWidgets('a History tab with the status filter and no search', (
      tester,
    ) async {
      final repo = FakeHistoryRepository(many(6));
      await openHistory(tester, driver(), repo);
      await tester.pumpAndSettle();
      expect(find.text(en.historyTitle), findsOneWidget);
      expect(find.text(en.navHistory), findsOneWidget);
      expect(byKey('history-search'), findsNothing);
      expect(repo.calls.single.role, HistoryRole.driver);

      await tapChip(tester, 'CANCELLED');
      await tester.pumpAndSettle();
      expect(repo.calls.last.status, DeliveryStatus.cancelled);
      expect(byKey('delivery-d2'), findsOneWidget);
      expect(byKey('delivery-d1'), findsNothing);
    });

    testWidgets('the driver empty state', (tester) async {
      await openHistory(tester, driver(), FakeHistoryRepository());
      await tester.pumpAndSettle();
      expect(find.text(en.noDriverHistory), findsOneWidget);
      expect(find.text(en.noDriverHistoryBody), findsOneWidget);
    });

    testWidgets('meets tap target and contrast guidelines', (tester) async {
      final handle = tester.ensureSemantics();
      await openHistory(tester, driver(), FakeHistoryRepository(many(3)));
      await tester.pumpAndSettle();
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(textContrastGuideline));
      handle.dispose();
    });
  });

  group('repository', () {
    Dio fakeDio(Object? body, List<RequestOptions> seen) {
      final dio = Dio(BaseOptions(baseUrl: 'http://test'));
      dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (o, h) {
            seen.add(o);
            h.resolve(Response(requestOptions: o, statusCode: 200, data: body));
          },
        ),
      );
      return dio;
    }

    final one = {
      'data': [
        {
          'id': 'a',
          'trackingCode': 'GA-1',
          'status': 'DELIVERED',
          'createdAt': '2026-12-01T00:00:00Z',
        },
      ],
      'nextCursor': 'abc',
    };

    test(
      'customer: GET /deliveries/mine with limit, cursor, status, q',
      () async {
        final seen = <RequestOptions>[];
        final page = await HistoryRepository(fakeDio(one, seen)).page(
          'tok',
          HistoryRole.customer,
          status: DeliveryStatus.delivered,
          search: ' GA-1 ',
          cursor: 'c1',
        );
        expect(seen.single.path, '/api/v1/deliveries/mine');
        expect(seen.single.queryParameters, {
          'limit': 20,
          'cursor': 'c1',
          'status': 'DELIVERED',
          'q': 'GA-1',
        });
        expect(seen.single.headers['Authorization'], 'Bearer tok');
        expect(page.items.single.id, 'a');
        expect(page.nextCursor, 'abc');
      },
    );

    test('driver: GET /driver/deliveries?scope=history, never q', () async {
      final seen = <RequestOptions>[];
      final page = await HistoryRepository(
        fakeDio({'deliveries': <Object>[], 'nextCursor': null}, seen),
      ).page('tok', HistoryRole.driver, search: 'ignored');
      expect(seen.single.path, '/api/v1/driver/deliveries');
      expect(seen.single.queryParameters, {'scope': 'history', 'limit': 20});
      expect(page.items, isEmpty);
      expect(page.nextCursor, isNull);
    });

    test('a body without a list is rejected', () {
      expect(() => pageFrom({'nextCursor': 'x'}), throwsFormatException);
    });
  });
}
