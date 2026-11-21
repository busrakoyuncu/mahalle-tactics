#!/bin/sh
# Double-click to play (opens Terminal, which keeps the game running; close it to stop).
cd "$(dirname "$0")" && exec /usr/bin/perl serve.pl
