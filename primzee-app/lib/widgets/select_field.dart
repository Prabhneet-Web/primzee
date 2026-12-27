import 'package:flutter/material.dart';

import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/labeled_field.dart';

/// What is chosen, in a field's box under its name; a tap opens the sheet to change it. The website's select.
class SelectField extends StatelessWidget {
  const SelectField({super.key, required this.label, required this.value, required this.onTap});

  final String label, value;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return LabeledField(
      label: label,
      child: Semantics(
        button: true,
        child: Material(
          color: c.field,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(AppRadius.field),
            side: BorderSide(color: c.line2),
          ),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: onTap,
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 48),
              child: Padding(
                padding: const EdgeInsetsDirectional.fromSTEB(
                  20,
                  6,
                  16,
                  6,
                ), // in line with the fields that are typed in
                child: Row(
                  spacing: 8,
                  children: [
                    // Wraps, never cut: the power is what she checks here.
                    Expanded(child: Text(value, style: context.text.bodyLarge.copyWith(height: 1.3))),
                    Icon(AppIcons.caretDown, size: 16, color: c.text),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
