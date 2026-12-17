#!/bin/sh
# make release: bump pubspec.yaml's version, run the checks, then commit, tag app-v<version> and push.
# The tag starts the Codemagic store builds (codemagic.yaml). Nothing changes if the checks fail.
set -e
current=$(grep '^version:' pubspec.yaml | sed 's/version: //')
name=${current%+*}
build=${current#*+}
major=$(echo "$name" | cut -d. -f1)
minor=$(echo "$name" | cut -d. -f2)
patch=$(echo "$name" | cut -d. -f3)
echo "  Current version: $current"
printf "  Change? [1] Major  [2] Minor  [3] Patch  [Enter] Build only: "
read -r kind
case "$kind" in
  1) name="$((major + 1)).0.0" ;;
  2) name="$major.$((minor + 1)).0" ;;
  3) name="$major.$minor.$((patch + 1))" ;;
esac
next="$name+$((build + 1))"
make check || { echo "  Fix the failures above; nothing was changed."; exit 1; }
sed -i '' "s/^version: .*/version: $next/" pubspec.yaml
echo "  New version: $next"
printf "  Commit, tag and push (starts the store builds)? [y/N]: "
read -r ship
if [ "$ship" = "y" ] || [ "$ship" = "Y" ]; then
  git add pubspec.yaml
  git commit -m "[release] app-v$next"
  git tag "app-v$next"
  git push origin HEAD --tags
fi
