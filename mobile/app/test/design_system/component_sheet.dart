import 'package:gudbi/core/design/design_system.dart';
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
          const GudbiWordmark(),
          const SizedBox(height: GudbiSpacing.lg),
          GudbiButton(label: 'Create delivery', onPressed: () {}),
          const SizedBox(height: GudbiSpacing.sm),
          GudbiButton(
            label: 'Track parcel',
            icon: LucideIcons.mapPin,
            variant: GudbiButtonVariant.secondary,
            onPressed: () {},
          ),
          const SizedBox(height: GudbiSpacing.sm),
          Row(
            children: [
              Expanded(
                child: GudbiButton(
                  label: 'Details',
                  variant: GudbiButtonVariant.tertiary,
                  onPressed: () {},
                ),
              ),
              const SizedBox(width: GudbiSpacing.sm),
              Expanded(
                child: GudbiButton(
                  label: 'Cancel',
                  variant: GudbiButtonVariant.danger,
                  onPressed: () {},
                ),
              ),
            ],
          ),
          const SizedBox(height: GudbiSpacing.sm),
          GudbiButton(label: 'Saving', loading: true, onPressed: () {}),
          const SizedBox(height: GudbiSpacing.lg),
          const GudbiTextField(
            label: 'Phone number',
            helperText: 'Start with +252',
            prefixIcon: LucideIcons.phone,
          ),
          const SizedBox(height: GudbiSpacing.sm),
          const GudbiTextField(label: 'Password', password: true),
          const SizedBox(height: GudbiSpacing.lg),
          GudbiCard(
            onTap: () {},
            semanticLabel: 'Delivery GAR-1042',
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('GAR-1042', style: GudbiTypography.codeText),
                      const SizedBox(height: GudbiSpacing.xs),
                      Text(
                        'To Hargeisa Road',
                        style: GudbiTypography.bodyMedium,
                      ),
                    ],
                  ),
                ),
                const StatusPill(DeliveryStatus.inTransit),
              ],
            ),
          ),
          const SizedBox(height: GudbiSpacing.lg),
          Wrap(
            spacing: GudbiSpacing.sm,
            runSpacing: GudbiSpacing.sm,
            children: [for (final s in DeliveryStatus.values) StatusPill(s)],
          ),
        ],
      ),
    );
  }
}
