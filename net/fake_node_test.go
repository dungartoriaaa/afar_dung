package main

import (
	"context"
	"errors"
	"net"
	"sync"

	"tailscale.com/ipn/ipnstate"
	"tailscale.com/tailcfg"
	"tailscale.com/types/logger"
)

// fakeNode answers a scripted status each read (the last one once the script
// runs out) and counts what the runner asked of it.
type fakeNode struct {
	mu        sync.Mutex
	statuses  []*ipnstate.Status
	funnel    *tailcfg.QueryFeatureResponse
	funnelErr error
	certErr   error
	listenErr error
	logoutErr error
	listener  func() (net.Listener, error)
	changes   chan struct{}
	opened    []*fakeListener

	logins, funnelAsks, certs, listens, logouts, closes int
}

func (f *fakeNode) setStatuses(sts ...*ipnstate.Status) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.statuses = sts
}

func (f *fakeNode) Status(context.Context) (*ipnstate.Status, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if len(f.statuses) == 0 {
		return nil, errors.New("no status")
	}
	st := f.statuses[0]
	if len(f.statuses) > 1 {
		f.statuses = f.statuses[1:]
	}
	return st, nil
}

func (f *fakeNode) StartLogin(context.Context) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.logins++
	return nil
}

func (f *fakeNode) QueryFunnel(context.Context) (*tailcfg.QueryFeatureResponse, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.funnelAsks++
	if f.funnelErr != nil {
		return nil, f.funnelErr
	}
	if f.funnel == nil {
		return &tailcfg.QueryFeatureResponse{}, nil
	}
	return f.funnel, nil
}

func (f *fakeNode) Listen() (net.Listener, error) {
	f.mu.Lock()
	f.listens++
	err, listener := f.listenErr, f.listener
	f.mu.Unlock()
	if err != nil {
		return nil, err
	}
	if listener != nil {
		return listener()
	}
	return nil, nil
}

func (f *fakeNode) WarmCert(context.Context, string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.certs++
	return f.certErr
}

func (f *fakeNode) Changed(context.Context) <-chan struct{} { return f.changes }

func (f *fakeNode) Logout(context.Context) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.logouts++
	return f.logoutErr
}

func (f *fakeNode) Close() error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.closes++
	return nil
}

func (f *fakeNode) count(n *int) int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return *n
}

// starter returns f as the started node, and remembers the folder it was started on.
func (f *fakeNode) starter(dirs *[]string) startNodeFunc {
	return func(dir, _ string, _ logger.Logf) (node, error) {
		if dirs != nil {
			*dirs = append(*dirs, dir)
		}
		return f, nil
	}
}

// fakeListener stands in for a Funnel listener the runner opens and closes.
type fakeListener struct {
	mu     sync.Mutex
	closed bool
}

func (l *fakeListener) Accept() (net.Conn, error) { return nil, net.ErrClosed }
func (l *fakeListener) Addr() net.Addr            { return &net.TCPAddr{} }

func (l *fakeListener) Close() error {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.closed = true
	return nil
}

func (l *fakeListener) isClosed() bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.closed
}

// useListeners makes f hand out a new fakeListener on each Listen.
func (f *fakeNode) useListeners() {
	f.listener = func() (net.Listener, error) {
		f.mu.Lock()
		defer f.mu.Unlock()
		l := &fakeListener{}
		f.opened = append(f.opened, l)
		return l, nil
	}
}

// listeners are the fakeListeners f handed out, in order.
func (f *fakeNode) listeners() []*fakeListener {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]*fakeListener(nil), f.opened...)
}
