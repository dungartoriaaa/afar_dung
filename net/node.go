package main

import (
	"context"
	"fmt"
	"net"
	"strconv"
	"time"

	"tailscale.com/client/local"
	"tailscale.com/ipn"
	"tailscale.com/ipn/ipnstate"
	"tailscale.com/tailcfg"
	"tailscale.com/tsnet"
	"tailscale.com/types/logger"
)

// node is the embedded Tailscale node, as the runner and logout use it.
type node interface {
	Status(ctx context.Context) (*ipnstate.Status, error)
	// StartLogin asks the control server for a fresh sign-in page.
	StartLogin(ctx context.Context) error
	// QueryFunnel asks how this node's user turns Funnel on: Tailscale's text and a one-click page.
	QueryFunnel(ctx context.Context) (*tailcfg.QueryFeatureResponse, error)
	// Listen publishes the node on Funnel's https port, from the internet and the tailnet.
	Listen() (net.Listener, error)
	// WarmCert gets the HTTPS certificate now, so the first phone does not wait for it.
	WarmCert(ctx context.Context, domain string) error
	// Changed receives when the node's state or its own record (its name among
	// them) changes, until ctx ends. A wake already pending absorbs the next.
	Changed(ctx context.Context) <-chan struct{}
	Logout(ctx context.Context) error
	Close() error
}

// watchRetry is how long Changed waits before watching again after the watch ends early.
const watchRetry = 5 * time.Second

// startNodeFunc starts a node on a state folder; tests pass a fake.
type startNodeFunc func(dir, hostname string, logf logger.Logf) (node, error)

type tsNode struct {
	srv *tsnet.Server
	lc  *local.Client
}

// startNode starts the embedded node. It keeps its keys in dir, prints
// nothing of its own (afar-net reports its states itself) and uploads no logs
// (built with ts_omit_logtail).
func startNode(dir, hostname string, logf logger.Logf) (node, error) {
	srv := &tsnet.Server{
		Dir:      dir,
		Hostname: hostname,
		UserLogf: logger.Discard,
		Logf:     logf,
	}
	if err := srv.Start(); err != nil {
		return nil, fmt.Errorf("the Tailscale node did not start: %w", err)
	}
	lc, err := srv.LocalClient()
	if err != nil {
		srv.Close()
		return nil, fmt.Errorf("the Tailscale node did not start: %w", err)
	}
	return &tsNode{srv: srv, lc: lc}, nil
}

func (n *tsNode) Status(ctx context.Context) (*ipnstate.Status, error) {
	return n.lc.StatusWithoutPeers(ctx)
}

func (n *tsNode) StartLogin(ctx context.Context) error { return n.lc.StartLoginInteractive(ctx) }

func (n *tsNode) QueryFunnel(ctx context.Context) (*tailcfg.QueryFeatureResponse, error) {
	return n.lc.QueryFeature(ctx, "funnel")
}

func (n *tsNode) Listen() (net.Listener, error) {
	return n.srv.ListenFunnel("tcp", ":"+strconv.Itoa(funnelPort))
}

func (n *tsNode) WarmCert(ctx context.Context, domain string) error {
	_, _, err := n.lc.CertPair(ctx, domain)
	return err
}

// Changed watches the node's notices on its IPN bus: a new state, or a
// change to its own node, which carries its name.
func (n *tsNode) Changed(ctx context.Context) <-chan struct{} {
	changed := make(chan struct{}, 1)
	go func() {
		for ctx.Err() == nil {
			n.watch(ctx, changed)
			select {
			case <-ctx.Done():
			case <-time.After(watchRetry):
			}
		}
	}()
	return changed
}

func (n *tsNode) watch(ctx context.Context, changed chan<- struct{}) {
	w, err := n.lc.WatchIPNBus(ctx, 0)
	if err != nil {
		return
	}
	defer w.Close()
	for {
		note, err := w.Next()
		if err != nil {
			return
		}
		if mayMove(note) {
			select {
			case changed <- struct{}{}:
			default: // A wake is already pending.
			}
		}
	}
}

// mayMove reports whether a notice can change the node's phase or its name.
func mayMove(note ipn.Notify) bool {
	return note.State != nil || note.SelfChange != nil || note.BrowseToURL != nil || note.LoginFinished != nil
}

func (n *tsNode) Logout(ctx context.Context) error { return n.lc.Logout(ctx) }

func (n *tsNode) Close() error { return n.srv.Close() }
