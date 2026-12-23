import 'dart:math';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/design/design_system.dart';
import '../../../core/l10n/l10n.dart';
import '../../../core/router/routes.dart';
import '../../auth/application/auth_controller.dart';
import '../../auth/domain/auth_models.dart';
import '../../auth/presentation/widgets/auth_form.dart' show messageFor;
import '../../deliveries/application/my_deliveries.dart';
import '../../deliveries/data/deliveries_repository.dart';
import '../../deliveries/domain/delivery.dart';
import '../../deliveries/presentation/delivery_detail_screen.dart'
    show formatFee;
import '../domain/delivery_draft.dart';
import 'new_delivery_screen.dart' show sizeLabel;

/// The fee for the draft's trip (FR-CUS-02), from the backend (BR-08).
final quoteProvider = FutureProvider.autoDispose.family<Quote, DeliveryDraft>((
  ref,
  draft,
) async {
  final auth = ref.watch(authControllerProvider);
  if (auth is! SignedIn) throw StateError('Not signed in');
  return ref
      .watch(deliveriesRepositoryProvider)
      .quote(
        auth.accessToken,
        companyId: draft.company!.id,
        pickup: draft.pickup.point!,
        dropoff: draft.dropoff.point!,
      );
}, retry: (_, _) => null);

/// A random key, so a retried send returns the first delivery instead of a second one.
String newIdempotencyKey() {
  final r = Random.secure();
  return List.generate(24, (_) => r.nextInt(16).toRadixString(16)).join();
}

/// Everything the customer entered, the fee, and Send (FR-CUS-01/02).
class ReviewScreen extends ConsumerStatefulWidget {
  const ReviewScreen({super.key, required this.draft});

  final DeliveryDraft draft;

  @override
  ConsumerState<ReviewScreen> createState() => _ReviewScreenState();
}

class _ReviewScreenState extends ConsumerState<ReviewScreen> {
  final _key = newIdempotencyKey();
  bool _sending = false;
  String? _error;

  DeliveryDraft get draft => widget.draft;

  Future<void> _send() async {
    final l10n = context.l10n;
    final auth = ref.read(authControllerProvider);
    if (auth is! SignedIn) return;
    final messenger = ScaffoldMessenger.of(context);
    final router = GoRouter.of(context);
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      final delivery = await ref
          .read(deliveriesRepositoryProvider)
          .create(auth.accessToken, draft.toRequest(), idempotencyKey: _key);
      ref.invalidate(myDeliveriesProvider);
      messenger.showSnackBar(
        SnackBar(content: Text(l10n.requestSent(delivery.trackingCode))),
      );
      // The form is done: the delivery's own screen replaces it.
      router.go(Routes.customer);
      router.push(Routes.customerDelivery(delivery.id));
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _sending = false;
        _error = e is ApiException && e.code == 'OUTSIDE_SERVICE_AREA'
            ? l10n.errorOutsideArea
            : e is ApiException && e.code == 'COMPANY_NOT_AVAILABLE'
            ? l10n.errorCompanyUnavailable
            : messageFor(l10n, e);
      });
    }
  }

  String _place(AppLocalizations l10n, PlaceChoice p) => [
    if (p.savedPlace != null)
      p.savedPlace!.label
    else if (p.point != null)
      l10n.pinOnMap,
    if (p.landmark.trim().isNotEmpty) p.landmark.trim(),
  ].join(' · ');

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final d = draft;
    final rows = <(IconData, String, String)>[
      (LucideIcons.building2, l10n.reviewCompany, d.company?.name ?? ''),
      (LucideIcons.mapPin, l10n.pickup, _place(l10n, d.pickup)),
      (LucideIcons.flag, l10n.destination, _place(l10n, d.dropoff)),
      (
        LucideIcons.user,
        l10n.reviewRecipient,
        '${d.recipientName.trim()} · ${d.recipientPhone.trim()}',
      ),
      (
        LucideIcons.package,
        l10n.reviewParcel,
        [
          d.parcelDescription.trim(),
          if (d.size != null) sizeLabel(l10n, d.size!),
        ].join(' · '),
      ),
      if (d.notes.trim().isNotEmpty)
        (LucideIcons.notebookPen, l10n.reviewNotes, d.notes.trim()),
    ];
    return Scaffold(
      key: const Key('delivery-review'),
      appBar: AppBar(title: Text(l10n.reviewTitle)),
      body: ListView(
        padding: const EdgeInsets.all(GudbiSpacing.lg),
        children: [
          GudbiCard(
            child: Column(
              children: [
                for (final (i, (icon, label, value)) in rows.indexed) ...[
                  if (i > 0) const Divider(height: GudbiSpacing.xl),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Icon(icon, color: GudbiColors.slate500),
                      const SizedBox(width: GudbiSpacing.md),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              label,
                              style: GudbiTypography.caption.copyWith(
                                color: GudbiColors.slate600,
                              ),
                            ),
                            Text(value, style: GudbiTypography.bodyMedium),
                          ],
                        ),
                      ),
                    ],
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: GudbiSpacing.lg),
          _QuoteCard(draft: draft),
          const SizedBox(height: GudbiSpacing.md),
          Text(
            l10n.reviewPaymentNote,
            key: const Key('review-payment-note'),
            style: GudbiTypography.bodySmall.copyWith(
              color: GudbiColors.slate600,
            ),
          ),
          if (_error != null) ...[
            const SizedBox(height: GudbiSpacing.md),
            Text(
              _error!,
              key: const Key('review-error'),
              style: GudbiTypography.bodySmall.copyWith(
                color: GudbiColors.errorText,
              ),
            ),
          ],
          const SizedBox(height: GudbiSpacing.lg),
          GudbiButton(
            key: const Key('review-send'),
            label: l10n.sendRequest,
            icon: LucideIcons.send,
            loading: _sending,
            onPressed: _sending ? null : _send,
          ),
          const SizedBox(height: GudbiSpacing.sm),
          GudbiButton(
            key: const Key('review-edit'),
            label: l10n.editRequest,
            icon: LucideIcons.pencil,
            variant: GudbiButtonVariant.secondary,
            onPressed: _sending ? null : () => Navigator.of(context).pop(),
          ),
        ],
      ),
    );
  }
}

/// The backend's fee and distance for the trip, with its loading and error states.
class _QuoteCard extends ConsumerWidget {
  const _QuoteCard({required this.draft});

  final DeliveryDraft draft;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final quote = ref.watch(quoteProvider(draft));
    return DecoratedBox(
      key: const Key('review-quote'),
      decoration: BoxDecoration(
        color: GudbiColors.orangeSurface,
        borderRadius: BorderRadius.circular(GudbiRadius.lg),
      ),
      child: Padding(
        padding: const EdgeInsets.all(GudbiSpacing.lg),
        child: switch (quote) {
          AsyncData(:final value) => Row(
            children: [
              const Icon(LucideIcons.banknote, color: GudbiColors.orangeText),
              const SizedBox(width: GudbiSpacing.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      l10n.feeLabel,
                      style: GudbiTypography.caption.copyWith(
                        color: GudbiColors.slate600,
                      ),
                    ),
                    Text(
                      formatFee(value.feeAmount, value.currency),
                      key: const Key('review-fee'),
                      style: GudbiTypography.h3.copyWith(
                        color: GudbiColors.navy,
                      ),
                    ),
                  ],
                ),
              ),
              Text(
                l10n.distanceKm((value.distanceM / 1000).toStringAsFixed(1)),
                style: GudbiTypography.bodyMedium,
              ),
            ],
          ),
          AsyncError(:final error) => Row(
            children: [
              const Icon(LucideIcons.cloudOff, color: GudbiColors.errorText),
              const SizedBox(width: GudbiSpacing.md),
              Expanded(
                child: Text(
                  error is ApiException && error.code == 'OUTSIDE_SERVICE_AREA'
                      ? l10n.errorOutsideArea
                      : '${l10n.quoteFailed} ${messageFor(l10n, error)}',
                  key: const Key('review-quote-error'),
                  style: GudbiTypography.bodySmall,
                ),
              ),
              TextButton(
                onPressed: () => ref.invalidate(quoteProvider(draft)),
                child: Text(l10n.tryAgain),
              ),
            ],
          ),
          _ => Row(
            children: [
              const SizedBox.square(
                dimension: 20,
                child: CircularProgressIndicator(strokeWidth: 2),
              ),
              const SizedBox(width: GudbiSpacing.md),
              Text(l10n.quoteLoading),
            ],
          ),
        },
      ),
    );
  }
}
