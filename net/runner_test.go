package main

import (
	"context"
	"errors"
	"net"
	"testing"
	"time"

	"tailscale.com/ipn/ipnstate"
	"tailscale.com/tailcfg"
)

// clock is a time the test moves by hand.
type clock struct{ t time.Time }

func (c *clock) now() time.Time      { return c.t }
func (c *clock) add(d time.Duration) { c.t = c.t.Add(d) }
func newClock() *clock               { return &clock{t: time.Date(2026, 12, 8, 0, 0, 0, 0, time.UTC)} }
func needsLogin(url string) *ipnstate.Status {
	return &ipnstate.Status{BackendState: "NeedsLogin", AuthURL: url}
}

func newRunner(f *fakeNode, c *clock) (*runner, *int) {
	served := 0
	return &runner{
		node:   f,
		serve:  func(net.Listener) { served++ },
		now:    c.now,
		timing: timing{waitEvery: time.Millisecond, readyEvery: time.Millisecond, loginNudge: 10 * time.Second},
	}, &served
}

func TestRunnerReportsTheSignInPage(t *testing.T) {
	f := &fakeNode{}
	f.setStatuses(needsLogin("https://login.tailscale.com/a/abc"))
	r, _ := newRunner(f, newClock())
	got := r.step(context.Background())
	want := event{State: stateNeedsLogin, URL: "https://login.tailscale.com/a/abc"}
	if got != want {
		t.Fatalf("step = %+v, want %+v", got, want)
	}
}

func TestRunnerAsksForASignInPageWhenNoneComes(t *testing.T) {
	f := &fakeNode{}
	f.setStatuses(needsLogin(""))
	c := newClock()
	r, _ := newRunner(f, c)
	for i := 0; i < 4; i++ { // At 0, 4, 8 and 12 seconds.
		if got := r.step(context.Background()); got.State != stateStarting {
			t.Fatalf("step %d = %+v, want starting", i, got)
		}
		c.add(4 * time.Second)
	}
	if f.count(&f.logins) != 1 {
		t.Fatalf("StartLogin called %d times after 12s without a page, want 1", f.logins)
	}
}

func TestRunnerGivesTheOneClickFunnelPageOncePerWait(t *testing.T) {
	f := &fakeNode{funnel: &tailcfg.QueryFeatureResponse{
		Text: "Funnel is not enabled on your tailnet.\n", URL: "https://login.tailscale.com/f/funnel?node=n1",
	}}
	f.setStatuses(running(nil))
	r, _ := newRunner(f, newClock())
	want := event{State: stateNeedsFunnel, URL: "https://login.tailscale.com/f/funnel?node=n1", Text: "Funnel is not enabled on your tailnet."}
	for i := 0; i < 3; i++ {
		if got := r.step(context.Background()); got != want {
			t.Fatalf("step = %+v, want %+v", got, want)
		}
	}
	if f.count(&f.funnelAsks) != 1 {
		t.Fatalf("QueryFunnel called %d times, want 1", f.funnelAsks)
	}
}

func TestRunnerFallsBackToTheFunnelGuide(t *testing.T) {
	f := &fakeNode{funnelErr: errors.New("offline")}
	f.setStatuses(running(nil))
	r, _ := newRunner(f, newClock())
	got := r.step(context.Background())
	if got.State != stateNeedsFunnel || got.URL != funnelHelp || got.Error != "offline" {
		t.Fatalf("step = %+v, want needs-funnel with the guide and the error", got)
	}
	r.step(context.Background())
	if f.count(&f.funnelAsks) != 2 {
		t.Fatal("a failed question should be asked again")
	}
}

func TestRunnerPublishesOnceAndSaysTheAddress(t *testing.T) {
	f := &fakeNode{}
	expiry := time.Date(2027, 6, 6, 12, 0, 0, 0, time.UTC)
	st := running(funnelCaps(), "afar.tail1234.ts.net.")
	st.Self.KeyExpiry = &expiry
	f.setStatuses(st)
	r, served := newRunner(f, newClock())
	want := event{State: stateReady, URL: "https://afar.tail1234.ts.net", KeyExpiry: "2027-06-06T12:00:00Z"}
	for i := 0; i < 3; i++ {
		if got := r.step(context.Background()); got != want {
			t.Fatalf("step = %+v, want %+v", got, want)
		}
	}
	if f.count(&f.certs) != 1 || f.count(&f.listens) != 1 || *served != 1 {
		t.Fatalf("certs %d, listens %d, served %d: want each once", f.certs, f.listens, *served)
	}
}

func TestRunnerWaitsForTheCertificateBeforeOpeningFunnel(t *testing.T) {
	f := &fakeNode{certErr: errors.New("rate limited")}
	f.setStatuses(running(funnelCaps(), "afar.tail1234.ts.net"))
	r, served := newRunner(f, newClock())
	got := r.step(context.Background())
	if got.State != stateStarting || got.Error != "rate limited" || f.count(&f.listens) != 0 || *served != 0 {
		t.Fatalf("step = %+v, listens %d: want starting, nothing published", got, f.listens)
	}
}

func TestRunnerReportsAFunnelThatWillNotOpen(t *testing.T) {
	f := &fakeNode{listenErr: errors.New("port 443 is not allowed for funnel")}
	f.setStatuses(running(funnelCaps(), "afar.tail1234.ts.net"))
	r, served := newRunner(f, newClock())
	got := r.step(context.Background())
	if got.State != stateError || *served != 0 {
		t.Fatalf("step = %+v, want error", got)
	}
}

func TestRunnerAsksToSignInAgainWhenTheKeyExpires(t *testing.T) {
	f := &fakeNode{}
	f.setStatuses(running(funnelCaps(), "afar.tail1234.ts.net"), needsLogin("https://login.tailscale.com/a/again"),
		running(funnelCaps(), "afar.tail1234.ts.net"))
	r, served := newRunner(f, newClock())
	states := []string{r.step(context.Background()).State, r.step(context.Background()).State, r.step(context.Background()).State}
	if states[0] != stateReady || states[1] != stateNeedsLogin || states[2] != stateReady {
		t.Fatalf("states = %v, want ready, needs-login, ready", states)
	}
	if f.count(&f.listens) != 1 || *served != 1 {
		t.Fatal("Funnel should stay open across a sign-in")
	}
}

func TestRunReportsEachChangeOnce(t *testing.T) {
	f := &fakeNode{}
	f.setStatuses(needsLogin("https://login.tailscale.com/a/abc"), needsLogin("https://login.tailscale.com/a/abc"),
		running(funnelCaps(), "afar.tail1234.ts.net"))
	r, _ := newRunner(f, newClock())
	ctx, cancel := context.WithCancel(context.Background())
	var got []string
	r.run(ctx, func(e event) {
		got = append(got, e.State)
		if e.State == stateReady {
			cancel()
		}
	})
	if len(got) != 2 || got[0] != stateNeedsLogin || got[1] != stateReady {
		t.Fatalf("reported %v, want needs-login then ready", got)
	}
}

// Funnel is allowed per name: a node signed in again to another account comes
// back under a new one, and Funnel must be opened for it before ready says it.
func TestRunnerReopensFunnelForANewNameAfterASignIn(t *testing.T) {
	f := &fakeNode{}
	f.useListeners()
	f.setStatuses(running(funnelCaps(), "afar.tail1111.ts.net."))
	r, served := newRunner(f, newClock())
	if got := r.step(context.Background()); got.URL != "https://afar.tail1111.ts.net" {
		t.Fatalf("first step = %+v", got)
	}
	f.setStatuses(needsLogin("https://login.tailscale.com/a/again"))
	r.step(context.Background())
	f.setStatuses(running(funnelCaps(), "afar.tail2222.ts.net."))
	got := r.step(context.Background())
	want := event{State: stateReady, URL: "https://afar.tail2222.ts.net"}
	if got != want {
		t.Fatalf("step = %+v, want %+v", got, want)
	}
	opened := f.listeners()
	if len(opened) != 2 || !opened[0].isClosed() || opened[1].isClosed() || *served != 2 || f.count(&f.certs) != 2 {
		t.Fatalf("listens %d, served %d, certs %d: want Funnel closed for the old name and open for the new one", len(opened), *served, f.certs)
	}
}

func TestRunnerReopensFunnelWhenTheMachineIsRenamed(t *testing.T) {
	f := &fakeNode{}
	f.useListeners()
	f.setStatuses(running(funnelCaps(), "afar.tail1234.ts.net"))
	r, _ := newRunner(f, newClock())
	r.step(context.Background())
	f.setStatuses(running(funnelCaps(), "relay.tail1234.ts.net"))
	if got := r.step(context.Background()); got.URL != "https://relay.tail1234.ts.net" {
		t.Fatalf("step = %+v, want ready at the new name", got)
	}
	r.step(context.Background())
	if opened := f.listeners(); len(opened) != 2 || !opened[0].isClosed() || opened[1].isClosed() {
		t.Fatalf("opened %d listeners: want the old one closed and one open for the new name", len(opened))
	}
}

func TestRunnerSaysTheNewAddressOnlyOnceFunnelServesIt(t *testing.T) {
	f := &fakeNode{}
	f.useListeners()
	f.setStatuses(running(funnelCaps(), "afar.tail1234.ts.net"))
	r, _ := newRunner(f, newClock())
	r.step(context.Background())
	f.mu.Lock()
	f.listenErr = errors.New("port 443 is busy")
	f.mu.Unlock()
	f.setStatuses(running(funnelCaps(), "relay.tail1234.ts.net"))
	if got := r.step(context.Background()); got.State != stateError {
		t.Fatalf("step = %+v, want an error while Funnel is not open for the new name", got)
	}
	f.mu.Lock()
	f.listenErr = nil
	f.mu.Unlock()
	if got := r.step(context.Background()); got.State != stateReady || got.URL != "https://relay.tail1234.ts.net" {
		t.Fatalf("step = %+v, want ready at the new name once Funnel opens", got)
	}
}

func TestRunReadsTheNodeAgainAsSoonAsItChanges(t *testing.T) {
	f := &fakeNode{changes: make(chan struct{}, 1)}
	f.useListeners()
	f.setStatuses(running(funnelCaps(), "afar.tail1234.ts.net"))
	r, _ := newRunner(f, newClock())
	r.readyEvery = time.Hour // Only the node's word can bring the next read.
	r.changed = f.changes
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	urls := make(chan string, 4)
	go r.run(ctx, func(e event) { urls <- e.URL })
	if got := <-urls; got != "https://afar.tail1234.ts.net" {
		t.Fatalf("first address %q", got)
	}
	f.setStatuses(running(funnelCaps(), "relay.tail1234.ts.net"))
	f.changes <- struct{}{}
	select {
	case got := <-urls:
		if got != "https://relay.tail1234.ts.net" {
			t.Fatalf("after the change the address is %q", got)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("the runner waited for the next beat instead of reading the changed node")
	}
}
