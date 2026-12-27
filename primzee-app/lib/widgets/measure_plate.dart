import 'package:flutter/material.dart';

import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_theme.dart';

/// The light ground a frame or a lash is measured on: its photo multiplied into one flat colour, so by day it is the
/// drawing's own ground, and at night a dimmed plate no larger than the photo.
class MeasurePlate extends StatelessWidget {
  const MeasurePlate({super.key, required this.height, required this.photo, this.lines});

  final double height;
  final Widget photo;
  final Widget? lines;

  @override
  Widget build(BuildContext context) => ClipRRect(
    borderRadius: context.colors.isDay ? BorderRadius.zero : BorderRadius.circular(AppRadius.panel),
    child: SizedBox(
      height: height,
      child: Stack(
        fit: StackFit.expand,
        children: [
          ColorFiltered(
            colorFilter: ColorFilter.mode(context.colors.plate[1], BlendMode.modulate),
            child: ColoredBox(color: Colors.white, child: photo),
          ),
          ?lines,
        ],
      ),
    ),
  );
}
