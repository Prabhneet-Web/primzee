import 'package:flutter/material.dart';

import 'package:primzee/presentation/account/controller/list_controller.dart';
import 'package:primzee/widgets/bottom_bar.dart';
import 'package:primzee/widgets/empty_state.dart';
import 'package:primzee/widgets/load_failed.dart';
import 'package:primzee/widgets/page_scaffold.dart';
import 'package:primzee/widgets/skeleton_rows.dart';

/// An account page: its title, then its rows (or loading, a retry, or an empty state with a way on),
/// and an optional button pinned at the bottom ("Add address").
class AccountPage extends StatelessWidget {
  const AccountPage({
    super.key,
    required this.title,
    required this.list,
    required this.row,
    this.intro,
    this.emptyIcon,
    this.emptyTitle = '',
    this.emptyText,
    this.emptyAction,
    this.action,
    this.thumb = false,
  });

  final String title;

  /// A line under the title once there are rows (an empty page says it itself).
  final String? intro;
  final String? emptyText;
  final String emptyTitle;
  final ListController list;
  final Widget Function(Map<String, dynamic> item) row;

  final IconData? emptyIcon;

  /// The way on from an empty page without an [action] of its own.
  final Widget? emptyAction;
  final Widget? action;

  /// The rows have a picture: so has what shows while they load.
  final bool thumb;

  @override
  Widget build(BuildContext context) => PageScaffold(
    title: title,
    note: () => list.items.isEmpty ? '' : intro ?? '',
    onRefresh: list.load,
    bottom: action == null ? null : BottomBar(child: action!),
    body: () => [
      if (list.loading.value && list.items.isEmpty)
        SkeletonRows(thumb: thumb)
      else if (list.failed.value)
        LoadFailed(onRetry: list.load)
      else if (list.items.isEmpty)
        EmptyState(icon: emptyIcon, title: emptyTitle, text: emptyText, action: emptyAction)
      else
        for (final item in list.items) row(item),
    ],
  );
}
