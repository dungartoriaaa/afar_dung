package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"tailscale.com/ipn/ipnstate"
)

// lines is a writer the test reads JSON lines from while serve writes them.
type lines struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

func (l *lines) Write(p []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.buf.Write(p)
}

func (l *lines) events(t *testing.T) []event {
	l.mu.Lock()
	defer l.mu.Unlock()
	var out []event
	scanner := bufio.NewScanner(bytes.NewReader(l.buf.Bytes()))
	for scanner.Scan() {
		var e event
		if err := json.Unmarshal(scanner.Bytes(), &e); err != nil {
			t.Fatalf("not a JSON line: %q", scanner.Text())
		}
		out = append(out, e)
	}
	return out
}

func waitFor(t *testing.T, what string, ok func() bool) {
	t.Helper()
	for deadline := time.Now().Add(5 * time.Second); time.Now().Before(deadline); time.Sleep(5 * time.Millisecond) {
		if ok() {
			return
		}
	}
	t.Fatalf("timed out waiting for %s", what)
}

func TestServePublishesTheRelayAndStopsCleanly(t *testing.T) {
	relay := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		io.WriteString(w, `{"afar":1}`)
	}))
	defer relay.Close()
	public, err := net.Listen("tcp", "127.0.0.1:0") // Stands in for the Funnel listener.
	if err != nil {
		t.Fatal(err)
	}
	f := &fakeNode{listener: func() (net.Listener, error) { return public, nil }}
	f.setStatuses(&ipnstate.Status{BackendState: "NoState"}, needsLogin("https://login.tailscale.com/a/abc"),
		running(funnelCaps(), "afar.tail1234.ts.net"))
	dir := t.TempDir()
	cfg := upConfig{relay: strings.TrimPrefix(relay.URL, "http://"), dir: dir, hostname: "afar"}
	out := &lines{}
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	var started []string
	go func() {
		done <- serveWith(ctx, cfg, newPrinter(out), nil, f.starter(&started), timing{waitEvery: time.Millisecond, readyEvery: time.Millisecond, loginNudge: time.Second})
	}()
	waitFor(t, "ready", func() bool {
		evs := out.events(t)
		return len(evs) > 0 && evs[len(evs)-1].State == stateReady
	})
	if err := serveWith(context.Background(), cfg, newPrinter(io.Discard), nil, f.starter(nil), defaultTiming); err == nil {
		t.Fatal("a second afar-net on the same folder should be refused")
	}
	res, err := http.Get("http://" + public.Addr().String() + "/v1/info")
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(res.Body)
	res.Body.Close()
	if string(body) != `{"afar":1}` {
		t.Fatalf("through Funnel the relay answered %q", body)
	}

	cancel()
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	var states []string
	for _, e := range out.events(t) {
		states = append(states, e.State)
	}
	want := []string{stateStarting, stateNeedsLogin, stateReady, stateStopped}
	if strings.Join(states, ",") != strings.Join(want, ",") {
		t.Fatalf("states %v, want %v", states, want)
	}
	if len(started) != 1 || started[0] != dir || f.count(&f.closes) != 1 {
		t.Fatalf("node started on %v, closed %d times", started, f.closes)
	}
	if got := currentStatus(dir); got.State != stateLoggedOut && got.State != stateStopped {
		t.Fatalf("status after stop = %+v", got)
	}
	if rec, _ := readRecord(dir); rec.State != stateStopped || rec.PublicURL != "https://afar.tail1234.ts.net" {
		t.Fatalf("record after stop = %+v", rec)
	}
}
