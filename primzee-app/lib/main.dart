import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:get/get.dart';
import 'package:get_storage/get_storage.dart';

import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/cart_service.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/events.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/photo_points.dart';
import 'package:primzee/utils/scaling_utility.dart';
import 'package:primzee/widgets/feedback.dart';
import 'package:primzee/widgets/startup_error.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // A screen that breaks shows a short note instead of a grey box.
  if (kReleaseMode) ErrorWidget.builder = (details) => StartupError(details: details);
  // The fonts' licences (SIL Open Font License; MIT for the Phosphor icons) ship with them, listed with the others.
  LicenseRegistry.addLicense(() async* {
    for (final (name, file) in [
      ('Playfair Display', 'playfairdisplay'),
      ('Manrope', 'manrope'),
      ('Amiri', 'amiri'),
      ('Almarai', 'almarai'),
    ]) {
      yield LicenseEntryWithLineBreaks([name], await rootBundle.loadString('assets/fonts/OFL-$file.txt'));
    }
    yield LicenseEntryWithLineBreaks(['Phosphor Icons'], await rootBundle.loadString('assets/fonts/MIT-phosphor.txt'));
  });
  try {
    await start();
    count('visit');
    runApp(const PrimzeeApp());
  } catch (e, s) {
    // Better a clear message than a blank screen. The words may not have loaded, so it says it in both languages.
    FlutterError.reportError(FlutterErrorDetails(exception: e, stack: s, library: 'startup'));
    runApp(
      const MaterialApp(
        home: Scaffold(
          body: Center(
            child: Padding(
              padding: EdgeInsets.all(AppSpace.xxl),
              child: Text(
                'PRIMZEE couldn’t start. Close it and open it again.\n\n'
                'تعذّر تشغيل PRIMZEE. أغلقي التطبيق وافتحيه مرة أخرى.',
                textAlign: TextAlign.center,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Order matters: later services read earlier ones. Tests call this with a fake API client.
Future<void> start({ApiService? api}) async {
  await GetStorage.init();
  SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp]);
  Get.put(ScalingUtility(), permanent: true);
  await PhotoPoints.load();
  await Get.putAsync(() => (api ?? ApiService()).init(), permanent: true);
  await Get.putAsync(() => WordsService().init(), permanent: true);
  // Before the first screen: an out-of-date build opens on the Update screen.
  await Get.putAsync(() => ConfigService().init(), permanent: true);
  await Get.putAsync(() => AuthService().init(), permanent: true);
  await Get.putAsync(() => ShopService().init(), permanent: true);
  await Get.putAsync(() => CartService().init(), permanent: true);
}

class PrimzeeApp extends StatelessWidget {
  const PrimzeeApp({super.key});

  @override
  Widget build(BuildContext context) {
    // Size first: the theme's type scale reads the scaler.
    scale.setCurrentDeviceSize(context);
    return Obx(
      () => GetMaterialApp(
        title: 'PRIMZEE',
        debugShowCheckedModeBanner: false,
        scaffoldMessengerKey: rootMessengerKey,
        theme: AppTheme.day(arabic: WordsService.to.isArabic),
        darkTheme: AppTheme.night(arabic: WordsService.to.isArabic),
        themeMode: AppTheme.mode,
        // Arabic turns the whole app right to left.
        locale: WordsService.to.locale.value,
        supportedLocales: const [Locale('en'), Locale('ar')],
        localizationsDelegates: GlobalMaterialLocalizations.delegates,
        initialRoute: ConfigService.to.updateRequired
            ? AppRoutes.update
            : ConfigService.to.welcome.isNotEmpty
            ? AppRoutes.welcome
            : AppRoutes.home,
        getPages: AppRoutes.pages,
        defaultTransition: Transition.native,
        builder: (context, child) {
          final mq = MediaQuery.of(context);
          return MediaQuery(
            data: mq.copyWith(textScaler: ScalingUtility.soften(mq.textScaler)),
            child: child ?? const SizedBox.shrink(),
          );
        },
      ),
    );
  }
}
