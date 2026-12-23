import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/design/design_system.dart';
import '../../../core/l10n/l10n.dart';
import '../../auth/presentation/widgets/auth_form.dart' show messageFor;
import '../../deliveries/presentation/delivery_list.dart' show ListMessage;
import '../application/new_delivery_controller.dart';
import '../domain/delivery_draft.dart';
import 'map_picker_screen.dart';

/// One end of the delivery (pickup or destination): a pin from the map or a saved place,
/// and/or a landmark description. [id] prefixes the widget keys ("pickup", "dropoff").
class PlaceSection extends ConsumerStatefulWidget {
  const PlaceSection({
    super.key,
    required this.id,
    required this.title,
    required this.value,
    required this.onChanged,
    this.other,
  });

  final String id;
  final String title;
  final PlaceChoice value;
  final ValueChanged<PlaceChoice> onChanged;

  /// The other end, to refuse the same pin twice.
  final PlaceChoice? other;

  @override
  ConsumerState<PlaceSection> createState() => _PlaceSectionState();
}

class _PlaceSectionState extends ConsumerState<PlaceSection> {
  late final _landmark = TextEditingController(text: widget.value.landmark);

  @override
  void dispose() {
    _landmark.dispose();
    super.dispose();
  }

  /// Applies [choice]; a saved place can fill in the landmark, so show it in the field.
  void _choose(PlaceChoice choice) {
    widget.onChanged(choice);
    if (_landmark.text != choice.landmark) _landmark.text = choice.landmark;
  }

  Future<void> _pickOnMap() async {
    final point = await Navigator.of(context).push<LatLng>(
      MaterialPageRoute(
        builder: (_) =>
            MapPickerScreen(title: widget.title, initial: widget.value.point),
      ),
    );
    if (point != null) widget.onChanged(widget.value.withPin(point));
  }

  Future<void> _chooseSaved() async {
    final place = await showModalBottomSheet<SavedPlace>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      builder: (_) => const SavedPlacesSheet(),
    );
    if (place != null) _choose(widget.value.withSaved(place));
  }

  Future<void> _savePlace() async {
    final l10n = context.l10n;
    final messenger = ScaffoldMessenger.of(context);
    final point = widget.value.point;
    if (point == null) return;
    final label = await showDialog<String>(
      context: context,
      builder: (_) => const PlaceLabelDialog(),
    );
    if (label == null) return;
    try {
      final landmark = widget.value.landmark.trim();
      final saved = await ref
          .read(savedPlacesProvider.notifier)
          .save(
            label: label,
            point: point,
            landmark: landmark.isEmpty ? null : landmark,
          );
      _choose(widget.value.withSaved(saved));
      messenger.showSnackBar(
        SnackBar(content: Text(l10n.placeSaved(saved.label))),
      );
    } catch (e) {
      messenger.showSnackBar(
        SnackBar(
          key: const Key('place-save-error'),
          content: Text(l10n.placeSaveFailed(messageFor(l10n, e))),
        ),
      );
    }
  }

  String? _validate(String? text) {
    final l10n = context.l10n;
    final landmark = (text ?? '').trim();
    final value = widget.value;
    if (!value.hasPin) return l10n.placePinRequired;
    if (landmark.isNotEmpty && landmark.length < DraftRules.landmarkMin) {
      return l10n.landmarkTooShort;
    }
    final other = widget.other?.point;
    if (value.point != null && other != null && value.point == other) {
      return l10n.samePlace;
    }
    return null;
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final value = widget.value;
    final id = widget.id;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(widget.title, style: GaarsiTypography.h4),
        const SizedBox(height: GaarsiSpacing.sm),
        if (value.point case final point?)
          _ChosenPin(
            key: Key('$id-pin'),
            label: value.savedPlace?.label ?? l10n.pinOnMap,
            point: point,
            onRemove: () => widget.onChanged(value.withoutPin()),
            removeKey: Key('$id-clear-pin'),
          ),
        Wrap(
          spacing: GaarsiSpacing.sm,
          runSpacing: GaarsiSpacing.sm,
          children: [
            GaarsiButton(
              key: Key('$id-map'),
              label: l10n.pickOnMap,
              icon: LucideIcons.map,
              variant: GaarsiButtonVariant.secondary,
              expand: false,
              onPressed: _pickOnMap,
            ),
            GaarsiButton(
              key: Key('$id-saved'),
              label: l10n.savedPlaces,
              icon: LucideIcons.bookmark,
              variant: GaarsiButtonVariant.secondary,
              expand: false,
              onPressed: _chooseSaved,
            ),
            if (value.hasPin && value.savedPlace == null)
              GaarsiButton(
                key: Key('$id-save-place'),
                label: l10n.saveThisPlace,
                icon: LucideIcons.bookmarkPlus,
                variant: GaarsiButtonVariant.tertiary,
                expand: false,
                onPressed: _savePlace,
              ),
          ],
        ),
        const SizedBox(height: GaarsiSpacing.md),
        GaarsiTextField(
          key: Key('$id-landmark'),
          label: l10n.landmarkLabel,
          hintText: l10n.landmarkHint,
          controller: _landmark,
          maxLines: 3,
          maxLength: DraftRules.landmarkMax,
          textInputAction: TextInputAction.newline,
          keyboardType: TextInputType.multiline,
          validator: _validate,
          onChanged: (text) => widget.onChanged(value.withLandmark(text)),
        ),
      ],
    );
  }
}

class _ChosenPin extends StatelessWidget {
  const _ChosenPin({
    super.key,
    required this.label,
    required this.point,
    required this.onRemove,
    required this.removeKey,
  });

  final String label;
  final LatLng point;
  final VoidCallback onRemove;
  final Key removeKey;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: GaarsiSpacing.sm),
    child: DecoratedBox(
      decoration: BoxDecoration(
        color: GaarsiColors.navySurface,
        borderRadius: BorderRadius.circular(GaarsiRadius.md),
      ),
      child: Padding(
        padding: const EdgeInsets.only(left: GaarsiSpacing.md),
        child: Row(
          children: [
            const Icon(LucideIcons.mapPin, color: GaarsiColors.navy),
            const SizedBox(width: GaarsiSpacing.sm),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    label,
                    style: GaarsiTypography.bodyMedium.copyWith(
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  Text(
                    formatPoint(point),
                    style: GaarsiTypography.caption.copyWith(
                      color: GaarsiColors.slate600,
                    ),
                  ),
                ],
              ),
            ),
            IconButton(
              key: removeKey,
              tooltip: context.l10n.removePin,
              icon: const Icon(LucideIcons.x),
              onPressed: onRemove,
            ),
          ],
        ),
      ),
    ),
  );
}

/// The customer's saved places; pops with the one they tap.
class SavedPlacesSheet extends ConsumerWidget {
  const SavedPlacesSheet({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final places = ref.watch(savedPlacesProvider);
    final Widget body = switch (places) {
      AsyncValue(isLoading: true, hasValue: false) => const Padding(
        key: Key('saved-places-loading'),
        padding: EdgeInsets.all(GaarsiSpacing.xxl),
        child: Center(child: CircularProgressIndicator()),
      ),
      AsyncError(:final error) => ListMessage(
        key: const Key('saved-places-error'),
        icon: LucideIcons.cloudOff,
        iconColor: GaarsiColors.errorText,
        title: l10n.savedPlacesFailed,
        body: messageFor(l10n, error),
        action: GaarsiButton(
          key: const Key('saved-places-retry'),
          label: l10n.tryAgain,
          icon: LucideIcons.refreshCw,
          variant: GaarsiButtonVariant.secondary,
          expand: false,
          onPressed: () => ref.invalidate(savedPlacesProvider),
        ),
      ),
      AsyncValue(:final value?) when value.isEmpty => ListMessage(
        key: const Key('saved-places-empty'),
        icon: LucideIcons.bookmark,
        title: l10n.noSavedPlaces,
        body: l10n.noSavedPlacesBody,
      ),
      AsyncValue(:final value?) => Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          for (final p in value)
            ListTile(
              key: Key('saved-place-${p.id}'),
              leading: const Icon(LucideIcons.mapPin),
              title: Text(p.label),
              subtitle: (p.landmark ?? p.addressText) == null
                  ? null
                  : Text(p.landmark ?? p.addressText!),
              onTap: () => Navigator.of(context).pop(p),
            ),
        ],
      ),
      _ => const SizedBox.shrink(),
    };
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.only(bottom: GaarsiSpacing.lg),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: GaarsiSpacing.lg),
              child: Text(l10n.savedPlaces, style: GaarsiTypography.h4),
            ),
            body,
          ],
        ),
      ),
    );
  }
}

/// Asks for the saved place's name ("Home", "Shop"); pops with it.
class PlaceLabelDialog extends StatefulWidget {
  const PlaceLabelDialog({super.key});

  @override
  State<PlaceLabelDialog> createState() => _PlaceLabelDialogState();
}

class _PlaceLabelDialogState extends State<PlaceLabelDialog> {
  final _form = GlobalKey<FormState>();
  final _label = TextEditingController();

  @override
  void dispose() {
    _label.dispose();
    super.dispose();
  }

  void _submit() {
    if (_form.currentState!.validate()) {
      Navigator.of(context).pop(_label.text.trim());
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return AlertDialog(
      title: Text(l10n.saveThisPlace),
      content: Form(
        key: _form,
        child: GaarsiTextField(
          key: const Key('place-label'),
          label: l10n.placeLabel,
          hintText: l10n.placeLabelHint,
          controller: _label,
          maxLength: DraftRules.placeLabelMax,
          textInputAction: TextInputAction.done,
          onSubmitted: (_) => _submit(),
          validator: (v) => (v ?? '').trim().isEmpty ? l10n.required : null,
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text(l10n.cancel),
        ),
        TextButton(
          key: const Key('place-label-save'),
          onPressed: _submit,
          child: Text(l10n.save),
        ),
      ],
    );
  }
}
