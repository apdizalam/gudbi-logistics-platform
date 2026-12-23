import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gaarsi/app.dart';
import 'package:gaarsi/core/map/gaarsi_map.dart';
import 'package:gaarsi/features/auth/domain/auth_models.dart';
import 'package:gaarsi/features/deliveries/domain/delivery.dart';
import 'package:gaarsi/features/new_delivery/domain/delivery_draft.dart';
import 'package:gaarsi/l10n/app_localizations_en.dart';
import 'package:gaarsi/l10n/app_localizations_so.dart';
import 'package:latlong2/latlong.dart';

import '../../support/fakes.dart';

final en = AppLocalizationsEn();
final so = AppLocalizationsSo();

Finder key(String k) => find.byKey(Key(k));

/// The text field inside a GaarsiTextField found by its key.
Finder field(String k) =>
    find.descendant(of: key(k), matching: find.byType(EditableText));

const home = SavedPlace(
  id: 'p-home',
  label: 'Home',
  point: LatLng(9.5571, 44.0650),
  landmark: 'Next to the Jigjiga Yar mosque',
);

/// Signs in as a customer and opens the New delivery form.
Future<void> openForm(
  WidgetTester tester,
  FakeNewDeliveryRepository repo, {
  String? language,
  FakeDeliveriesRepository? deliveries,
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
        newDelivery: repo,
        deliveries: deliveries,
      ),
      child: const GaarsiApp(),
    ),
  );
  await tester.pumpAndSettle();
  await tester.tap(key('new-delivery'));
  await tester.pumpAndSettle();
}

Future<void> tapKey(WidgetTester tester, String k) async {
  await tester.ensureVisible(key(k));
  await tester.pumpAndSettle();
  await tester.tap(key(k));
  await tester.pumpAndSettle();
}

Future<void> next(WidgetTester tester) => tapKey(tester, 'step-next');

Future<void> type(WidgetTester tester, String k, String text) async {
  await tester.ensureVisible(key(k));
  await tester.enterText(field(k), text);
  await tester.pump();
}

/// Step 1 done: the first company chosen.
Future<void> toPlaces(WidgetTester tester) async {
  await tapKey(tester, 'company-c-1');
  await next(tester);
}

/// Step 2 filled: a map pin for the pickup and the saved Home for the destination, each
/// with a landmark.
Future<void> fillPlaces(WidgetTester tester) async {
  await tapKey(tester, 'pickup-map');
  await tester.tap(key('map-confirm'));
  await tester.pumpAndSettle();
  await type(tester, 'pickup-landmark', 'Behind the central market');
  await tapKey(tester, 'dropoff-saved');
  await tester.tap(key('saved-place-p-home'));
  await tester.pumpAndSettle();
  await type(tester, 'dropoff-landmark', 'Masalaha, near the school');
}

/// Step 2 done.
Future<void> toParcel(WidgetTester tester) async {
  await toPlaces(tester);
  await fillPlaces(tester);
  await next(tester);
}

String stepLabel(WidgetTester tester) =>
    tester.widget<Text>(key('step-label')).data!;

void main() {
  group('step 1: company', () {
    testWidgets('lists the companies; Continue needs one chosen', (
      tester,
    ) async {
      await openForm(tester, FakeNewDeliveryRepository());
      expect(stepLabel(tester), en.stepOf(1, 3));
      expect(find.text(en.stepCompany), findsOneWidget);
      expect(find.text('Borama Express'), findsOneWidget);
      expect(find.text('Hargeisa'), findsOneWidget);
      expect(find.text('Berbera Cargo'), findsOneWidget);
      expect(key('step-back'), findsNothing);

      await next(tester);
      expect(key('company-required'), findsOneWidget);
      expect(find.text(en.companyRequired), findsOneWidget);
      expect(stepLabel(tester), en.stepOf(1, 3));

      await tapKey(tester, 'company-c-2');
      expect(key('company-required'), findsNothing);
      await next(tester);
      expect(stepLabel(tester), en.stepOf(2, 3));
      expect(find.text(en.stepPlaces), findsOneWidget);
    });

    testWidgets('loading, then the list', (tester) async {
      final pending = Completer<List<AvailableCompany>>();
      final repo = FakeNewDeliveryRepository(nextCompanies: pending);
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 2.5;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        ProviderScope(
          overrides: appOverrides(
            FakeAuthRepository({'+252634000001': ('pw', customer())}),
            MemoryTokenStore('refresh:u-customer'),
            newDelivery: repo,
          ),
          child: const GaarsiApp(),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(key('new-delivery'));
      for (var i = 0; i < 10; i++) {
        await tester.pump(const Duration(milliseconds: 50));
      }
      expect(key('companies-loading'), findsOneWidget);
      expect(find.text(en.companiesLoading), findsOneWidget);

      pending.complete([const AvailableCompany(id: 'c-9', name: 'Sool Post')]);
      await tester.pumpAndSettle();
      expect(key('company-c-9'), findsOneWidget);
    });

    testWidgets('no active company: explains instead of an empty list', (
      tester,
    ) async {
      await openForm(
        tester,
        FakeNewDeliveryRepository(nextCompanies: const <AvailableCompany>[]),
      );
      expect(key('companies-empty'), findsOneWidget);
      expect(find.text(en.noCompanies), findsOneWidget);
      expect(find.text(en.noCompaniesBody), findsOneWidget);
    });

    testWidgets('error with Try again', (tester) async {
      final repo = FakeNewDeliveryRepository(
        nextCompanies: const ApiException.network(),
      );
      await openForm(tester, repo);
      expect(key('companies-error'), findsOneWidget);
      expect(find.text(en.errorNetwork), findsOneWidget);

      repo.nextCompanies = const [
        AvailableCompany(id: 'c-1', name: 'Borama Express'),
      ];
      await tapKey(tester, 'companies-retry');
      expect(key('companies-error'), findsNothing);
      expect(key('company-c-1'), findsOneWidget);
      expect(repo.companyCalls, 2);
    });
  });

  group('step 2: pickup and destination', () {
    testWidgets('each end needs a pin, a saved place or a description', (
      tester,
    ) async {
      await openForm(tester, FakeNewDeliveryRepository());
      await toPlaces(tester);

      await next(tester);
      expect(find.text(en.placePinRequired), findsNWidgets(2));
      expect(stepLabel(tester), en.stepOf(2, 3));

      // A description alone cannot be priced: a pin is still needed.
      await type(tester, 'pickup-landmark', 'Behind the central market');
      await next(tester);
      expect(find.text(en.placePinRequired), findsNWidgets(2));

      await fillPlaces(tester);
      await type(tester, 'pickup-landmark', 'Mall');
      await next(tester);
      expect(find.text(en.landmarkTooShort), findsOneWidget);

      await type(tester, 'pickup-landmark', 'Behind the central market');
      await next(tester);
      expect(stepLabel(tester), en.stepOf(3, 3));
    });

    testWidgets('picks a pin on the map, with the OSM attribution shown', (
      tester,
    ) async {
      await openForm(tester, FakeNewDeliveryRepository());
      await toPlaces(tester);

      await tapKey(tester, 'pickup-map');
      expect(key('map-picker'), findsOneWidget);
      expect(find.text(en.mapPickerHint), findsOneWidget);
      expect(key('osm-attribution'), findsOneWidget);
      expect(
        find.textContaining(osmAttribution, findRichText: true),
        findsOneWidget,
      );

      await tester.tap(key('map-confirm'));
      await tester.pumpAndSettle();
      expect(key('map-picker'), findsNothing);
      expect(key('pickup-pin'), findsOneWidget);
      expect(find.text(en.pinOnMap), findsOneWidget);
      expect(find.text('9.56240, 44.07700'), findsOneWidget);

      // A pin is enough for the pickup; the destination still needs one.
      await next(tester);
      expect(find.text(en.placePinRequired), findsOneWidget);

      await tapKey(tester, 'pickup-clear-pin');
      expect(key('pickup-pin'), findsNothing);
    });

    testWidgets('the same pin for both ends is refused', (tester) async {
      await openForm(tester, FakeNewDeliveryRepository());
      await toPlaces(tester);
      for (final end in ['pickup', 'dropoff']) {
        await tapKey(tester, '$end-map');
        await tester.tap(key('map-confirm'));
        await tester.pumpAndSettle();
      }
      await next(tester);
      expect(find.text(en.samePlace), findsNWidgets(2));
      expect(stepLabel(tester), en.stepOf(2, 3));
    });

    testWidgets('chooses a saved place; its landmark fills in', (tester) async {
      await openForm(
        tester,
        FakeNewDeliveryRepository(nextPlaces: const [home]),
      );
      await toPlaces(tester);

      await tapKey(tester, 'dropoff-saved');
      expect(find.text(en.savedPlaces), findsWidgets);
      await tester.tap(key('saved-place-p-home'));
      await tester.pumpAndSettle();

      expect(key('dropoff-pin'), findsOneWidget);
      expect(find.text('Home'), findsOneWidget);
      expect(find.text('Next to the Jigjiga Yar mosque'), findsOneWidget);
      expect(key('dropoff-save-place'), findsNothing, reason: 'already saved');
    });

    testWidgets('saved places sheet: empty and error states', (tester) async {
      final repo = FakeNewDeliveryRepository(
        nextPlaces: const ApiException.network(),
      );
      await openForm(tester, repo);
      await toPlaces(tester);

      await tapKey(tester, 'pickup-saved');
      expect(key('saved-places-error'), findsOneWidget);
      expect(find.text(en.savedPlacesFailed), findsOneWidget);

      repo.nextPlaces = const <SavedPlace>[];
      await tester.tap(key('saved-places-retry'));
      await tester.pumpAndSettle();
      expect(key('saved-places-empty'), findsOneWidget);
      expect(find.text(en.noSavedPlaces), findsOneWidget);
    });

    testWidgets('saves a picked pin as a named place (FR-CUS-09)', (
      tester,
    ) async {
      final repo = FakeNewDeliveryRepository();
      await openForm(tester, repo);
      await toPlaces(tester);
      await tapKey(tester, 'pickup-map');
      await tester.tap(key('map-confirm'));
      await tester.pumpAndSettle();
      await type(tester, 'pickup-landmark', 'Shop with the green door');

      await tapKey(tester, 'pickup-save-place');
      await tester.tap(key('place-label-save'));
      await tester.pumpAndSettle();
      expect(find.text(en.required), findsOneWidget, reason: 'needs a name');

      await tester.enterText(field('place-label'), 'Shop');
      await tester.tap(key('place-label-save'));
      await tester.pumpAndSettle();

      expect(repo.saved, hasLength(1));
      expect(repo.saved.single.$1, 'Shop');
      expect(repo.saved.single.$2, defaultMapCenter);
      expect(repo.saved.single.$3, 'Shop with the green door');
      expect(find.text(en.placeSaved('Shop')), findsOneWidget);
      expect(
        find.text('Shop'),
        findsOneWidget,
        reason: 'the pin shows its name',
      );
      expect(key('pickup-save-place'), findsNothing);

      // It is now in the saved places list for the destination too.
      await tapKey(tester, 'dropoff-saved');
      expect(key('saved-place-p-1'), findsOneWidget);
    });

    testWidgets('a failed save explains why and keeps the pin', (tester) async {
      final repo = FakeNewDeliveryRepository()
        ..nextSave = const ApiException.network();
      await openForm(tester, repo);
      await toPlaces(tester);
      await tapKey(tester, 'pickup-map');
      await tester.tap(key('map-confirm'));
      await tester.pumpAndSettle();

      await tapKey(tester, 'pickup-save-place');
      await tester.enterText(field('place-label'), 'Home');
      await tester.tap(key('place-label-save'));
      await tester.pumpAndSettle();

      expect(find.text(en.placeSaveFailed(en.errorNetwork)), findsOneWidget);
      expect(key('pickup-pin'), findsOneWidget);
      expect(key('pickup-save-place'), findsOneWidget);
    });
  });

  group('step 3: recipient and parcel', () {
    testWidgets('validation messages for every field', (tester) async {
      await openForm(tester, FakeNewDeliveryRepository());
      await toParcel(tester);
      expect(find.text(en.stepParcel), findsOneWidget);
      expect(find.text(en.reviewAction), findsOneWidget);

      await next(tester);
      expect(find.text(en.required), findsNWidgets(3));
      expect(find.text(en.sizeRequired), findsOneWidget);

      await type(tester, 'recipient-name', 'Hodan Ali');
      await type(tester, 'recipient-phone', '12ab');
      await type(tester, 'parcel-description', 'Documents');
      await next(tester);
      expect(find.text(en.phoneInvalid), findsOneWidget);
      expect(find.text(en.sizeRequired), findsOneWidget);
      expect(key('delivery-review'), findsNothing);
    });

    testWidgets('a complete form opens the review with everything', (
      tester,
    ) async {
      final deliveries = FakeDeliveriesRepository();
      await openForm(
        tester,
        FakeNewDeliveryRepository(),
        deliveries: deliveries,
      );
      await toParcel(tester);
      await type(tester, 'recipient-name', 'Hodan Ali');
      await type(tester, 'recipient-phone', '+252 63 4000001');
      await type(tester, 'parcel-description', 'Documents');
      await tapKey(tester, 'size-medium');
      await type(tester, 'delivery-notes', 'Call before arriving');
      await next(tester);

      expect(key('delivery-review'), findsOneWidget);
      expect(find.text(en.reviewTitle), findsOneWidget);
      expect(find.text('Borama Express'), findsOneWidget);
      expect(
        find.text('${en.pinOnMap} · Behind the central market'),
        findsOneWidget,
      );
      expect(find.text('Home · Masalaha, near the school'), findsOneWidget);
      expect(find.text('Hodan Ali · +252 63 4000001'), findsOneWidget);
      expect(find.text('Documents · ${en.sizeMedium}'), findsOneWidget);
      expect(find.text('Call before arriving'), findsOneWidget);
      // FR-CUS-02: the backend's fee before sending.
      expect(find.text('3.20 USD'), findsOneWidget);
      expect(find.text(en.distanceKm('2.4')), findsOneWidget);
      expect(key('review-payment-note'), findsOneWidget);
      expect(deliveries.created, isEmpty);

      // Edit goes back to the form; Review returns.
      await tapKey(tester, 'review-edit');
      expect(key('delivery-review'), findsNothing);
      expect(stepLabel(tester), en.stepOf(3, 3));
      await next(tester);

      // Send: the body has no fee (BR-08), the phone is international, the key is set.
      deliveries.nextCreate = Delivery.fromJson({
        'id': 'd-new',
        'trackingCode': 'GNEWCODE2345',
        'status': 'PENDING',
        'pickupText': '9.56240, 44.07700',
        'dropoffText': 'Home',
        'createdAt': '2026-12-17T07:00:00.000Z',
      });
      await tapKey(tester, 'review-send');
      final (body, idempotencyKey) = deliveries.created.single;
      expect(body['companyId'], 'c-1');
      expect(body.containsKey('feeAmount'), isFalse);
      expect(body['recipientPhone'], '+252634000001');
      expect(body['sizeCategory'], 'MEDIUM');
      expect((body['pickup'] as Map)['landmark'], 'Behind the central market');
      expect((body['dropoff'] as Map)['text'], 'Home');
      expect(idempotencyKey, hasLength(24));
      expect(find.text(en.requestSent('GNEWCODE2345')), findsOneWidget);
      expect(key('delivery-detail'), findsOneWidget);
      expect(find.text('GNEWCODE2345'), findsWidgets);
    });

    test('phone numbers: 7 to 15 digits, optional +, spaces and dashes', () {
      for (final ok in ['+252634000001', '063 400 0001', '+252-63-4000001']) {
        expect(DraftRules.validPhone(ok), isTrue, reason: ok);
      }
      for (final bad in ['12345', 'abc1234567', '+25263400000123456', '']) {
        expect(DraftRules.validPhone(bad), isFalse, reason: bad);
      }
    });
  });

  group('moving between steps', () {
    testWidgets('Back keeps what was entered', (tester) async {
      await openForm(tester, FakeNewDeliveryRepository());
      await toParcel(tester);
      await type(tester, 'recipient-name', 'Hodan Ali');

      await tapKey(tester, 'step-back');
      expect(stepLabel(tester), en.stepOf(2, 3));
      expect(find.text('Behind the central market'), findsOneWidget);

      await tapKey(tester, 'step-back');
      expect(stepLabel(tester), en.stepOf(1, 3));
      await next(tester);
      await next(tester);
      expect(stepLabel(tester), en.stepOf(3, 3));
      expect(find.text('Hodan Ali'), findsOneWidget);
    });

    testWidgets('the system back button goes to the previous step first', (
      tester,
    ) async {
      await openForm(tester, FakeNewDeliveryRepository());
      await toPlaces(tester);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(stepLabel(tester), en.stepOf(1, 3));

      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(key('new-delivery-screen'), findsNothing);
      expect(key('customer-home'), findsOneWidget);
    });

    testWidgets('speaks Somali', (tester) async {
      await openForm(tester, FakeNewDeliveryRepository(), language: 'so');
      expect(stepLabel(tester), so.stepOf(1, 3));
      expect(find.text(so.stepCompany), findsOneWidget);
      await next(tester);
      expect(find.text(so.companyRequired), findsOneWidget);
    });

    testWidgets('meets tap target and contrast guidelines on every step', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await openForm(tester, FakeNewDeliveryRepository());
      Future<void> check() async {
        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        await expectLater(tester, meetsGuideline(textContrastGuideline));
      }

      await check();
      await toPlaces(tester);
      await check();
      await fillPlaces(tester);
      await next(tester);
      await check();
      handle.dispose();
    });
  });
}
