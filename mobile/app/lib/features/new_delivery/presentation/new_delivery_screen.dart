import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/design/design_system.dart';
import '../../../core/l10n/l10n.dart';
import '../../auth/presentation/widgets/auth_form.dart' show messageFor;
import '../../deliveries/presentation/delivery_list.dart' show ListMessage;
import '../application/new_delivery_controller.dart';
import '../domain/delivery_draft.dart';
import 'place_section.dart';
import 'review_screen.dart';

/// New delivery (FR-CUS-01, doc 10): 1 company, 2 pickup and destination, 3 recipient and
/// parcel, then a review. Each step is checked before the next one opens; Back (and the
/// system back button) returns to the previous step without losing anything.
class NewDeliveryScreen extends ConsumerStatefulWidget {
  const NewDeliveryScreen({super.key});

  @override
  ConsumerState<NewDeliveryScreen> createState() => _NewDeliveryScreenState();
}

class _NewDeliveryScreenState extends ConsumerState<NewDeliveryScreen> {
  static const _steps = 3;
  int _step = 0;
  bool _companyMissing = false;
  final _placesForm = GlobalKey<FormState>();
  final _parcelForm = GlobalKey<FormState>();
  final _scroll = ScrollController();

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  void _go(int step) {
    setState(() => _step = step);
    if (_scroll.hasClients) _scroll.jumpTo(0);
  }

  void _next() {
    final draft = ref.read(draftProvider);
    switch (_step) {
      case 0:
        if (draft.company == null) {
          setState(() => _companyMissing = true);
          return;
        }
      case 1:
        if (!_placesForm.currentState!.validate()) return;
      case 2:
        if (!_parcelForm.currentState!.validate()) return;
        Navigator.of(context).push(
          MaterialPageRoute<void>(builder: (_) => ReviewScreen(draft: draft)),
        );
        return;
    }
    _go(_step + 1);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final titles = [l10n.stepCompany, l10n.stepPlaces, l10n.stepParcel];
    final body = switch (_step) {
      0 => _CompanyStep(
        missing: _companyMissing,
        onChosen: () => setState(() => _companyMissing = false),
      ),
      1 => _PlacesStep(form: _placesForm),
      _ => _ParcelStep(form: _parcelForm),
    };
    return PopScope(
      canPop: _step == 0,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _go(_step - 1);
      },
      child: Scaffold(
        key: const Key('new-delivery-screen'),
        appBar: AppBar(title: Text(l10n.newDelivery)),
        body: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _StepHeader(step: _step, total: _steps, title: titles[_step]),
            Expanded(
              child: SingleChildScrollView(
                controller: _scroll,
                padding: const EdgeInsets.all(GaarsiSpacing.lg),
                child: body,
              ),
            ),
            SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(
                  GaarsiSpacing.lg,
                  GaarsiSpacing.sm,
                  GaarsiSpacing.lg,
                  GaarsiSpacing.lg,
                ),
                child: Row(
                  children: [
                    if (_step > 0) ...[
                      Expanded(
                        child: GaarsiButton(
                          key: const Key('step-back'),
                          label: l10n.back,
                          variant: GaarsiButtonVariant.secondary,
                          onPressed: () => _go(_step - 1),
                        ),
                      ),
                      const SizedBox(width: GaarsiSpacing.md),
                    ],
                    Expanded(
                      flex: 2,
                      child: GaarsiButton(
                        key: const Key('step-next'),
                        label: _step == _steps - 1
                            ? l10n.reviewAction
                            : l10n.continueAction,
                        icon: _step == _steps - 1
                            ? LucideIcons.clipboardCheck
                            : LucideIcons.arrowRight,
                        onPressed: _next,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _StepHeader extends StatelessWidget {
  const _StepHeader({
    required this.step,
    required this.total,
    required this.title,
  });

  final int step;
  final int total;
  final String title;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(
      GaarsiSpacing.lg,
      GaarsiSpacing.lg,
      GaarsiSpacing.lg,
      0,
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            for (var i = 0; i < total; i++) ...[
              if (i > 0) const SizedBox(width: GaarsiSpacing.xs),
              Expanded(
                child: Container(
                  height: GaarsiSpacing.xs,
                  decoration: BoxDecoration(
                    color: i <= step
                        ? GaarsiColors.orange
                        : GaarsiColors.slate200,
                    borderRadius: BorderRadius.circular(GaarsiRadius.full),
                  ),
                ),
              ),
            ],
          ],
        ),
        const SizedBox(height: GaarsiSpacing.md),
        Text(
          context.l10n.stepOf(step + 1, total),
          key: const Key('step-label'),
          style: GaarsiTypography.caption.copyWith(
            color: GaarsiColors.slate600,
          ),
        ),
        Text(title, style: GaarsiTypography.h3),
      ],
    ),
  );
}

/// Step 1: choose one of the active companies.
class _CompanyStep extends ConsumerWidget {
  const _CompanyStep({required this.missing, required this.onChosen});

  final bool missing;
  final VoidCallback onChosen;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final chosen = ref.watch(draftProvider.select((d) => d.company?.id));
    final companies = ref.watch(availableCompaniesProvider);
    return switch (companies) {
      AsyncValue(isLoading: true, hasValue: false) => Padding(
        key: const Key('companies-loading'),
        padding: const EdgeInsets.symmetric(vertical: GaarsiSpacing.xxl),
        child: Column(
          children: [
            const CircularProgressIndicator(),
            const SizedBox(height: GaarsiSpacing.md),
            Text(l10n.companiesLoading),
          ],
        ),
      ),
      AsyncError(:final error) => ListMessage(
        key: const Key('companies-error'),
        icon: LucideIcons.cloudOff,
        iconColor: GaarsiColors.errorText,
        title: l10n.companiesLoadFailed,
        body: messageFor(l10n, error),
        action: GaarsiButton(
          key: const Key('companies-retry'),
          label: l10n.tryAgain,
          icon: LucideIcons.refreshCw,
          variant: GaarsiButtonVariant.secondary,
          expand: false,
          onPressed: () => ref.invalidate(availableCompaniesProvider),
        ),
      ),
      AsyncValue(:final value?) when value.isEmpty => ListMessage(
        key: const Key('companies-empty'),
        icon: LucideIcons.building2,
        title: l10n.noCompanies,
        body: l10n.noCompaniesBody,
      ),
      AsyncValue(:final value?) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final c in value) ...[
            _CompanyOption(
              key: Key('company-${c.id}'),
              company: c,
              selected: c.id == chosen,
              onTap: () {
                ref
                    .read(draftProvider.notifier)
                    .update((d) => d.copyWith(company: c));
                onChosen();
              },
            ),
            const SizedBox(height: GaarsiSpacing.sm),
          ],
          if (missing)
            Text(
              l10n.companyRequired,
              key: const Key('company-required'),
              style: GaarsiTypography.bodySmall.copyWith(
                color: GaarsiColors.errorText,
              ),
            ),
        ],
      ),
      _ => const SizedBox.shrink(),
    };
  }
}

class _CompanyOption extends StatelessWidget {
  const _CompanyOption({
    super.key,
    required this.company,
    required this.selected,
    required this.onTap,
  });

  final AvailableCompany company;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    selected: selected,
    inMutuallyExclusiveGroup: true,
    child: DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(GaarsiRadius.lg),
        border: Border.all(
          color: selected ? GaarsiColors.navy : GaarsiColors.slate200,
          width: selected ? 2 : 1,
        ),
      ),
      child: GaarsiCard(
        onTap: onTap,
        semanticLabel: company.name,
        child: Row(
          children: [
            Icon(
              selected ? LucideIcons.circleCheck : LucideIcons.circle,
              color: selected ? GaarsiColors.navy : GaarsiColors.slate500,
            ),
            const SizedBox(width: GaarsiSpacing.md),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(company.name, style: GaarsiTypography.h4),
                  if (company.area case final area?)
                    Text(
                      area,
                      style: GaarsiTypography.bodySmall.copyWith(
                        color: GaarsiColors.slate600,
                      ),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    ),
  );
}

/// Step 2: pickup and destination.
class _PlacesStep extends ConsumerWidget {
  const _PlacesStep({required this.form});

  final GlobalKey<FormState> form;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final draft = ref.watch(draftProvider);
    final update = ref.read(draftProvider.notifier).update;
    return Form(
      key: form,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          PlaceSection(
            id: 'pickup',
            title: l10n.pickup,
            value: draft.pickup,
            other: draft.dropoff,
            onChanged: (p) => update((d) => d.copyWith(pickup: p)),
          ),
          const SizedBox(height: GaarsiSpacing.xl),
          PlaceSection(
            id: 'dropoff',
            title: l10n.destination,
            value: draft.dropoff,
            other: draft.pickup,
            onChanged: (p) => update((d) => d.copyWith(dropoff: p)),
          ),
        ],
      ),
    );
  }
}

/// Step 3: recipient and parcel.
class _ParcelStep extends ConsumerStatefulWidget {
  const _ParcelStep({required this.form});

  final GlobalKey<FormState> form;

  @override
  ConsumerState<_ParcelStep> createState() => _ParcelStepState();
}

class _ParcelStepState extends ConsumerState<_ParcelStep> {
  late final DeliveryDraft _start = ref.read(draftProvider);
  late final _name = TextEditingController(text: _start.recipientName);
  late final _phone = TextEditingController(text: _start.recipientPhone);
  late final _parcel = TextEditingController(text: _start.parcelDescription);
  late final _notes = TextEditingController(text: _start.notes);

  @override
  void dispose() {
    for (final c in [_name, _phone, _parcel, _notes]) {
      c.dispose();
    }
    super.dispose();
  }

  void _set(DeliveryDraft Function(DeliveryDraft) change) =>
      ref.read(draftProvider.notifier).update(change);

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final size = ref.watch(draftProvider.select((d) => d.size));
    FormFieldValidator<String> requiredMax(int max) => (v) {
      final t = (v ?? '').trim();
      if (t.isEmpty) return l10n.required;
      if (t.length > max) return l10n.tooLong(max);
      return null;
    };
    return Form(
      key: widget.form,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          GaarsiTextField(
            key: const Key('recipient-name'),
            label: l10n.recipientName,
            controller: _name,
            prefixIcon: LucideIcons.user,
            textInputAction: TextInputAction.next,
            validator: requiredMax(DraftRules.nameMax),
            onChanged: (v) => _set((d) => d.copyWith(recipientName: v)),
          ),
          const SizedBox(height: GaarsiSpacing.md),
          GaarsiTextField(
            key: const Key('recipient-phone'),
            label: l10n.recipientPhone,
            controller: _phone,
            prefixIcon: LucideIcons.phone,
            keyboardType: TextInputType.phone,
            textInputAction: TextInputAction.next,
            validator: (v) {
              final t = (v ?? '').trim();
              if (t.isEmpty) return l10n.required;
              return DraftRules.validPhone(t) ? null : l10n.phoneInvalid;
            },
            onChanged: (v) => _set((d) => d.copyWith(recipientPhone: v)),
          ),
          const SizedBox(height: GaarsiSpacing.md),
          GaarsiTextField(
            key: const Key('parcel-description'),
            label: l10n.parcelDescription,
            hintText: l10n.parcelHint,
            controller: _parcel,
            prefixIcon: LucideIcons.package,
            maxLines: 2,
            maxLength: DraftRules.parcelMax,
            validator: requiredMax(DraftRules.parcelMax),
            onChanged: (v) => _set((d) => d.copyWith(parcelDescription: v)),
          ),
          const SizedBox(height: GaarsiSpacing.md),
          Text(l10n.parcelSize, style: GaarsiTypography.h4),
          const SizedBox(height: GaarsiSpacing.sm),
          FormField<ParcelSize>(
            key: const Key('parcel-size'),
            initialValue: size,
            validator: (_) =>
                ref.read(draftProvider).size == null ? l10n.sizeRequired : null,
            builder: (field) => Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (final s in ParcelSize.values)
                  RadioListTileLike(
                    key: Key('size-${s.name}'),
                    title: sizeLabel(l10n, s),
                    subtitle: sizeHint(l10n, s),
                    selected: size == s,
                    onTap: () {
                      _set((d) => d.copyWith(size: s));
                      field.didChange(s);
                    },
                  ),
                if (field.errorText case final error?)
                  Padding(
                    padding: const EdgeInsets.only(top: GaarsiSpacing.xs),
                    child: Text(
                      error,
                      key: const Key('size-required'),
                      style: GaarsiTypography.bodySmall.copyWith(
                        color: GaarsiColors.errorText,
                      ),
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(height: GaarsiSpacing.lg),
          GaarsiTextField(
            key: const Key('delivery-notes'),
            label: l10n.notesLabel,
            controller: _notes,
            maxLines: 3,
            maxLength: DraftRules.notesMax,
            keyboardType: TextInputType.multiline,
            textInputAction: TextInputAction.newline,
            validator: (v) => (v ?? '').trim().length > DraftRules.notesMax
                ? l10n.tooLong(DraftRules.notesMax)
                : null,
            onChanged: (v) => _set((d) => d.copyWith(notes: v)),
          ),
        ],
      ),
    );
  }
}

String sizeLabel(AppLocalizations l10n, ParcelSize s) => switch (s) {
  ParcelSize.small => l10n.sizeSmall,
  ParcelSize.medium => l10n.sizeMedium,
  ParcelSize.large => l10n.sizeLarge,
};

String sizeHint(AppLocalizations l10n, ParcelSize s) => switch (s) {
  ParcelSize.small => l10n.sizeSmallHint,
  ParcelSize.medium => l10n.sizeMediumHint,
  ParcelSize.large => l10n.sizeLargeHint,
};

/// A single-choice row: radio-style icon, title and hint, at least 48 dp tall.
class RadioListTileLike extends StatelessWidget {
  const RadioListTileLike({
    super.key,
    required this.title,
    required this.subtitle,
    required this.selected,
    required this.onTap,
  });

  final String title;
  final String subtitle;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    selected: selected,
    inMutuallyExclusiveGroup: true,
    button: true,
    child: InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(GaarsiRadius.md),
      child: ConstrainedBox(
        constraints: const BoxConstraints(
          minHeight: GaarsiSizes.minTouchTarget,
        ),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: GaarsiSpacing.sm),
          child: Row(
            children: [
              Icon(
                selected ? LucideIcons.circleDot : LucideIcons.circle,
                color: selected ? GaarsiColors.navy : GaarsiColors.slate500,
              ),
              const SizedBox(width: GaarsiSpacing.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title, style: GaarsiTypography.bodyMedium),
                    Text(
                      subtitle,
                      style: GaarsiTypography.caption.copyWith(
                        color: GaarsiColors.slate600,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    ),
  );
}
