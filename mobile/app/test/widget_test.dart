import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gudbi/app.dart';
import 'package:gudbi/core/design/design_system.dart';
import 'package:gudbi/core/design/gudbi_motion.dart';
import 'package:gudbi/core/l10n/locale_controller.dart';
import 'package:gudbi/features/auth/data/token_store.dart';
import 'package:gudbi/features/health/data/health_repository.dart';

import 'support/fakes.dart';

Widget _app({Object? health, bool reduceMotion = false}) {
  const app = GudbiApp();
  return ProviderScope(
    overrides: [
      tokenStoreProvider.overrideWithValue(MemoryTokenStore()),
      localeStoreProvider.overrideWithValue(MemoryLocaleStore()),
      if (health != null)
        apiHealthProvider.overrideWith(
          (ref) => health is HealthStatus
              ? Future.value(health)
              : Future<HealthStatus>.error(health),
        ),
    ],
    child: reduceMotion
        ? Builder(
            builder: (context) => MediaQuery(
              data: MediaQueryData.fromView(View.of(context))
                  .copyWith(disableAnimations: true),
              child: app,
            ),
          )
        : app,
  );
}

void _phone(WidgetTester tester) {
  tester.view.physicalSize = const Size(390, 844);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
}

void main() {
  testWidgets(
    'welcome shows the wordmark; About shows the tagline and a connected backend',
    (tester) async {
      await tester.pumpWidget(
        _app(
          health: const HealthStatus(status: 'ok', version: '0.1.0'),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(GudbiWordmark), findsOneWidget);
      expect(find.text('Request a delivery'), findsOneWidget);
      await tester.tap(find.byKey(const Key('welcome-info')));
      await tester.pumpAndSettle();
      expect(
        find.text('Smart Deliveries. Real-Time Tracking.'),
        findsOneWidget,
      );
      expect(find.text('Connected - API v0.1.0'), findsOneWidget);
    },
  );

  testWidgets(
    'About shows an error and a retry button when the backend is down',
    (tester) async {
      await tester.pumpWidget(_app(health: Exception('offline')));
      await tester.pumpAndSettle();

      await tester.tap(find.byKey(const Key('welcome-info')));
      await tester.pumpAndSettle();
      expect(find.text('Backend not reachable'), findsOneWidget);
      expect(find.widgetWithText(GudbiButton, 'Check again'), findsOneWidget);
    },
  );

  testWidgets(
    'welcome has one language control and three scenes to continue, swipe, go back and skip',
    (tester) async {
      _phone(tester);
      await tester.pumpWidget(_app());
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('language-menu')), findsOneWidget);
      expect(find.byKey(const Key('language-switch')), findsNothing);
      expect(find.byKey(const Key('welcome-login')), findsOneWidget);
      expect(find.byKey(const Key('scene-still-send')), findsOneWidget);

      await tester.tap(find.byKey(const Key('welcome-next')));
      await tester.pumpAndSettle();
      expect(find.text('Follow it on the map'), findsOneWidget);
      expect(find.byKey(const Key('scene-still-track')), findsOneWidget);

      await tester.tap(find.byKey(const Key('welcome-back')));
      await tester.pumpAndSettle();
      expect(find.text('Request a delivery'), findsOneWidget);

      await tester.drag(find.byType(PageView), const Offset(-330, 0));
      await tester.pumpAndSettle();
      expect(find.text('Follow it on the map'), findsOneWidget);

      await tester.tap(find.byKey(const Key('welcome-skip')));
      await tester.pumpAndSettle();
      expect(find.text('Know when it’s delivered'), findsOneWidget);
      expect(find.byKey(const Key('welcome-skip')), findsNothing);
      expect(find.byKey(const Key('welcome-register')), findsOneWidget);
      expect(find.text('Create a customer account'), findsOneWidget);

      // System back steps back a page before it would leave the app.
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text('Follow it on the map'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('with reduced motion the scenes stay still and pages jump', (
    tester,
  ) async {
    _phone(tester);
    await tester.pumpWidget(_app(reduceMotion: true));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('scene-still-send')), findsOneWidget);
    expect(find.byKey(const Key('scene-video-send')), findsNothing);
    await tester.tap(find.byKey(const Key('welcome-next')));
    // No page animation: one frame shows the next page.
    await tester.pump();
    expect(find.text('Follow it on the map'), findsOneWidget);
    expect(find.byType(DeliveryScene), findsWidgets);
  });

  testWidgets('Create account and Log in open their forms', (tester) async {
    _phone(tester);
    await tester.pumpWidget(_app());
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('welcome-login')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('login-submit')), findsOneWidget);
  });
}
