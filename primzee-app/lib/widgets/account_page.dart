import 'package:flutter/material.dart';

import 'package:primzee/presentation/account/controller/list_controller.dart';
import 'package:primzee/widgets/bottom_bar.dart';
import 'package:primzee/widgets/empty_state.dart';
import 'package:primzee/widgets/load_failed.dart';
import 'package:primzee/widgets/page_scaffold.dart';

/// An account page: the eyebrow and title, then its rows (or loading, a retry, or an empty state with a way on),
/// and an optional button pinned at the bottom ("Add address").
class AccountPage extends StatelessWidget {
  const AccountPage({
    super.key,
    required this.title,
    required this.list,
    required this.row,
    this.eyebrow,
    this.intro,
    this.emptyTitle = '',
    this.emptyText,
    this.action,
    this.header,
    this.rows,
  });

  final String title;
  final String? eyebrow, intro, emptyText;
  final String emptyTitle;
  final ListController list;
  final Widget Function(Map<String, dynamic> item) row;

  /// All the rows together, when they share one card (a history); [row] then builds each.
  final Widget Function(List<Widget> rows)? rows;
  final Widget? action, header;

  @override
  Widget build(BuildContext context) => PageScaffold(
    title: title,
    eyebrow: eyebrow,
    intro: intro,
    onRefresh: list.load,
    bottom: action == null ? null : BottomBar(child: action!),
    body: () => [
      ?header,
      if (list.loading.value && list.items.isEmpty)
        const Padding(
          padding: EdgeInsets.all(40),
          child: Center(child: CircularProgressIndicator(strokeWidth: 1.5)),
        )
      else if (list.failed.value)
        LoadFailed(onRetry: list.load)
      else if (list.items.isEmpty)
        EmptyState(title: emptyTitle, text: emptyText)
      else if (rows != null)
        rows!([for (final item in list.items) row(item)])
      else
        for (final item in list.items) row(item),
    ],
  );
}
