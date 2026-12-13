package main

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"time"

	"tailscale.com/types/logger"
)

// logoutWait is how long Tailscale's control server has to hear the logout.
const logoutWait = 20 * time.Second

// What tsnet writes in its state folder, from tailscale.com v1.106.4 as
// afar-net links it: tailscaled.state (the node's keys) and the leftovers of
// its atomic writes, tailscaled.log.* (builds without ts_omit_logtail), the
// HTTPS certificates, profile-data (the network map cache) and tka-profiles
// (Tailnet Lock). Check these again when tailscale.com is upgraded. All else
// in the folder stays: the caller's files, and afar-net.lock.
const tsnetPrefix = "tailscaled."

var tsnetDirs = []string{"certs", "profile-data", "tka-profiles"}

// logout signs the node out of Tailscale, which expires its key there, and
// removes its keys here. When Tailscale cannot be reached the keys still go,
// and the machine is left for the person to remove in the admin console.
func logout(ctx context.Context, dir string, start startNodeFunc) (event, error) {
	if _, err := os.Stat(dir); errors.Is(err, fs.ErrNotExist) {
		return event{State: stateLoggedOut}, nil // No node was ever kept here.
	}
	release, err := lockStateDir(dir)
	if errors.Is(err, errLocked) {
		return event{}, fmt.Errorf("afar-net up runs with this state folder%s: stop it first", holder(dir))
	}
	if err != nil {
		return event{}, err
	}
	defer release()
	said := event{State: stateLoggedOut}
	if hasNodeState(dir) {
		if err := signOut(ctx, dir, start); err != nil {
			said.URL = adminMachines
			said.Error = "Tailscale was not told (" + err.Error() + "): remove the machine in the admin console"
		}
	}
	if err := removeNodeFiles(dir); err != nil {
		return event{}, err
	}
	return said, nil
}

func signOut(ctx context.Context, dir string, start startNodeFunc) error {
	n, err := start(dir, "afar", logger.Discard)
	if err != nil {
		return err
	}
	defer n.Close()
	waiting, cancel := context.WithTimeout(ctx, logoutWait)
	defer cancel()
	return n.Logout(waiting)
}

// isNodeFile reports whether a name at the top of the state folder is tsnet's or afar-net's record.
func isNodeFile(name string) bool {
	if strings.HasPrefix(name, tsnetPrefix) || name == recordFile || name == recordFile+".part" {
		return true
	}
	for _, d := range tsnetDirs {
		if name == d {
			return true
		}
	}
	return false
}

func removeNodeFiles(dir string) error {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return fmt.Errorf("could not remove the node's keys: %w", err)
	}
	var errs []error
	for _, entry := range entries {
		if isNodeFile(entry.Name()) {
			if err := removeInside(dir, entry.Name()); err != nil {
				errs = append(errs, err)
			}
		}
	}
	if err := errors.Join(errs...); err != nil {
		return fmt.Errorf("could not remove the node's keys: %w", err)
	}
	return nil
}

// removeInside removes dir/name and all it holds, never anything outside
// dir: name must be one entry of dir, and a link there (a symlink, or a
// junction on Windows) is removed itself, never followed.
func removeInside(dir, name string) error {
	if name == "" || name == "." || name == ".." || filepath.Base(name) != name || strings.ContainsAny(name, `/\`) {
		return fmt.Errorf("%q is not an entry of the state folder", name)
	}
	path := filepath.Join(dir, name)
	info, err := os.Lstat(path)
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if !info.IsDir() || info.Mode()&(fs.ModeSymlink|fs.ModeIrregular) != 0 {
		return os.Remove(path)
	}
	return os.RemoveAll(path) // Removes links below as links, never what they point to.
}
