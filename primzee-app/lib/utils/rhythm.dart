/// How many products a shop list shows before "Show more", as the website's.
const shopPage = 24;

/// Which cards of a page are large (two columns wide) in a list of [columns], as the website's rhythm.ts: about one in
/// eight, a row or more apart, at the end of one row and the start of the next one's; as many as it takes for every row
/// to be full.
Set<int> largeCards(int n, int columns) {
  if (n == 1) return {}; // the only one is an ordinary card
  var large = n ~/ 8;
  while ((n + large) % columns != 0) {
    large++;
  }
  final rows = (n + large) ~/ columns, at = <int>{};
  var i = 0, start = false;
  for (var row = 0; row < rows; row++) {
    final here = (row + 1) * large ~/ rows - row * large ~/ rows, small = columns - 2 * here;
    for (var k = 0; k < here; k++) {
      at.add(i + (start ? 0 : small) + k);
    }
    if (here > 0) start = !start;
    i += here + small;
  }
  return at;
}

/// The list in rows, each product by its place in it. [large]: with the large cards, page by page, so what's on the
/// screen stays put when more arrives.
List<List<({int at, bool large})>> rowsOf(int count, int columns, {bool large = false}) {
  final rows = <List<({int at, bool large})>>[];
  for (var page = 0; page < count; page += shopPage) {
    final n = count - page < shopPage ? count - page : shopPage;
    final wide = large ? largeCards(n, columns) : const <int>{};
    var room = 0;
    for (var i = 0; i < n; i++) {
      final here = wide.contains(i), takes = here ? 2 : 1;
      if (room < takes) {
        rows.add([]);
        room = columns;
      }
      rows.last.add((at: page + i, large: here));
      room -= takes;
    }
  }
  return rows;
}
