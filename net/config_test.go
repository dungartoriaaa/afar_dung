package main

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestCheckRelayTakesOnlyThisComputer(t *testing.T) {
	for _, ok := range []string{"127.0.0.1:8787", "127.0.0.2:1", "[::1]:65535"} {
		if err := checkRelay(ok); err != nil {
			t.Errorf("checkRelay(%q) = %v, want ok", ok, err)
		}
	}
	for _, bad := range []string{"", "8787", "localhost:8787", "0.0.0.0:8787", "192.168.1.20:8787", "[::]:8787",
		"example.com:443", "127.0.0.1:0", "127.0.0.1:70000", "127.0.0.1:http"} {
		if err := checkRelay(bad); err == nil {
			t.Errorf("checkRelay(%q) accepted, want refused", bad)
		}
	}
}

func TestCheckUpNamesAndFolders(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "net")
	cfg, err := checkUp("127.0.0.1:8787", dir, "afar-home")
	if err != nil {
		t.Fatal(err)
	}
	if cfg.dir != dir || cfg.hostname != "afar-home" || cfg.relay != "127.0.0.1:8787" {
		t.Fatalf("cfg = %+v", cfg)
	}
	info, err := os.Stat(dir)
	if err != nil || !info.IsDir() {
		t.Fatalf("state folder not made: %v", err)
	}
	if runtime.GOOS != "windows" && info.Mode().Perm() != 0o700 {
		t.Fatalf("state folder mode %v, want 0700", info.Mode().Perm())
	}
	for _, name := range []string{"", "Afar", "-afar", "afar-", "afar_home", "afar.home"} {
		if _, err := checkUp("127.0.0.1:8787", dir, name); err == nil {
			t.Errorf("hostname %q accepted, want refused", name)
		}
	}
	if _, err := checkUp("127.0.0.1:8787", "relative/net", "afar"); err == nil {
		t.Error("a relative state folder was accepted")
	}
	if _, err := checkUp("127.0.0.1:8787", "", "afar"); err == nil {
		t.Error("no state folder was accepted")
	}
}
