package main

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestRecordSaysTheStateAndTheAddressItKeeps(t *testing.T) {
	dir := t.TempDir()
	rec := newRecorder(dir)
	rec.write(event{State: stateReady, URL: "https://afar.tail1234.ts.net"})
	rec.write(event{State: stateNeedsLogin, URL: "https://login.tailscale.com/a/abc"})
	got, ok := readRecord(dir)
	if !ok {
		t.Fatal("no record")
	}
	if got.State != stateNeedsLogin || got.PublicURL != "https://afar.tail1234.ts.net" || got.PID != os.Getpid() {
		t.Fatalf("record = %+v", got)
	}
	if !got.isLive(time.Now()) {
		t.Fatal("this process's fresh record should be live")
	}
	if got.isLive(time.Now().Add(freshFor + time.Second)) {
		t.Fatal("a record older than three beats should not be live")
	}
	if (record{event: event{State: stateReady}, PID: 0, Updated: time.Now()}).isLive(time.Now()) {
		t.Fatal("a record with no process should not be live")
	}
	if _, err := os.Stat(filepath.Join(dir, recordFile+".part")); !os.IsNotExist(err) {
		t.Fatal("the temporary file was left behind")
	}
}

func TestStatusWithoutARunningNode(t *testing.T) {
	dir := t.TempDir()
	got := currentStatus(dir)
	if got.State != stateLoggedOut || got.Running == nil || *got.Running {
		t.Fatalf("empty folder: %+v, want logged-out, not running", got)
	}
	os.WriteFile(filepath.Join(dir, nodeFile), []byte("{}"), 0o600)
	rec := newRecorder(dir)
	rec.write(event{State: stateReady, URL: "https://afar.tail1234.ts.net"})
	rec.write(event{State: stateStopped})
	got = currentStatus(dir)
	if got.State != stateStopped || got.URL != "https://afar.tail1234.ts.net" || *got.Running {
		t.Fatalf("stopped node: %+v, want stopped with its address", got)
	}
}

func TestStatusOfARunningNode(t *testing.T) {
	dir := t.TempDir()
	newRecorder(dir).write(event{State: stateNeedsFunnel, URL: "https://login.tailscale.com/f/funnel?node=n1"})
	got := currentStatus(dir)
	if got.State != stateNeedsFunnel || got.URL != "https://login.tailscale.com/f/funnel?node=n1" || got.Running == nil || !*got.Running {
		t.Fatalf("status = %+v, want needs-funnel, running", got)
	}
}
