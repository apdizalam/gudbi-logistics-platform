import 'dart:async';

import 'package:material_ui/material_ui.dart' show Switch;
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gaarsi/app.dart';
import 'package:gaarsi/features/auth/domain/auth_models.dart';
import 'package:gaarsi/features/deliveries/domain/delivery.dart';
import 'package:gaarsi/features/driver/application/driver_dashboard.dart';
import 'package:gaarsi/l10n/app_localizations_en.dart';
import 'package:gaarsi/l10n/app_localizations_so.dart';

import '../../support/fakes.dart';

final en = AppLocalizationsEn();
final so = AppLocalizationsSo();

/// "Now" in these tests: 17 December 2026, 10:00 local time.
final now = DateTime(2026, 12, 17, 10);

final loading = find.byKey(const Key('deliveries-loading'));
final empty = find.byKey(const Key('deliveries-empty'));
final failed = find.byKey(const Key('deliveries-error'));
final toggle = find.byKey(const Key('availability-switch'));
final saving = find.byKey(const Key('availability-saving'));

/// Opens the app with a saved driver session, so it goes straight to the driver shell.
Future<void> launch(
  WidgetTester tester,
  FakeDriverRepository repo, {
  String? language,
}) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.5;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        ...appOverrides(
          FakeAuthRepository({'+252634000002': ('passphrase 1', driver())}),
          MemoryTokenStore('refresh:u-driver'),
          language: MemoryLocaleStore(language),
          driver: repo,
        ),
        clockProvider.overrideWithValue(() => now),
      ],
      child: const GaarsiApp(),
    ),
  );
  for (var i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 50));
  }
}

bool switchValue(WidgetTester tester) => tester.widget<Switch>(toggle).value;

Delivery job(String id, String status, DateTime at) =>
    delivery(id, status, code: 'GA-$id', at: at);

void main() {
  group('driver home', () {
    testWidgets('greets the driver, starts offline and explains it', (
      tester,
    ) async {
      final repo = FakeDriverRepository();
      await launch(tester, repo);
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('driver-home')), findsOneWidget);
      expect(find.text(en.greeting('Omar')), findsOneWidget);
      expect(find.text(en.availabilityOffline), findsOneWidget);
      expect(find.text(en.availabilityOfflineBody), findsOneWidget);
      expect(switchValue(tester), isFalse);
      expect(find.text(en.todaysJobs), findsOneWidget);
      expect(empty, findsOneWidget);
      expect(find.text(en.noJobsOfflineBody), findsOneWidget);
      expect(repo.jobTokens, ['access:u-driver']);
      expect(repo.availabilityRequests, isEmpty);
    });

    testWidgets('loading state while the jobs are on their way', (
      tester,
    ) async {
      final pending = Completer<List<Delivery>>();
      await launch(tester, FakeDriverRepository(pending));

      expect(loading, findsOneWidget);
      expect(find.text(en.jobsLoading), findsOneWidget);

      pending.complete([job('a', 'ASSIGNED', now)]);
      await tester.pumpAndSettle();
      expect(loading, findsNothing);
      expect(find.byKey(const Key('delivery-a')), findsOneWidget);
    });

    testWidgets("today's jobs: active first, then finished today only", (
      tester,
    ) async {
      final yesterday = now.subtract(const Duration(days: 1));
      await launch(
        tester,
        FakeDriverRepository([
          job(
            'done-today',
            'DELIVERED',
            now.subtract(const Duration(hours: 2)),
          ),
          job('done-yesterday', 'DELIVERED', yesterday),
          job('old-active', 'IN_TRANSIT', yesterday),
          job('new-active', 'ACCEPTED', now.subtract(const Duration(hours: 1))),
          job('failed-today', 'FAILED', now.subtract(const Duration(hours: 3))),
        ]),
      );
      await tester.pumpAndSettle();

      final shown = ['new-active', 'old-active', 'done-today', 'failed-today'];
      for (final id in shown) {
        expect(find.byKey(Key('delivery-$id')), findsOneWidget, reason: id);
      }
      expect(find.byKey(const Key('delivery-done-yesterday')), findsNothing);

      // Order on screen: compare the cards' positions.
      final tops = [
        for (final id in shown)
          tester.getTopLeft(find.byKey(Key('delivery-$id'))).dy,
      ];
      expect(tops, orderedEquals([...tops]..sort()));
      expect(find.text(en.statusInTransit), findsOneWidget);
      expect(find.text(en.statusAccepted), findsOneWidget);
    });

    testWidgets('error state with Try again, and no hidden retries', (
      tester,
    ) async {
      final repo = FakeDriverRepository(const ApiException.network());
      await launch(tester, repo);
      await tester.pumpAndSettle();

      expect(failed, findsOneWidget);
      expect(find.text(en.jobsLoadFailed), findsOneWidget);
      expect(find.text(en.errorNetwork), findsOneWidget);

      await tester.pump(const Duration(seconds: 30));
      expect(repo.jobTokens, hasLength(1));

      repo.nextJobs = [job('a', 'ASSIGNED', now)];
      await tester.tap(find.byKey(const Key('deliveries-retry')));
      await tester.pumpAndSettle();
      expect(failed, findsNothing);
      expect(find.byKey(const Key('delivery-a')), findsOneWidget);
      expect(repo.jobTokens, hasLength(2));
    });

    testWidgets('going online saves on the backend, then shows online', (
      tester,
    ) async {
      final repo = FakeDriverRepository();
      final pending = Completer<bool>();
      repo.nextAvailability = pending;
      await launch(tester, repo);
      await tester.pumpAndSettle();

      await tester.tap(toggle);
      await tester.pump();
      expect(saving, findsOneWidget, reason: 'saving shows a spinner');
      expect(find.text(en.availabilityOffline), findsOneWidget);
      expect(repo.availabilityRequests, [true]);

      pending.complete(true);
      await tester.pumpAndSettle();
      expect(saving, findsNothing);
      expect(switchValue(tester), isTrue);
      expect(find.text(en.availabilityOnline), findsOneWidget);
      expect(find.text(en.availabilityOnlineBody), findsOneWidget);
      expect(find.text(en.noJobsOnlineBody), findsOneWidget);

      repo.nextAvailability = null;
      await tester.tap(toggle);
      await tester.pumpAndSettle();
      expect(switchValue(tester), isFalse);
      expect(find.text(en.availabilityOffline), findsOneWidget);
      expect(repo.availabilityRequests, [true, false]);
    });

    testWidgets('a failed change keeps the old status and explains why', (
      tester,
    ) async {
      final repo = FakeDriverRepository()
        ..nextAvailability = const ApiException.network();
      await launch(tester, repo);
      await tester.pumpAndSettle();

      await tester.tap(toggle);
      await tester.pumpAndSettle();
      expect(switchValue(tester), isFalse);
      expect(find.text(en.availabilityOffline), findsOneWidget);
      expect(find.text(en.availabilityFailed(en.errorNetwork)), findsOneWidget);
    });

    testWidgets('pull down to refresh asks for the jobs again', (tester) async {
      final repo = FakeDriverRepository();
      await launch(tester, repo);
      await tester.pumpAndSettle();

      repo.nextJobs = [job('new', 'ASSIGNED', now)];
      await tester.fling(
        find.byKey(const Key('driver-home')),
        const Offset(0, 400),
        1000,
      );
      await tester.pumpAndSettle();
      expect(repo.jobTokens, hasLength(2));
      expect(find.byKey(const Key('delivery-new')), findsOneWidget);
    });

    testWidgets('speaks Somali when Somali is chosen', (tester) async {
      await launch(tester, FakeDriverRepository(), language: 'so');
      await tester.pumpAndSettle();
      expect(find.text(so.greeting('Omar')), findsOneWidget);
      expect(find.text(so.availabilityOffline), findsOneWidget);
      expect(find.text(so.todaysJobs), findsOneWidget);
      expect(find.text(so.noJobs), findsOneWidget);
    });

    testWidgets('meets tap target and text contrast guidelines', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      final repo = FakeDriverRepository([job('a', 'IN_TRANSIT', now)]);
      await launch(tester, repo);
      await tester.pumpAndSettle();
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(textContrastGuideline));
      expect(find.bySemanticsLabel(en.availabilitySwitch), findsOneWidget);

      await tester.tap(toggle);
      await tester.pumpAndSettle();
      await expectLater(tester, meetsGuideline(textContrastGuideline));
      handle.dispose();
    });
  });

  group('driver navigation', () {
    testWidgets('Profile shows the company; back on Jobs nothing reloads', (
      tester,
    ) async {
      final repo = FakeDriverRepository([job('a', 'ASSIGNED', now)]);
      await launch(tester, repo);
      await tester.pumpAndSettle();
      await tester.tap(toggle);
      await tester.pumpAndSettle();

      await tester.tap(find.byKey(const Key('nav-profile')));
      await tester.pumpAndSettle();
      expect(find.text(en.driverFor('Borama Express')), findsOneWidget);

      await tester.tap(find.byKey(const Key('nav-jobs')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('delivery-a')), findsOneWidget);
      expect(switchValue(tester), isTrue, reason: 'still online');
      expect(repo.jobTokens, hasLength(1));
    });
  });
}
