package main

import (
	"testing"
	"time"

	"tailscale.com/ipn/ipnstate"
	"tailscale.com/tailcfg"
	"tailscale.com/tailcfg/nodecap"
)

const funnelPorts = nodecap.Cap("https://tailscale.com/cap/funnel-ports?ports=443,8443,10000")

func funnelCaps() tailcfg.NodeCapMap {
	return tailcfg.NodeCapMap{nodecap.HTTPS: nil, nodecap.Funnel: nil, funnelPorts: nil}
}

func running(caps tailcfg.NodeCapMap, domains ...string) *ipnstate.Status {
	return &ipnstate.Status{BackendState: "Running", Self: &ipnstate.PeerStatus{CapMap: caps}, CertDomains: domains}
}

func TestPhaseOf(t *testing.T) {
	expiry := time.Date(2027, 6, 6, 0, 0, 0, 0, time.UTC)
	withExpiry := running(funnelCaps(), "afar.tail1234.ts.net")
	withExpiry.Self.KeyExpiry = &expiry
	tests := []struct {
		name string
		st   *ipnstate.Status
		want phase
	}{
		{"no status yet", nil, phase{state: stateStarting}},
		{"backend still starting", &ipnstate.Status{BackendState: "NoState"}, phase{state: stateStarting}},
		{"needs login, no page yet", &ipnstate.Status{BackendState: "NeedsLogin"}, phase{state: stateNeedsLogin}},
		{"needs login with its page", &ipnstate.Status{BackendState: "NeedsLogin", AuthURL: "https://login.tailscale.com/a/abc"},
			phase{state: stateNeedsLogin, loginURL: "https://login.tailscale.com/a/abc"}},
		{"device approval on", &ipnstate.Status{BackendState: "NeedsMachineAuth"}, phase{state: stateNeedsApproval}},
		{"running, no self yet", &ipnstate.Status{BackendState: "Running"}, phase{state: stateStarting}},
		{"HTTPS off", running(tailcfg.NodeCapMap{nodecap.Funnel: nil, funnelPorts: nil}), phase{state: stateNeedsFunnel}},
		{"no funnel attribute", running(tailcfg.NodeCapMap{nodecap.HTTPS: nil}, "afar.tail1234.ts.net"), phase{state: stateNeedsFunnel}},
		{"443 not among the funnel ports",
			running(tailcfg.NodeCapMap{nodecap.HTTPS: nil, nodecap.Funnel: nil, nodecap.Cap(string(nodecap.FunnelPorts) + "?ports=8443"): nil}, "afar.tail1234.ts.net"),
			phase{state: stateNeedsFunnel}},
		{"capabilities but no certificate name yet", running(funnelCaps()), phase{state: stateNeedsFunnel}},
		{"ready", running(funnelCaps(), "afar.tail1234.ts.net."), phase{state: stateReady, domain: "afar.tail1234.ts.net"}},
		{"ready with a key that expires", withExpiry, phase{state: stateReady, domain: "afar.tail1234.ts.net", keyExpiry: &expiry}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := phaseOf(tt.st)
			if got.state != tt.want.state || got.loginURL != tt.want.loginURL || got.domain != tt.want.domain {
				t.Fatalf("phaseOf = %+v, want %+v", got, tt.want)
			}
			if (got.keyExpiry == nil) != (tt.want.keyExpiry == nil) || (got.keyExpiry != nil && !got.keyExpiry.Equal(*tt.want.keyExpiry)) {
				t.Fatalf("keyExpiry = %v, want %v", got.keyExpiry, tt.want.keyExpiry)
			}
		})
	}
}
