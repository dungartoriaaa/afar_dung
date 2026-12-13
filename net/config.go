package main

import (
	"errors"
	"fmt"
	"net"
	"net/netip"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
)

// upConfig is what afar-net up runs with, checked.
type upConfig struct {
	relay    string // a loopback host:port
	dir      string // absolute
	hostname string
}

var hostnamePattern = regexp.MustCompile(`^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$`)

func checkUp(relay, dir, hostname string) (upConfig, error) {
	if err := checkRelay(relay); err != nil {
		return upConfig{}, err
	}
	if err := checkStateDir(dir); err != nil {
		return upConfig{}, err
	}
	if !hostnamePattern.MatchString(hostname) {
		return upConfig{}, fmt.Errorf("--hostname %q is not a machine name: use lowercase letters, digits and hyphens", hostname)
	}
	if err := makePrivateDir(dir); err != nil {
		return upConfig{}, err
	}
	return upConfig{relay: relay, dir: filepath.Clean(dir), hostname: hostname}, nil
}

// checkRelay accepts only a loopback IP and port: Funnel publishes whatever
// this forwards to, and it must never be another machine on the network.
func checkRelay(relay string) error {
	if relay == "" {
		return errors.New("--relay is required, such as --relay 127.0.0.1:8787")
	}
	host, port, err := net.SplitHostPort(relay)
	if err != nil {
		return fmt.Errorf("--relay %q is not host:port", relay)
	}
	addr, err := netip.ParseAddr(host)
	if err != nil || !addr.IsLoopback() {
		return fmt.Errorf("--relay %q must be on this computer only, such as 127.0.0.1:8787", relay)
	}
	if n, err := strconv.Atoi(port); err != nil || n < 1 || n > 65535 {
		return fmt.Errorf("--relay %q has no valid port", relay)
	}
	return nil
}

func checkStateDir(dir string) error {
	if dir == "" {
		return errors.New("--state is required: the folder in Afar's data folder that keeps this node's keys")
	}
	if !filepath.IsAbs(dir) {
		return fmt.Errorf("--state %q must be a full path", dir)
	}
	return nil
}

// makePrivateDir makes the state folder readable by this user only: it holds the node's private keys.
func makePrivateDir(dir string) error {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return fmt.Errorf("could not make the state folder: %w", err)
	}
	if runtime.GOOS == "windows" {
		return nil // The folder inherits the user profile's permissions.
	}
	if err := os.Chmod(dir, 0o700); err != nil {
		return fmt.Errorf("could not make the state folder private: %w", err)
	}
	return nil
}
