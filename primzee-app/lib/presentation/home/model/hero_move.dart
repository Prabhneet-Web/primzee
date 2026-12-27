/// How the opening goes from one look to the next.
enum HeroMove {
  none(0),

  /// The first one: the iris alone, then the whole eye.
  first(1050),

  /// Another shade, from the pupil outwards and on through the word.
  bloom(640),

  /// The camera draws back from the eye until the person wearing it is in view.
  pullBack(900),

  /// The next thing she wears: the frame first, then the person from there outwards.
  putOn(520);

  const HeroMove(this._ms);
  final int _ms;
  Duration get time => Duration(milliseconds: _ms);
}
