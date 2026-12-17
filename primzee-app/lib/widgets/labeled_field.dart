import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_theme.dart';

/// A form field as the website draws it: the label in plain words above, the white box with a thin outline (a soft
/// plum ring while you type in it), then its help, or its problem in red with a mark (never colour alone),
/// announced as it appears.
class LabeledField extends StatelessWidget {
  const LabeledField({
    super.key,
    required this.label,
    required this.child,
    this.help,
    this.error,
    this.required = false,
  });

  /// Empty when a heading above already names the field.
  final String label;
  final Widget child;
  final String? help;
  final String? error;

  /// A plum star after the label, as the website marks the fields it needs.
  final bool required;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, problem = error != null && error!.isNotEmpty;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        // Read once, with the field: "City, text field, Doha" (R4-A-04).
        if (label.isNotEmpty)
          ExcludeSemantics(
            child: Padding(
              padding: const EdgeInsetsDirectional.only(start: 2, bottom: 8),
              child: Text.rich(
                TextSpan(
                  text: label,
                  children: [
                    if (required)
                      TextSpan(
                        text: ' *',
                        style: TextStyle(color: c.accent),
                      ),
                  ],
                ),
                style: context.text.titleSmall.copyWith(fontWeight: FontWeight.w600),
              ),
            ),
          ),
        ObxValue<RxBool>(
          (focused) => Focus(
            canRequestFocus: false,
            skipTraversal: true,
            onFocusChange: (on) => focused.value = on,
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 160),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(AppRadius.field),
                boxShadow: [
                  if (focused.value)
                    BoxShadow(color: (problem ? c.error : c.accent).withValues(alpha: .16), spreadRadius: 3),
                ],
              ),
              child: label.isEmpty
                  ? child
                  : MergeSemantics(
                      child: Semantics(label: label, child: child),
                    ),
            ),
          ),
          false.obs,
        ),
        if (problem)
          Padding(
            padding: const EdgeInsetsDirectional.only(start: 2, top: 7),
            child: Semantics(
              liveRegion: true,
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                spacing: 6,
                children: [
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Icon(AppIcons.warning, size: 15, color: c.error),
                  ),
                  Expanded(
                    child: Text(
                      error!,
                      style: context.text.bodySmall.copyWith(color: c.error, fontWeight: FontWeight.w500),
                    ),
                  ),
                ],
              ),
            ),
          )
        else if (help != null && help!.isNotEmpty)
          Padding(
            padding: const EdgeInsetsDirectional.only(start: 2, top: 7),
            child: Text(help!, style: context.text.bodySmall.copyWith(color: c.muted)),
          ),
      ],
    );
  }
}

/// The box's edge for a field with a problem (the words show under it, from [LabeledField]).
InputBorder? problemBorder(BuildContext context, String? error) => error == null || error.isEmpty
    ? null
    : OutlineInputBorder(
        borderRadius: BorderRadius.circular(AppRadius.field),
        borderSide: BorderSide(color: context.colors.error),
      );
