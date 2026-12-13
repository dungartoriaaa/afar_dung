package main

import (
	"strings"
	"time"

	"tailscale.com/ipn"
	"tailscale.com/ipn/ipnstate"
)

// funnelPort is the port Funnel publishes the relay on: the plain https one.
const funnelPort = 443

// phase is where the node stands, read from its status alone.
type phase struct {
	state string
	// loginURL is the sign-in page while state is needs-login.
	loginURL string
	// domain is the node's public name once it may use Funnel.
	domain    string
	keyExpiry *time.Time
}

// phaseOf reads what the node needs next. A node that is running but may
// not use Funnel yet (HTTPS off, no funnel attribute, or 443 refused) needs
// a tailnet admin's one-time toggle.
func phaseOf(st *ipnstate.Status) phase {
	if st == nil {
		return phase{state: stateStarting}
	}
	switch st.BackendState {
	case ipn.NeedsLogin.String():
		// No page yet right after start or a key expiry: the runner asks for one if it does not come.
		return phase{state: stateNeedsLogin, loginURL: st.AuthURL}
	case ipn.NeedsMachineAuth.String():
		return phase{state: stateNeedsApproval}
	case ipn.Running.String():
	default:
		return phase{state: stateStarting}
	}
	if st.Self == nil {
		return phase{state: stateStarting}
	}
	if ipn.CheckFunnelAccess(funnelPort, st.Self) != nil || len(st.CertDomains) == 0 {
		return phase{state: stateNeedsFunnel, keyExpiry: st.Self.KeyExpiry}
	}
	return phase{state: stateReady, domain: strings.TrimSuffix(st.CertDomains[0], "."), keyExpiry: st.Self.KeyExpiry}
}
