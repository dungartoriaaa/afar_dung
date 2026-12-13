package main

import (
	"encoding/json"
	"io"
	"sync"
)

// The states afar-net reports, one per JSON line.
const (
	stateStarting      = "starting"
	stateNeedsLogin    = "needs-login"
	stateNeedsApproval = "needs-approval"
	stateNeedsFunnel   = "needs-funnel"
	stateReady         = "ready"
	stateError         = "error"
	stateStopped       = "stopped"
	stateLoggedOut     = "logged-out"
)

// adminMachines is where a tailnet admin approves a machine or turns off its key expiry.
const adminMachines = "https://login.tailscale.com/admin/machines"

// event is one line of output. Only the fields a state needs are set.
type event struct {
	State string `json:"state"`
	// URL is the page to open for needs-login, needs-approval and needs-funnel,
	// and the relay's public address once ready.
	URL string `json:"url,omitempty"`
	// Text is Tailscale's own words about turning Funnel on, or a step under way.
	Text string `json:"text,omitempty"`
	// KeyExpiry is when this node must sign in again (RFC 3339); empty when its key never expires.
	KeyExpiry string `json:"keyExpiry,omitempty"`
	Error     string `json:"error,omitempty"`
	// Running is set by status: whether an afar-net up holds this state folder now.
	Running *bool `json:"running,omitempty"`
}

// printer writes events as JSON lines, one whole line at a time.
type printer struct {
	mu  sync.Mutex
	enc *json.Encoder
}

func newPrinter(w io.Writer) *printer {
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(false)
	return &printer{enc: enc}
}

func (p *printer) print(e event) {
	p.mu.Lock()
	defer p.mu.Unlock()
	_ = p.enc.Encode(e) // Nothing to do when the reader is gone.
}
