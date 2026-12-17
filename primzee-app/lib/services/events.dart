import 'dart:async';

import 'package:primzee/services/api_service.dart';

/// The same anonymous daily counts as the website (`POST /store/events`), so Admin › Analytics counts app traffic
/// too: "visit" (the app opened), "product_view", "checkout", "tryon_open". Nothing about the shopper is sent.
void count(String event, [String productSlug = '']) => unawaited(
  ApiService.to
      // The API takes a product only with product_view; an empty one is refused.
      .post('/api/v1/store/events', {'event': event, if (productSlug.isNotEmpty) 'product_slug': productSlug})
      .then<void>((_) {}, onError: (_) {}), // a lost count never bothers the shopper
);
