import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../l10n/l10n.dart';
import '../tokens.dart';

/// A labelled text field with helper and error text. Password fields get a show/hide button.
class GaarsiTextField extends StatefulWidget {
  const GaarsiTextField({
    super.key,
    required this.label,
    this.controller,
    this.helperText,
    this.prefixIcon,
    this.keyboardType,
    this.textInputAction,
    this.password = false,
    this.validator,
    this.onSubmitted,
    this.autofillHints,
    this.enabled = true,
    this.hintText,
    this.maxLines = 1,
    this.maxLength,
    this.onChanged,
  });

  final String label;
  final TextEditingController? controller;
  final String? helperText;
  final IconData? prefixIcon;
  final TextInputType? keyboardType;
  final TextInputAction? textInputAction;
  final bool password;
  final FormFieldValidator<String>? validator;
  final ValueChanged<String>? onSubmitted;
  final Iterable<String>? autofillHints;
  final bool enabled;

  /// Example text shown inside the empty field.
  final String? hintText;

  /// More than 1 for a multi-line field (never for passwords).
  final int maxLines;

  /// Shows a character counter and stops typing at the limit.
  final int? maxLength;
  final ValueChanged<String>? onChanged;

  @override
  State<GaarsiTextField> createState() => _GaarsiTextFieldState();
}

class _GaarsiTextFieldState extends State<GaarsiTextField> {
  bool _hidden = true;

  @override
  Widget build(BuildContext context) {
    return TextFormField(
      controller: widget.controller,
      enabled: widget.enabled,
      keyboardType: widget.password
          ? TextInputType.visiblePassword
          : widget.keyboardType,
      textInputAction: widget.textInputAction,
      obscureText: widget.password && _hidden,
      autocorrect: !widget.password,
      enableSuggestions: !widget.password,
      autofillHints: widget.autofillHints,
      validator: widget.validator,
      onFieldSubmitted: widget.onSubmitted,
      onChanged: widget.onChanged,
      maxLines: widget.password ? 1 : widget.maxLines,
      minLines: 1,
      maxLength: widget.maxLength,
      decoration: InputDecoration(
        labelText: widget.label,
        hintText: widget.hintText,
        hintMaxLines: 2,
        helperText: widget.helperText,
        helperMaxLines: 2,
        errorMaxLines: 2,
        prefixIcon: widget.prefixIcon == null
            ? null
            : Icon(widget.prefixIcon, size: GaarsiSizes.iconMedium),
        suffixIcon: widget.password
            ? IconButton(
                tooltip: _hidden
                    ? context.l10n.showPassword
                    : context.l10n.hidePassword,
                icon: Icon(
                  _hidden ? LucideIcons.eye : LucideIcons.eyeOff,
                  size: GaarsiSizes.iconMedium,
                ),
                onPressed: () => setState(() => _hidden = !_hidden),
              )
            : null,
      ),
    );
  }
}
