#!/bin/sh
# Builds HerdrCalendar.app next to this script. The ad-hoc signature names the app by
# its bundle id rather than by its hash, so macOS keeps the calendar access it granted
# across rebuilds instead of asking again.
set -eu
cd "$(dirname "$0")"
app="build/HerdrCalendar.app"
rm -rf build
mkdir -p "$app/Contents/MacOS"
cp Info.plist "$app/Contents/Info.plist"
# The deployment target matches Info.plist's LSMinimumSystemVersion: swiftc's default can name a
# macOS newer than the one running, and macOS then refuses to open the app (error -10825).
swiftc -O -target "$(uname -m)-apple-macos14.0" -o "$app/Contents/MacOS/herdr-calendar" main.swift
codesign --force --sign - --requirements '=designated => identifier "local.herdr-calendar"' "$app"
echo "built $(pwd)/$app"
