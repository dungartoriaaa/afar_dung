package main

import (
	"context"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"testing"
	"time"
)

// Several Tailscale accounts on one computer (docs/server.md): each is its own
// afar-net, with its own state folder and machine name, and every one
// publishes the same relay on this computer.

// identity starts afar-net up on its own folder with a fake node that is
// signed in to `domain` and serves Funnel on a loopback listener.
func identity(t *testing.T, ctx context.Context, relay, dir, hostname, domain string) (public string, done <-chan error) {
	t.Helper()
	if err := makePrivateDir(dir); err != nil {
		t.Fatal(err)
	}
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	f := &fakeNode{listener: func() (net.Listener, error) { return ln, nil }}
	f.setStatuses(running(funnelCaps(), domain))
	cfg := upConfig{relay: relay, dir: dir, hostname: hostname}
	end := make(chan error, 1)
	go func() {
		end <- serveWith(ctx, cfg, newPrinter(io.Discard), nil, f.starter(nil), timing{waitEvery: time.Millisecond, readyEvery: time.Millisecond, loginNudge: time.Second})
	}()
	return "http://" + ln.Addr().String(), end
}

func TestTwoIdentitiesPublishOneRelayEachFromItsOwnFolder(t *testing.T) {
	hosts := make(chan string, 4)
	relay := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hosts <- r.Header.Get("X-Forwarded-Host")
		io.WriteString(w, `{"afar":1}`)
	}))
	defer relay.Close()
	target := strings.TrimPrefix(relay.URL, "http://")
	root := t.TempDir()
	dirOne, dirTwo := root+"/net", root+"/net-work"
	ctx, cancel := context.WithCancel(context.Background())
	one, doneOne := identity(t, ctx, target, dirOne, "afar", "afar.tail-one.ts.net")
	two, doneTwo := identity(t, ctx, target, dirTwo, "work", "work.tail-two.ts.net")
	waitFor(t, "both ready", func() bool {
		return currentStatus(dirOne).State == stateReady && currentStatus(dirTwo).State == stateReady
	})
	if a, b := currentStatus(dirOne).URL, currentStatus(dirTwo).URL; a != "https://afar.tail-one.ts.net" || b != "https://work.tail-two.ts.net" {
		t.Fatalf("each folder should say its own address, got %q and %q", a, b)
	}
	for _, public := range []string{one, two} {
		res, err := http.Get(public + "/v1/info")
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(res.Body)
		res.Body.Close()
		if string(body) != `{"afar":1}` {
			t.Fatalf("through %s the relay answered %q", public, body)
		}
		// The relay sees each request as from outside: it makes rooms only through its loopback port.
		if <-hosts == "" {
			t.Fatal("the proxy should name the public host to the relay")
		}
	}
	cancel()
	for _, done := range []<-chan error{doneOne, doneTwo} {
		if err := <-done; err != nil {
			t.Fatal(err)
		}
	}
	a, _ := readRecord(dirOne)
	b, _ := readRecord(dirTwo)
	if a.PublicURL != "https://afar.tail-one.ts.net" || b.PublicURL != "https://work.tail-two.ts.net" {
		t.Fatalf("each stopped identity should keep its own address, got %+v and %+v", a, b)
	}
}

// TestFakeTailnetNode is no test: the proof of several identities on one
// server (plugin/scripts/net-paths-e2e.ts) runs the compiled test binary as
// a stand-in afar-net, a node signed in to AFAR_NET_FAKE_DOMAIN that serves
// "Funnel" on the loopback address AFAR_NET_FAKE_LISTEN, until SIGTERM.
// Everything else is afar-net's own code: the runner, the proxy to the relay,
// the record afar-net status reads, and the state folder's lock.
func TestFakeTailnetNode(t *testing.T) {
	listen, domain := os.Getenv("AFAR_NET_FAKE_LISTEN"), os.Getenv("AFAR_NET_FAKE_DOMAIN")
	if listen == "" || domain == "" {
		t.Skip("a stand-in node for the end-to-end proof, run only by it")
	}
	cfg, err := checkUp(os.Getenv("AFAR_NET_FAKE_RELAY"), os.Getenv("AFAR_NET_FAKE_STATE"), strings.Split(domain, ".")[0])
	if err != nil {
		t.Fatal(err)
	}
	ln, err := net.Listen("tcp", listen)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(cfg.dir+"/"+nodeFile, []byte("{}"), 0o600); err != nil {
		t.Fatal(err)
	}
	f := &fakeNode{listener: func() (net.Listener, error) { return ln, nil }}
	f.setStatuses(running(funnelCaps(), domain))
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := serveWith(ctx, cfg, newPrinter(os.Stdout), nil, f.starter(nil), defaultTiming); err != nil {
		t.Fatal(err)
	}
}
