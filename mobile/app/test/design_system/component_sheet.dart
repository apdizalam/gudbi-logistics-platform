import 'package:gaarsi/core/design/design_system.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

/// Every component in its common states (also used by the golden test).
class ComponentSheet extends StatelessWidget {
  const ComponentSheet({super.key});

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const GaarsiWordmark(),
          const SizedBox(height: GaarsiSpacing.lg),
          GaarsiButton(label: 'Create delivery', onPressed: () {}),
          const SizedBox(height: GaarsiSpacing.sm),
          GaarsiButton(
            label: 'Track parcel',
            icon: LucideIcons.mapPin,
            variant: GaarsiButtonVariant.secondary,
            onPressed: () {},
          ),
          const SizedBox(height: GaarsiSpacing.sm),
          Row(
            children: [
              Expanded(
                child: GaarsiButton(
                  label: 'Details',
                  variant: GaarsiButtonVariant.tertiary,
                  onPressed: () {},
                ),
              ),
              const SizedBox(width: GaarsiSpacing.sm),
              Expanded(
                child: GaarsiButton(
                  label: 'Cancel',
                  variant: GaarsiButtonVariant.danger,
                  onPressed: () {},
                ),
              ),
            ],
          ),
          const SizedBox(height: GaarsiSpacing.sm),
          GaarsiButton(label: 'Saving', loading: true, onPressed: () {}),
          const SizedBox(height: GaarsiSpacing.lg),
          const GaarsiTextField(
            label: 'Phone number',
            helperText: 'Start with +252',
            prefixIcon: LucideIcons.phone,
          ),
          const SizedBox(height: GaarsiSpacing.sm),
          const GaarsiTextField(label: 'Password', password: true),
          const SizedBox(height: GaarsiSpacing.lg),
          GaarsiCard(
            onTap: () {},
            semanticLabel: 'Delivery GAR-1042',
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('GAR-1042', style: GaarsiTypography.codeText),
                      const SizedBox(height: GaarsiSpacing.xs),
                      Text(
                        'To Hargeisa Road',
                        style: GaarsiTypography.bodyMedium,
                      ),
                    ],
                  ),
                ),
                const StatusPill(DeliveryStatus.inTransit),
              ],
            ),
          ),
          const SizedBox(height: GaarsiSpacing.lg),
          Wrap(
            spacing: GaarsiSpacing.sm,
            runSpacing: GaarsiSpacing.sm,
            children: [for (final s in DeliveryStatus.values) StatusPill(s)],
          ),
        ],
      ),
    );
  }
}
