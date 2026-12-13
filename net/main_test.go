package main

import (
	"bytes"
	"encoding/json"
	"strings"
	"testing"
)

func runCLI(args ...string) (int, string, string) {
	var stdout, stderr bytes.Buffer
	code := run(args, &stdout, &stderr)
	return code, stdout.String(), stderr.String()
}

func lastEvent(t *testing.T, out string) event {
	t.Helper()
	all := strings.Split(strings.TrimSpace(out), "\n")
	var e event
	if err := json.Unmarshal([]byte(all[len(all)-1]), &e); err != nil {
		t.Fatalf("last line %q is not JSON", all[len(all)-1])
	}
	return e
}

func TestCLIWithoutACommandShowsUsage(t *testing.T) {
	code, _, stderr := runCLI()
	if code != 2 || !strings.Contains(stderr, "afar-net up --relay") {
		t.Fatalf("code %d, stderr %q", code, stderr)
	}
	if code, _, _ := runCLI("serve"); code != 2 {
		t.Fatalf("an unknown command exited %d, want 2", code)
	}
}

func TestCLIVersionIsOneJSONLine(t *testing.T) {
	code, out, _ := runCLI("version")
	if code != 0 || lastEvent(t, out).State != "version" || !strings.HasPrefix(lastEvent(t, out).Text, version) {
		t.Fatalf("code %d, out %q", code, out)
	}
}

func TestCLIUpRefusesBadInputAsJSON(t *testing.T) {
	code, out, _ := runCLI("up", "--relay", "0.0.0.0:8787", "--state", t.TempDir())
	if e := lastEvent(t, out); code != 1 || e.State != stateError || !strings.Contains(e.Error, "this computer only") {
		t.Fatalf("code %d, out %q", code, out)
	}
}

func TestCLIStatusOfAnEmptyFolder(t *testing.T) {
	code, out, _ := runCLI("status", "--state", t.TempDir())
	if e := lastEvent(t, out); code != 0 || e.State != stateLoggedOut {
		t.Fatalf("code %d, out %q", code, out)
	}
	code, out, _ = runCLI("status")
	if code != 1 || lastEvent(t, out).State != stateError {
		t.Fatalf("status without --state: code %d, out %q", code, out)
	}
}

func TestCLILogoutOfAnEmptyFolder(t *testing.T) {
	code, out, _ := runCLI("logout", "--state", t.TempDir())
	if e := lastEvent(t, out); code != 0 || e.State != stateLoggedOut {
		t.Fatalf("code %d, out %q", code, out)
	}
}
