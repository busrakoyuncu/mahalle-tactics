#!/usr/bin/perl
# Plays Mahalle Tactics from this folder on a Mac (or Linux): serves the game in ./game at
# http://localhost:PORT and opens it in the browser. Browsers won't load the game's models and
# sounds from a file opened by double-click, so it needs this tiny local server. Only this
# computer can reach it; close the window to stop it. Uses nothing but Perl's own modules.
use strict;
use warnings;
use IO::Socket::INET;
use File::Basename qw(dirname);
use Cwd qw(abs_path);

my $root = abs_path(dirname(abs_path($0)) . "/game");
my %type = (
    html => "text/html; charset=utf-8", js => "text/javascript", css => "text/css",
    json => "application/json", glb => "model/gltf-binary", webp => "image/webp",
    jpg => "image/jpeg", png => "image/png", svg => "image/svg+xml", mp3 => "audio/mpeg",
    woff2 => "font/woff2", woff => "font/woff",
);

my ($server, $port);
for my $p (8123 .. 8140) {
    $server = IO::Socket::INET->new(LocalAddr => "127.0.0.1", LocalPort => $p, Listen => 32, ReuseAddr => 1);
    if ($server) { $port = $p; last }
}
die "Couldn't find a free port (8123-8140).\n" unless $server;

$| = 1; # say it's running straight away
my $url = "http://localhost:$port/";
print "\n  Mahalle Tactics is running: $url\n  Keep this window open while you play; close it to stop.\n\n";
system($^O eq "darwin" ? "open" : "xdg-open", $url) unless $ENV{NO_BROWSER}; # NO_BROWSER=1: for testing
$SIG{PIPE} = "IGNORE";

while (my $client = $server->accept) {
    my $request = <$client>;
    unless (defined $request) { close $client; next }
    while (my $line = <$client>) { last if $line =~ /^\r?\n$/ }
    my ($method, $path) = $request =~ m{^(GET|HEAD) (\S+)};
    $path //= "";
    $path =~ s/[?#].*//;
    $path =~ s/%([0-9A-Fa-f]{2})/chr(hex($1))/ge;
    $path = "/index.html" if $path eq "/";
    my $file = "$root$path";
    if ($method && $path !~ /\.\./ && -f $file && open(my $fh, "<:raw", $file)) {
        local $/;
        my $body = <$fh>;
        close $fh;
        my ($ext) = $file =~ /\.(\w+)$/;
        my $kind = $type{lc($ext // "")} // "application/octet-stream";
        print $client "HTTP/1.1 200 OK\r\nContent-Type: $kind\r\nContent-Length: " . length($body) . "\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n";
        print $client $body if $method eq "GET";
    } else {
        print $client "HTTP/1.1 404 Not Found\r\nContent-Type: text/plain\r\nContent-Length: 9\r\nConnection: close\r\n\r\nNot found";
    }
    close $client;
}
