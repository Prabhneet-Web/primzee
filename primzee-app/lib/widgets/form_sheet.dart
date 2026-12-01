import 'package:flutter/material.dart';

import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';

/// A form in a bottom sheet: a Playfair title, the fields, the save button; it lifts above the keyboard.
class FormSheet extends StatelessWidget {
  const FormSheet({super.key, required this.title, required this.children});

  final String title;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => SafeArea(
    child: ConstrainedBox(
      constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * .88),
      child: ListView(
        shrinkWrap: true,
        padding: EdgeInsets.fromLTRB(AppSpace.screen, 0, AppSpace.screen, MediaQuery.viewInsetsOf(context).bottom + 24),
        children: [
          Text(title, style: context.text.headlineMedium),
          const SizedBox(height: 16),
          for (final child in children) Padding(padding: const EdgeInsets.only(bottom: 14), child: child),
        ],
      ),
    ),
  );
}
