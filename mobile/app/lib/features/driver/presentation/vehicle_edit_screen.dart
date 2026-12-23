import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/design/design_system.dart';
import '../../../core/l10n/l10n.dart';
import '../../auth/presentation/widgets/auth_form.dart';
import '../application/driver_profile.dart';
import '../domain/driver_profile.dart';

/// FR-DRV-02: the driver edits their vehicle type and plate. Pops `true` once saved.
class VehicleEditScreen extends ConsumerStatefulWidget {
  const VehicleEditScreen({super.key, required this.current});

  final DriverProfile current;

  @override
  ConsumerState<VehicleEditScreen> createState() => _VehicleEditScreenState();
}

class _VehicleEditScreenState extends ConsumerState<VehicleEditScreen> {
  final _form = GlobalKey<FormState>();
  late final _type = TextEditingController(text: widget.current.vehicleType);
  late final _plate = TextEditingController(
    text: widget.current.plateNumber ?? '',
  );
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _type.dispose();
    _plate.dispose();
    super.dispose();
  }

  String? _checkType(String? value) {
    final l10n = context.l10n;
    final text = (value ?? '').trim();
    if (text.isEmpty) return l10n.required;
    if (text.length < VehicleRules.typeMin) {
      return l10n.tooShort(VehicleRules.typeMin);
    }
    if (text.length > VehicleRules.typeMax) {
      return l10n.tooLong(VehicleRules.typeMax);
    }
    return null;
  }

  String? _checkPlate(String? value) {
    final l10n = context.l10n;
    final text = (value ?? '').trim();
    if (text.isEmpty) return null;
    if (text.length < VehicleRules.plateMin) {
      return l10n.tooShort(VehicleRules.plateMin);
    }
    if (text.length > VehicleRules.plateMax) {
      return l10n.tooLong(VehicleRules.plateMax);
    }
    return null;
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref
          .read(driverProfileProvider.notifier)
          .saveVehicle(_type.text, _plate.text);
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) setState(() => _error = messageFor(context.l10n, e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Scaffold(
      key: const Key('vehicle-edit-screen'),
      appBar: AppBar(title: Text(l10n.editVehicle)),
      body: Form(
        key: _form,
        child: ListView(
          padding: const EdgeInsets.all(GaarsiSpacing.xl),
          children: [
            GaarsiTextField(
              key: const Key('vehicle-type-field'),
              controller: _type,
              label: l10n.vehicleTypeLabel,
              hintText: l10n.vehicleTypeHint,
              prefixIcon: LucideIcons.bike,
              textInputAction: TextInputAction.next,
              validator: _checkType,
            ),
            const SizedBox(height: GaarsiSpacing.lg),
            GaarsiTextField(
              key: const Key('vehicle-plate-field'),
              controller: _plate,
              label: l10n.plateLabel,
              helperText: l10n.plateHint,
              prefixIcon: LucideIcons.rectangleHorizontal,
              textInputAction: TextInputAction.done,
              validator: _checkPlate,
              onSubmitted: (_) => _save(),
            ),
            const SizedBox(height: GaarsiSpacing.xl),
            FormErrorText(_error),
            GaarsiButton(
              key: const Key('vehicle-save'),
              label: l10n.save,
              icon: LucideIcons.check,
              loading: _busy,
              onPressed: _save,
            ),
          ],
        ),
      ),
    );
  }
}
