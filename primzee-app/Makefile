# PRIMZEE shopper app. API_URL: the PRIMZEE API (default: the one on this Mac).
API_URL ?= http://localhost:8000

# The Android emulator reaches this Mac at 10.0.2.2, not localhost.
run:
	flutter run --dart-define=API_URL=$(API_URL)

run-android:
	flutter run --dart-define=API_URL=$(subst localhost,10.0.2.2,$(API_URL))

# A real phone on the same Wi-Fi reaches this Mac by its Bonjour name (the same on any network). Start the API
# with `runserver 0.0.0.0:8000` and this name in DJANGO_ALLOWED_HOSTS.
MAC_HOST ?= $(shell scutil --get LocalHostName).local
run-phone:
	flutter run --dart-define=API_URL=http://$(MAC_HOST):8000 --dart-define=SITE_URL=http://$(MAC_HOST):3000 --dart-define=VTO_URL=http://$(MAC_HOST):5180

# The shop's words (EN/AR) from primzee-web: one wording for the website and the app. With them, where the eyes, frames
# and lenses are in each catalogue photo.
words:
	cp ../primzee-web/src/app/\[lang\]/dictionaries/en.json assets/words/en.json
	cp ../primzee-web/src/app/\[lang\]/dictionaries/ar.json assets/words/ar.json
	cp ../primzee-web/src/lib/eyes.json assets/words/eyes.json
	cp ../primzee-web/src/components/pdp/measured.json assets/words/measured.json

check:
	dart format --set-exit-if-changed lib test
	flutter analyze
	flutter test

# Store builds by hand (Codemagic does the same from a tag, with its own values).
API_URL_PROD ?= https://api.primzee.com
SITE_URL_PROD ?= https://primzee.com
VTO_URL_PROD ?= https://tryon.primzee.com
DEFINES = --dart-define=API_URL=$(API_URL_PROD) --dart-define=SITE_URL=$(SITE_URL_PROD) --dart-define=VTO_URL=$(VTO_URL_PROD)

build-android:
	flutter build appbundle --release --obfuscate --split-debug-info=build/symbols $(DEFINES)

build-ios:
	flutter build ipa --release --obfuscate --split-debug-info=build/symbols $(DEFINES)

version:
	@grep '^version:' pubspec.yaml | sed 's/version: /Current version: /'

# Bumps the build number (and the version if asked), runs the checks, then commits and tags app-vX.Y.Z+N and
# pushes: Codemagic builds for Play closed testing and TestFlight.
release:
	@./tool/release.sh

.PHONY: run run-android run-phone words check build-android build-ios version release

# Photographs every main screen in the iOS Simulator against the test stack (API on :8001): build/shots/*.png.
SIM ?= booted
shots:
	flutter drive --driver=test_driver/integration_test.dart --target=integration_test/screens_test.dart \
		-d $(shell xcrun simctl list devices booted | grep -oE '[0-9A-F-]{36}' | head -1) --dart-define=API_URL=http://localhost:8001 \
		--dart-define=SHOT_ACCESS=$(SHOT_ACCESS) --dart-define=SHOT_REFRESH=$(SHOT_REFRESH) \
		--dart-define=SHOT_APPEARANCE=$(or $(SHOT_APPEARANCE),system)

# Every screen used as a shopper would (taps, typing, wrong input), against the test API; same session arguments as shots.
flows:
	flutter drive --driver=test_driver/integration_test.dart --target=integration_test/flows_test.dart \
		-d $(shell xcrun simctl list devices booted | grep -oE '[0-9A-F-]{36}' | head -1) --dart-define=API_URL=http://localhost:8001 \
		--dart-define=SHOT_ACCESS=$(SHOT_ACCESS) --dart-define=SHOT_REFRESH=$(SHOT_REFRESH)

.PHONY: shots flows
