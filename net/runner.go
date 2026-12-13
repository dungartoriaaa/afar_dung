package main

import (
	"context"
	"net"
	"strings"
	"time"
)

// funnelHelp is Tailscale's page on turning Funnel on, for when it gives no one-click page.
const funnelHelp = "https://tailscale.com/kb/1223/funnel"

// timing is how often the runner reads the node, and how patient it is.
type timing struct {
	// waitEvery while someone has a step to take; readyEvery once the relay is published.
	waitEvery, readyEvery time.Duration
	// loginNudge is how long a node that needs a sign-in may go without a page before one is asked for.
	loginNudge time.Duration
}

var defaultTiming = timing{waitEvery: 2 * time.Second, readyEvery: 30 * time.Second, loginNudge: 10 * time.Second}

// runner walks the node from its first start to a published relay, and
// back through a sign-in when its key expires, reporting each change.
type runner struct {
	node  node
	serve func(net.Listener)
	now   func() time.Time
	// changed wakes the runner when the node says it changed; nil reads it on the beat alone.
	changed <-chan struct{}
	timing

	ln         net.Listener // Funnel, open for the name in lnDomain
	lnDomain   string
	warmed     string // the domain whose certificate is already here
	noURLSince time.Time
	funnel     *event // what Tailscale said about turning Funnel on, asked once per wait
}

// run reports each change from the first step on; serve has already said starting.
func (r *runner) run(ctx context.Context, report func(event)) {
	last := event{State: stateStarting}
	for {
		e := r.step(ctx)
		if ctx.Err() != nil {
			return
		}
		if e != last {
			report(e)
			last = e
		}
		wait := r.waitEvery
		if e.State == stateReady {
			wait = r.readyEvery
		}
		select {
		case <-ctx.Done():
			return
		case <-r.changed: // A rename or a new sign-in is read now, not at the next beat.
		case <-time.After(wait):
		}
	}
}

// step reads the node once, takes the one action its phase calls for, and says where it stands.
func (r *runner) step(ctx context.Context) event {
	st, err := r.node.Status(ctx)
	if err != nil {
		return event{State: stateStarting, Error: err.Error()}
	}
	ph := phaseOf(st)
	if ph.state != stateNeedsFunnel {
		r.funnel = nil
	}
	if ph.state != stateNeedsLogin {
		r.noURLSince = time.Time{}
	}
	switch ph.state {
	case stateNeedsLogin:
		return r.login(ctx, ph.loginURL)
	case stateNeedsApproval:
		return event{State: stateNeedsApproval, URL: adminMachines}
	case stateNeedsFunnel:
		return r.askFunnel(ctx)
	case stateReady:
		return r.publish(ctx, ph)
	}
	return event{State: stateStarting}
}

func (r *runner) login(ctx context.Context, url string) event {
	if url != "" {
		r.noURLSince = time.Time{}
		return event{State: stateNeedsLogin, URL: url}
	}
	now := r.now()
	if r.noURLSince.IsZero() {
		r.noURLSince = now
	} else if now.Sub(r.noURLSince) >= r.loginNudge {
		r.noURLSince = now
		if err := r.node.StartLogin(ctx); err != nil {
			return event{State: stateStarting, Error: err.Error()}
		}
	}
	return event{State: stateStarting}
}

// askFunnel asks Tailscale once per wait how to turn Funnel on. For a tailnet
// admin it answers a page that turns on HTTPS and adds the funnel attribute
// in one click, as `tailscale funnel` shows it.
func (r *runner) askFunnel(ctx context.Context) event {
	if r.funnel != nil {
		return *r.funnel
	}
	e := event{State: stateNeedsFunnel, URL: funnelHelp}
	answer, err := r.node.QueryFunnel(ctx)
	if err != nil {
		e.Error = err.Error()
		return e // Asked again next time.
	}
	if answer.URL != "" {
		e.URL = answer.URL
	}
	e.Text = strings.TrimSpace(answer.Text)
	r.funnel = &e
	return e
}

// publish gets the certificate, opens Funnel, and says the address. Funnel
// serves only the name it was opened for, so a new name (a rename in the
// admin console, or a sign-in to another account) closes it and opens it
// again first: ready comes once Funnel serves the new address.
func (r *runner) publish(ctx context.Context, ph phase) event {
	if r.warmed != ph.domain {
		if err := r.node.WarmCert(ctx, ph.domain); err != nil {
			return event{State: stateStarting, Text: "getting the HTTPS certificate", Error: err.Error()}
		}
		r.warmed = ph.domain
	}
	if r.lnDomain != ph.domain {
		r.closeFunnel()
		ln, err := r.node.Listen()
		if err != nil {
			return event{State: stateError, Error: "Funnel did not start: " + err.Error()}
		}
		r.serve(ln)
		r.ln, r.lnDomain = ln, ph.domain
	}
	e := event{State: stateReady, URL: "https://" + ph.domain}
	if ph.keyExpiry != nil {
		e.KeyExpiry = ph.keyExpiry.UTC().Format(time.RFC3339)
	}
	return e
}

// closeFunnel closes Funnel, which also drops its name from the node's Funnel
// settings and frees port 443 for the next Listen.
func (r *runner) closeFunnel() {
	if r.ln != nil {
		r.ln.Close() // Closed either way; nothing to do about an error here.
	}
	r.ln, r.lnDomain = nil, ""
}
