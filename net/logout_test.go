package main

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"testing"
)

func seedNode(t *testing.T, dir string) {
	t.Helper()
	for _, name := range []string{nodeFile, "tailscaled.log.conf"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("{}"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	os.MkdirAll(filepath.Join(dir, "certs"), 0o700)
	os.WriteFile(filepath.Join(dir, "keep.txt"), []byte("not ours"), 0o600)
}

func TestLogoutSignsOutAndRemovesOnlyTheNodesFiles(t *testing.T) {
	dir := t.TempDir()
	seedNode(t, dir)
	f := &fakeNode{}
	said, err := logout(context.Background(), dir, f.starter(nil))
	if err != nil {
		t.Fatal(err)
	}
	if said != (event{State: stateLoggedOut}) || f.count(&f.logouts) != 1 || f.count(&f.closes) != 1 {
		t.Fatalf("said %+v, logouts %d, closes %d", said, f.logouts, f.closes)
	}
	for _, name := range []string{nodeFile, "tailscaled.log.conf", "certs"} {
		if _, err := os.Stat(filepath.Join(dir, name)); !os.IsNotExist(err) {
			t.Errorf("%s is still there", name)
		}
	}
	if _, err := os.Stat(filepath.Join(dir, "keep.txt")); err != nil {
		t.Error("a file that is not the node's was removed")
	}
}

func TestLogoutStillRemovesTheKeysWhenTailscaleCannotBeTold(t *testing.T) {
	dir := t.TempDir()
	seedNode(t, dir)
	f := &fakeNode{logoutErr: errors.New("offline")}
	said, err := logout(context.Background(), dir, f.starter(nil))
	if err != nil {
		t.Fatal(err)
	}
	if said.State != stateLoggedOut || said.URL != adminMachines || said.Error == "" {
		t.Fatalf("said %+v, want logged-out pointing at the admin console", said)
	}
	if hasNodeState(dir) {
		t.Fatal("the keys are still there")
	}
}

func TestLogoutWithNoNodeStartsNothing(t *testing.T) {
	f := &fakeNode{}
	said, err := logout(context.Background(), t.TempDir(), f.starter(nil))
	if err != nil || said.State != stateLoggedOut || f.count(&f.logouts) != 0 {
		t.Fatalf("said %+v, err %v, logouts %d", said, err, f.logouts)
	}
}

func TestLogoutRefusesWhileUpRuns(t *testing.T) {
	dir := t.TempDir()
	seedNode(t, dir)
	newRecorder(dir).write(event{State: stateReady, URL: "https://afar.tail1234.ts.net"})
	release, err := lockStateDir(dir) // As afar-net up holds it.
	if err != nil {
		t.Fatal(err)
	}
	defer release()
	if _, err := logout(context.Background(), dir, (&fakeNode{}).starter(nil)); err == nil {
		t.Fatal("logout went ahead while afar-net up holds the folder")
	}
	if !hasNodeState(dir) {
		t.Fatal("the keys were removed from under a running node")
	}
}

// write makes dir/name with its parent folders.
func write(t *testing.T, dir, name string) {
	t.Helper()
	path := filepath.Join(dir, filepath.FromSlash(name))
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
}

func TestLogoutRemovesEverythingTsnetWrote(t *testing.T) {
	dir := t.TempDir()
	tsnets := []string{
		nodeFile, "tailscaled.state.tmp4120387", "tailscaled.log.conf", "tailscaled.log1.txt", "tailscaled.log2.txt",
		"certs/afar.tail1234.ts.net.crt", "profile-data/a1b2/netmap-cache/self", "tka-profiles/a1b2/last_active_ancestor",
		recordFile,
	}
	for _, name := range tsnets {
		write(t, dir, name)
	}
	write(t, dir, "keep.txt")
	write(t, dir, "notes/profile-data")
	if _, err := logout(context.Background(), dir, (&fakeNode{}).starter(nil)); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{nodeFile, "tailscaled.state.tmp4120387", "tailscaled.log.conf", "tailscaled.log1.txt",
		"tailscaled.log2.txt", "certs", "profile-data", "tka-profiles", recordFile} {
		if _, err := os.Lstat(filepath.Join(dir, name)); !os.IsNotExist(err) {
			t.Errorf("%s is still there", name)
		}
	}
	for _, name := range []string{"keep.txt", "notes/profile-data"} {
		if _, err := os.Stat(filepath.Join(dir, filepath.FromSlash(name))); err != nil {
			t.Errorf("%s is not the node's but was removed", name)
		}
	}
}

// link makes link point at the folder target: a symlink, or on Windows
// without the right to make one, a junction.
func link(t *testing.T, target, link string) {
	t.Helper()
	if os.Symlink(target, link) == nil {
		return
	}
	if runtime.GOOS == "windows" && exec.Command("cmd", "/c", "mklink", "/J", link, target).Run() == nil {
		return
	}
	t.Skip("cannot make a link to a folder here")
}

func TestLogoutNeverFollowsALinkOutOfTheFolder(t *testing.T) {
	outside := t.TempDir()
	write(t, outside, "keys/precious")
	dir := t.TempDir()
	seedNode(t, dir)
	link(t, outside, filepath.Join(dir, "profile-data"))
	link(t, filepath.Join(outside, "keys"), filepath.Join(dir, "certs", "more"))
	if _, err := logout(context.Background(), dir, (&fakeNode{}).starter(nil)); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(outside, "keys", "precious")); err != nil {
		t.Fatal("a file outside the state folder was removed through a link")
	}
	for _, name := range []string{"profile-data", "certs"} {
		if _, err := os.Lstat(filepath.Join(dir, name)); !os.IsNotExist(err) {
			t.Errorf("%s is still there", name)
		}
	}
}

func TestRemoveInsideRefusesAPathThatLeavesTheFolder(t *testing.T) {
	parent := t.TempDir()
	write(t, parent, "sibling/precious")
	dir := filepath.Join(parent, "state")
	os.MkdirAll(dir, 0o700)
	for _, name := range []string{"..", "../sibling", filepath.Join("..", "sibling"), "", "."} {
		if err := removeInside(dir, name); err == nil {
			t.Errorf("removeInside(%q) went ahead", name)
		}
	}
	if _, err := os.Stat(filepath.Join(parent, "sibling", "precious")); err != nil {
		t.Fatal("a file outside the state folder was removed")
	}
}

func TestLogoutOfAFolderThatIsNotThere(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "never-made")
	said, err := logout(context.Background(), dir, (&fakeNode{}).starter(nil))
	if err != nil || said.State != stateLoggedOut {
		t.Fatalf("said %+v, err %v", said, err)
	}
	if _, err := os.Stat(dir); !os.IsNotExist(err) {
		t.Fatal("logout made the folder")
	}
}
