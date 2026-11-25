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
swiftc -O -o "$app/Contents/MacOS/herdr-calendar" main.swift
codesign --force --sign - --requirements '=designated => identifier "local.herdr-calendar"' "$app"
echo "built $(pwd)/$app"
