import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gudbi/core/design/design_system.dart';
import 'package:gudbi/app.dart';
import 'package:gudbi/core/l10n/locale_controller.dart';
import 'package:gudbi/features/auth/data/token_store.dart';
import 'package:gudbi/features/health/data/health_repository.dart';

import 'support/fakes.dart';

void main() {
  testWidgets('welcome shows brand and a connected backend', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          tokenStoreProvider.overrideWithValue(MemoryTokenStore()),
          localeStoreProvider.overrideWithValue(MemoryLocaleStore()),
          apiHealthProvider.overrideWith(
            (ref) async => const HealthStatus(status: 'ok', version: '0.1.0'),
          ),
        ],
        child: const GudbiApp(),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('GUDBI'), findsOneWidget);
    expect(find.text('Smart Deliveries. Real-Time Tracking.'), findsOneWidget);
    expect(find.text('Connected - API v0.1.0'), findsOneWidget);
  });

  testWidgets(
    'welcome shows an error and a retry button when the backend is down',
    (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            tokenStoreProvider.overrideWithValue(MemoryTokenStore()),
            localeStoreProvider.overrideWithValue(MemoryLocaleStore()),
            apiHealthProvider.overrideWith(
              (ref) => Future.error(Exception('offline')),
            ),
          ],
          child: const GudbiApp(),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Backend not reachable'), findsOneWidget);
      expect(find.widgetWithText(GudbiButton, 'Check again'), findsOneWidget);
    },
  );
}
