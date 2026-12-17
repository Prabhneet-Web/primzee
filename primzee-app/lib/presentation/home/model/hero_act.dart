import 'package:primzee/presentation/product/model/product.dart';

/// One category's turn in the home hero, as the website's Act: its tab, the word in "Your eyes, in any {word}.", its
/// tag and words, its picture, how many it sells ("6 frames"), its products in the preview, and for any category
/// but Lenses its second button ("Choose your frame shape", null without a first filter row).
typedef HeroAct = ({
  String slug,
  String name,
  String word,
  String tag,
  String lede,
  int count,
  String things,
  String image,
  String alt,
  List<Product> products,
  bool lens,
  String? choose,
});
