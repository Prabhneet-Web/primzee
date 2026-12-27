import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_theme.dart';

/// A question before something final: the red buttons go ahead, each with its own answer, the outlined one keeps
/// things as they are (no answer). Open it with ask() or confirm().
class ConfirmDialog<T> extends StatelessWidget {
  const ConfirmDialog({super.key, required this.question, required this.choices, required this.keep, this.note = ''});

  final String question, note, keep;
  final List<(String, T)> choices;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Dialog(
      insetPadding: const EdgeInsets.all(16),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.panel)),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 420),
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 10,
            children: [
              Text(question, style: context.text.bodyLarge.copyWith(fontWeight: FontWeight.w500, height: 1.5)),
              if (note.isNotEmpty) Text(note, style: context.text.bodyMedium.copyWith(color: c.textSecondary)),
              const SizedBox.shrink(),
              for (final (label, answer) in choices)
                FilledButton(
                  onPressed: () => Get.back(result: answer),
                  style: FilledButton.styleFrom(backgroundColor: c.error),
                  child: Text(label, textAlign: TextAlign.center),
                ),
              OutlinedButton(
                onPressed: Get.back,
                child: Text(keep, textAlign: TextAlign.center),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
