import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/design/widgets/status_pill.dart';
import '../../auth/application/auth_controller.dart';
import '../../deliveries/domain/delivery.dart';
import '../data/history_repository.dart';

/// What the history screen shows: the filter, the pages loaded so far, and whether the first
/// page or the next one is loading or failed.
class HistoryState {
  const HistoryState({
    this.status,
    this.search = '',
    this.items = const [],
    this.nextCursor,
    this.loading = true,
    this.loadingMore = false,
    this.error,
    this.moreError,
  });

  final DeliveryStatus? status;
  final String search;
  final List<Delivery> items;
  final String? nextCursor;

  /// The first page is loading (after opening, a filter change, Try again or refresh).
  final bool loading;
  final bool loadingMore;

  /// The first page failed: the screen shows an error instead of the list.
  final Object? error;

  /// The next page failed: the list stays, with Try again under it.
  final Object? moreError;

  bool get filtered => status != null || search.trim().isNotEmpty;
  bool get hasMore => nextCursor != null;

  HistoryState copyWith({
    DeliveryStatus? Function()? status,
    String? search,
    List<Delivery>? items,
    String? Function()? nextCursor,
    bool? loading,
    bool? loadingMore,
    Object? Function()? error,
    Object? Function()? moreError,
  }) => HistoryState(
    status: status == null ? this.status : status(),
    search: search ?? this.search,
    items: items ?? this.items,
    nextCursor: nextCursor == null ? this.nextCursor : nextCursor(),
    loading: loading ?? this.loading,
    loadingMore: loadingMore ?? this.loadingMore,
    error: error == null ? this.error : error(),
    moreError: moreError == null ? this.moreError : moreError(),
  );
}

/// One role's history. Kept while the app runs, so switching tabs keeps the list and the
/// filter; rebuilt when the signed-in user changes. No automatic retries: errors show and
/// the user chooses Try again.
class HistoryController extends Notifier<HistoryState> {
  HistoryController(this.role);

  final HistoryRole role;

  /// Bumped on every new first-page load, so an answer for an older filter is ignored.
  int _generation = 0;

  @override
  HistoryState build() {
    ref.watch(authControllerProvider);
    Future.microtask(_loadFirst);
    return const HistoryState();
  }

  String? get _token => switch (ref.read(authControllerProvider)) {
    SignedIn(:final accessToken) => accessToken,
    _ => null,
  };

  HistoryRepository get _repo => ref.read(historyRepositoryProvider);

  void setStatus(DeliveryStatus? status) {
    if (status == state.status) return;
    state = state.copyWith(status: () => status);
    _loadFirst();
  }

  void setSearch(String search) {
    if (search.trim() == state.search.trim()) return;
    state = state.copyWith(search: search);
    _loadFirst();
  }

  void clearFilters() {
    if (!state.filtered) return;
    state = state.copyWith(status: () => null, search: '');
    _loadFirst();
  }

  /// Reloads from the first page with the same filter (pull to refresh, Try again).
  Future<void> refresh() => _loadFirst();

  Future<void> _loadFirst() async {
    final token = _token;
    if (token == null) return;
    final generation = ++_generation;
    state = state.copyWith(
      loading: true,
      loadingMore: false,
      error: () => null,
      moreError: () => null,
    );
    try {
      final page = await _repo.page(
        token,
        role,
        status: state.status,
        search: state.search,
      );
      if (generation != _generation) return;
      state = state.copyWith(
        items: page.items,
        nextCursor: () => page.nextCursor,
        loading: false,
      );
    } catch (e) {
      if (generation != _generation) return;
      state = state.copyWith(
        items: const [],
        nextCursor: () => null,
        loading: false,
        error: () => e,
      );
    }
  }

  /// Loads the next page, once at a time; nothing to do on the last page.
  Future<void> loadMore() async {
    final token = _token;
    final cursor = state.nextCursor;
    if (token == null || cursor == null || state.loading || state.loadingMore) {
      return;
    }
    final generation = _generation;
    state = state.copyWith(loadingMore: true, moreError: () => null);
    try {
      final page = await _repo.page(
        token,
        role,
        status: state.status,
        search: state.search,
        cursor: cursor,
      );
      if (generation != _generation) return;
      state = state.copyWith(
        items: [...state.items, ...page.items],
        nextCursor: () => page.nextCursor,
        loadingMore: false,
      );
    } catch (e) {
      if (generation != _generation) return;
      state = state.copyWith(loadingMore: false, moreError: () => e);
    }
  }
}

final customerHistoryProvider =
    NotifierProvider<HistoryController, HistoryState>(
      () => HistoryController(HistoryRole.customer),
    );

final driverHistoryProvider = NotifierProvider<HistoryController, HistoryState>(
  () => HistoryController(HistoryRole.driver),
);
