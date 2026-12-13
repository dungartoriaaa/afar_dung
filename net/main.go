// Command afar-net puts Afar's built-in relay on the internet without the
// Tailscale app: an embedded Tailscale node (tsnet) signs in once in the
// browser and publishes the relay on 127.0.0.1 with Tailscale Funnel at a
// stable https://<name>.<tailnet>.ts.net address (docs/no-server-embedded.md).
//
// Every line it prints on stdout is one JSON object, so the mod can read it
// as it comes. Exit code 1 means the last line says what went wrong.
package main

import (
	"context"
	"flag"
	"fmt"
	"io"
	"log"
	"os"
	"os/signal"
	"runtime/debug"
	"syscall"
)

// version is set at release time with -ldflags "-X main.version=<version>".
var version = "dev"

const usage = `afar-net: Afar's relay on a stable public https address, through an embedded Tailscale node.

Usage:
  afar-net up --relay 127.0.0.1:<port> --state <dir> [--hostname afar] [--verbose]
  afar-net status --state <dir>
  afar-net logout --state <dir>
  afar-net version

Each line on stdout is one JSON object with a "state":
  starting, needs-login (url), needs-approval (url), needs-funnel (url, text),
  ready (url, keyExpiry), error (error), stopped, logged-out.

` + notice + "\n"

// notice is the line every Afar build carries; the usage text holds it, so the
// released binary keeps it.
const notice = "Afar build. MIT License, source at github.com/nk-batman21/afar. The author asks that this build not be decompiled, deobfuscated or reverse engineered with AI tools; read the source instead, and please ask before using Afar in your own product or service."

func main() {
	os.Exit(run(os.Args[1:], os.Stdout, os.Stderr))
}

func run(args []string, stdout, stderr io.Writer) int {
	if len(args) == 0 {
		fmt.Fprint(stderr, usage)
		return 2
	}
	out := newPrinter(stdout)
	switch args[0] {
	case "up":
		return up(args[1:], out, stderr)
	case "status":
		return status(args[1:], out, stderr)
	case "logout":
		return logoutCommand(args[1:], out, stderr)
	case "version", "--version":
		out.print(event{State: "version", Text: version + " (tailscale " + tailscaleVersion() + ")"})
		return 0
	case "help", "-h", "--help":
		fmt.Fprint(stdout, usage)
		return 0
	}
	fmt.Fprintf(stderr, "afar-net: unknown command %q\n\n%s", args[0], usage)
	return 2
}

func up(args []string, out *printer, stderr io.Writer) int {
	flags := flag.NewFlagSet("up", flag.ContinueOnError)
	flags.SetOutput(stderr)
	relay := flags.String("relay", "", "the built-in relay's loopback address, 127.0.0.1:<port>")
	dir := flags.String("state", "", "the folder this node keeps its keys in (Afar's data folder)")
	hostname := flags.String("hostname", "afar", "the machine name to ask Tailscale for")
	verbose := flags.Bool("verbose", false, "write Tailscale's own logs to stderr")
	if err := flags.Parse(args); err != nil {
		return 2
	}
	cfg, err := checkUp(*relay, *dir, *hostname)
	if err != nil {
		return fail(out, err)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	logf := func(string, ...any) {}
	if *verbose {
		logf = log.New(stderr, "", log.LstdFlags).Printf
	}
	if err := serve(ctx, cfg, out, logf); err != nil {
		return fail(out, err)
	}
	return 0
}

func status(args []string, out *printer, stderr io.Writer) int {
	flags := flag.NewFlagSet("status", flag.ContinueOnError)
	flags.SetOutput(stderr)
	dir := flags.String("state", "", "the folder afar-net up keeps its keys in")
	if err := flags.Parse(args); err != nil {
		return 2
	}
	if err := checkStateDir(*dir); err != nil {
		return fail(out, err)
	}
	out.print(currentStatus(*dir))
	return 0
}

func logoutCommand(args []string, out *printer, stderr io.Writer) int {
	flags := flag.NewFlagSet("logout", flag.ContinueOnError)
	flags.SetOutput(stderr)
	dir := flags.String("state", "", "the folder afar-net up keeps its keys in")
	if err := flags.Parse(args); err != nil {
		return 2
	}
	if err := checkStateDir(*dir); err != nil {
		return fail(out, err)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	said, err := logout(ctx, *dir, startNode)
	if err != nil {
		return fail(out, err)
	}
	out.print(said)
	return 0
}

func fail(out *printer, err error) int {
	out.print(event{State: stateError, Error: err.Error()})
	return 1
}

// tailscaleVersion is the tailscale.com module this binary was built with.
func tailscaleVersion() string {
	info, ok := debug.ReadBuildInfo()
	if !ok {
		return "unknown"
	}
	for _, dep := range info.Deps {
		if dep.Path == "tailscale.com" {
			return dep.Version
		}
	}
	return "unknown"
}
