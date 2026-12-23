import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/design/design_system.dart';
import '../../../core/l10n/l10n.dart';
import '../../auth/presentation/widgets/auth_form.dart';
import '../../deliveries/presentation/delivery_list.dart';
import '../application/history_controller.dart';
import '../data/history_repository.dart';

/// FR-CUS-05 and FR-DRV-09: every delivery, newest first, a page at a time, filtered by
/// status. Customers can also search by tracking code, place or recipient.
class HistoryScreen extends ConsumerStatefulWidget {
  const HistoryScreen({super.key, required this.role});

  final HistoryRole role;

  @override
  ConsumerState<HistoryScreen> createState() => _HistoryScreenState();
}

class _HistoryScreenState extends ConsumerState<HistoryScreen> {
  /// How long typing must pause before the search is sent.
  static const searchDelay = Duration(milliseconds: 400);

  late final TextEditingController _search;
  Timer? _debounce;

  @override
  void initState() {
    super.initState();
    _search = TextEditingController(text: ref.read(_provider).search);
  }

  NotifierProvider<HistoryController, HistoryState> get _provider =>
      widget.role == HistoryRole.customer
      ? customerHistoryProvider
      : driverHistoryProvider;

  HistoryController get _controller => ref.read(_provider.notifier);

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  void _onSearchChanged(String value) {
    _debounce?.cancel();
    _debounce = Timer(searchDelay, () => _controller.setSearch(value));
  }

  void _searchNow(String value) {
    _debounce?.cancel();
    _controller.setSearch(value);
  }

  void _clearFilters() {
    _debounce?.cancel();
    _search.clear();
    _controller.clearFilters();
  }

  /// Fetches the next page when the list is close to its end.
  bool _onScroll(ScrollNotification n) {
    // After a failed page only Try again asks again, never the scrolling.
    if (n.metrics.axis == Axis.vertical &&
        n.metrics.extentAfter < 400 &&
        ref.read(_provider).moreError == null) {
      _controller.loadMore();
    }
    return false;
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final state = ref.watch(_provider);
    final customer = widget.role == HistoryRole.customer;
    Widget one(Widget child) => SliverToBoxAdapter(child: child);
    return NotificationListener<ScrollNotification>(
      onNotification: _onScroll,
      child: RefreshIndicator(
        onRefresh: _controller.refresh,
        child: CustomScrollView(
          key: const Key('history-screen'),
          physics: const AlwaysScrollableScrollPhysics(),
          slivers: [
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(
                GaarsiSpacing.lg,
                GaarsiSpacing.xl,
                GaarsiSpacing.lg,
                GaarsiSpacing.md,
              ),
              sliver: SliverList.list(
                children: [
                  Text(
                    customer ? l10n.allDeliveries : l10n.historyTitle,
                    style: GaarsiTypography.h2.copyWith(
                      color: GaarsiColors.navy,
                    ),
                  ),
                  if (customer) ...[
                    const SizedBox(height: GaarsiSpacing.lg),
                    GaarsiTextField(
                      key: const Key('history-search'),
                      controller: _search,
                      label: l10n.searchLabel,
                      hintText: l10n.historySearchHint,
                      prefixIcon: LucideIcons.search,
                      textInputAction: TextInputAction.search,
                      onChanged: _onSearchChanged,
                      onSubmitted: _searchNow,
                    ),
                  ],
                ],
              ),
            ),
            one(_StatusFilter(provider: _provider)),
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(
                GaarsiSpacing.lg,
                GaarsiSpacing.md,
                GaarsiSpacing.lg,
                GaarsiSpacing.xl,
              ),
              sliver: switch (state) {
                HistoryState(loading: true) => one(
                  _Spinner(
                    key: const Key('history-loading'),
                    text: l10n.deliveriesLoading,
                  ),
                ),
                HistoryState(:final error?) => one(
                  ListMessage(
                    key: const Key('history-error'),
                    icon: LucideIcons.cloudOff,
                    iconColor: GaarsiColors.errorText,
                    title: l10n.deliveriesLoadFailed,
                    body: messageFor(l10n, error),
                    action: GaarsiButton(
                      key: const Key('history-retry'),
                      label: l10n.tryAgain,
                      icon: LucideIcons.refreshCw,
                      variant: GaarsiButtonVariant.secondary,
                      expand: false,
                      onPressed: _controller.refresh,
                    ),
                  ),
                ),
                HistoryState(items: [], filtered: true) => one(
                  ListMessage(
                    key: const Key('history-no-match'),
                    icon: LucideIcons.searchX,
                    title: l10n.noMatches,
                    body: l10n.noMatchesBody,
                    action: GaarsiButton(
                      key: const Key('history-clear'),
                      label: l10n.clearFilters,
                      icon: LucideIcons.x,
                      variant: GaarsiButtonVariant.secondary,
                      expand: false,
                      onPressed: _clearFilters,
                    ),
                  ),
                ),
                HistoryState(items: []) => one(
                  ListMessage(
                    key: const Key('history-empty'),
                    icon: LucideIcons.packageOpen,
                    title: customer ? l10n.noDeliveries : l10n.noDriverHistory,
                    body: customer
                        ? l10n.noDeliveriesBody
                        : l10n.noDriverHistoryBody,
                  ),
                ),
                HistoryState(:final items) => SliverList.separated(
                  itemCount: items.length + 1,
                  separatorBuilder: (_, _) =>
                      const SizedBox(height: GaarsiSpacing.sm),
                  itemBuilder: (_, i) => i < items.length
                      ? DeliveryCard(
                          items[i],
                          key: Key('delivery-${items[i].id}'),
                        )
                      : _Footer(state: state, onRetry: _controller.loadMore),
                ),
              },
            ),
          ],
        ),
      ),
    );
  }
}

/// "All" and one chip per status, in lifecycle order, scrolling sideways.
class _StatusFilter extends ConsumerWidget {
  const _StatusFilter({required this.provider});

  final NotifierProvider<HistoryController, HistoryState> provider;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final selected = ref.watch(provider.select((s) => s.status));
    final controller = ref.read(provider.notifier);
    Widget chip(String key, String label, DeliveryStatus? status) => Padding(
      padding: const EdgeInsets.only(right: GaarsiSpacing.sm),
      child: ChoiceChip(
        key: Key('history-filter-$key'),
        label: Text(label),
        selected: selected == status,
        showCheckmark: false,
        selectedColor: GaarsiColors.navy,
        backgroundColor: GaarsiColors.white,
        side: const BorderSide(color: GaarsiColors.slate200),
        labelStyle: GaarsiTypography.label.copyWith(
          color: selected == status ? GaarsiColors.white : GaarsiColors.navy,
        ),
        materialTapTargetSize: MaterialTapTargetSize.padded,
        onSelected: (_) => controller.setStatus(status),
      ),
    );
    return Semantics(
      label: l10n.filterByStatus,
      container: true,
      child: SingleChildScrollView(
        key: const Key('history-filters'),
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: GaarsiSpacing.lg),
        child: Row(
          children: [
            chip('all', l10n.filterAll, null),
            for (final s in DeliveryStatus.values)
              chip(s.apiValue, s.label(l10n), s),
          ],
        ),
      ),
    );
  }
}

/// Under the list: loading the next page, a failed page with Try again, or the end.
class _Footer extends StatelessWidget {
  const _Footer({required this.state, required this.onRetry});

  final HistoryState state;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    if (state.moreError case final error?) {
      return ListMessage(
        key: const Key('history-more-error'),
        icon: LucideIcons.cloudOff,
        iconColor: GaarsiColors.errorText,
        title: l10n.historyMoreFailed,
        body: messageFor(l10n, error),
        action: GaarsiButton(
          key: const Key('history-more-retry'),
          label: l10n.tryAgain,
          icon: LucideIcons.refreshCw,
          variant: GaarsiButtonVariant.secondary,
          expand: false,
          onPressed: onRetry,
        ),
      );
    }
    if (state.hasMore) {
      return _Spinner(
        key: const Key('history-loading-more'),
        text: l10n.historyLoadingMore,
      );
    }
    return Padding(
      key: const Key('history-end'),
      padding: const EdgeInsets.symmetric(vertical: GaarsiSpacing.lg),
      child: Text(
        l10n.historyEnd,
        textAlign: TextAlign.center,
        style: GaarsiTypography.bodySmall.copyWith(
          color: GaarsiColors.slate600,
        ),
      ),
    );
  }
}

class _Spinner extends StatelessWidget {
  const _Spinner({super.key, required this.text});

  final String text;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: GaarsiSpacing.xl),
    child: Column(
      children: [
        const CircularProgressIndicator(),
        const SizedBox(height: GaarsiSpacing.md),
        Text(
          text,
          textAlign: TextAlign.center,
          style: GaarsiTypography.bodySmall.copyWith(
            color: GaarsiColors.slate600,
          ),
        ),
      ],
    ),
  );
}
