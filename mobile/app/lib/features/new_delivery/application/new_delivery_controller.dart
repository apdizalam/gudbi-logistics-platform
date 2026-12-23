import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';

import '../../auth/application/auth_controller.dart';
import '../data/new_delivery_repository.dart';
import '../domain/delivery_draft.dart';

String? _token(Ref ref) {
  final auth = ref.watch(authControllerProvider);
  return auth is SignedIn ? auth.accessToken : null;
}

/// Companies the customer can choose. No automatic retry (the screen offers Try again).
final availableCompaniesProvider =
    FutureProvider.autoDispose<List<AvailableCompany>>((ref) async {
      final token = _token(ref);
      if (token == null) return const [];
      return ref.watch(newDeliveryRepositoryProvider).companies(token);
    }, retry: (_, _) => null);

/// The customer's saved places, newest saves added at the top.
class SavedPlacesController extends AsyncNotifier<List<SavedPlace>> {
  @override
  Future<List<SavedPlace>> build() async {
    final token = _token(ref);
    if (token == null) return const [];
    return ref.watch(newDeliveryRepositoryProvider).places(token);
  }

  /// Saves a place and adds it to the list. Throws [ApiException] when it fails.
  Future<SavedPlace> save({
    required String label,
    required LatLng point,
    String? landmark,
  }) async {
    final token = _token(ref);
    if (token == null) throw StateError('Not signed in');
    final saved = await ref
        .read(newDeliveryRepositoryProvider)
        .savePlace(token, label: label, point: point, landmark: landmark);
    final current = state.value ?? const <SavedPlace>[];
    state = AsyncData([saved, ...current]);
    return saved;
  }
}

final savedPlacesProvider =
    AsyncNotifierProvider<SavedPlacesController, List<SavedPlace>>(
      SavedPlacesController.new,
      retry: (_, _) => null,
    );

/// The draft while the form is open; it starts empty each time the form opens.
class DraftController extends Notifier<DeliveryDraft> {
  @override
  DeliveryDraft build() => const DeliveryDraft();

  void update(DeliveryDraft Function(DeliveryDraft) change) =>
      state = change(state);
}

final draftProvider =
    NotifierProvider.autoDispose<DraftController, DeliveryDraft>(
      DraftController.new,
    );
