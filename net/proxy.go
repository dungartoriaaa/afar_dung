package main

import (
	"bufio"
	"context"
	"errors"
	"io"
	"log"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"strings"
	"sync"
	"time"
)

// The relay serves 256 connections at once and the computer's own
// connection is one of them, so Funnel traffic gets at most a quarter, idle
// and upgraded connections included: however many sockets come in from the
// internet, the computer always gets through.
const (
	maxRelayConns = 64
	// relayIdle is how long an unused connection to the relay is kept: it holds a relay slot.
	relayIdle = 30 * time.Second
	// relayAnswer bounds the wait for the relay's answer; it holds a poll 25 seconds at most.
	relayAnswer = time.Minute
	// relayRestart bounds how long a request waits for a relay that is not
	// listening: its service starts it again within a few seconds, and a
	// request served late beats one failed.
	relayRestart = 5 * time.Second
	// redialFirst and redialMost space the dials while it waits: soon enough
	// after the relay is back, and cheap while it is not.
	redialFirst = 50 * time.Millisecond
	redialMost  = 500 * time.Millisecond
	// pageRetry is how many seconds the page a browser gets meanwhile waits before it asks again.
	pageRetry = "3"
)

// errRelayBusy is a request over the cap: it fails at once, as relay-unreachable, rather than queueing.
var errRelayBusy = errors.New("every connection Funnel may hold to the relay is in use")

// newRelayServer forwards every request that comes in over Funnel to the
// relay on this computer, WebSocket upgrades included (httputil.ReverseProxy
// passes a 101 answer through and then copies both ways).
//
// The relay sees itself asked as its loopback address, with the public name
// in X-Forwarded-Host and the phone's address in X-Forwarded-For: a relay
// that only answers requests for its own loopback address keeps working.
func newRelayServer(relay string) *http.Server {
	return &http.Server{
		Handler:           relayProxy(relay),
		ReadHeaderTimeout: 10 * time.Second,
		// No write timeout: a phone's WebSocket stays open for hours.
		IdleTimeout: 2 * time.Minute,
		ErrorLog:    log.New(io.Discard, "", 0),
	}
}

func relayProxy(relay string) http.Handler {
	return relayProxyWith(relay, relayRestart)
}

// relayProxyWith waits up to wait for a relay that is not listening.
func relayProxyWith(relay string, wait time.Duration) http.Handler {
	target := &url.URL{Scheme: "http", Host: relay}
	transport := relayTransport(maxRelayConns, wait)
	proxy := &httputil.ReverseProxy{
		Rewrite: func(r *httputil.ProxyRequest) {
			r.SetURL(target)
			r.SetXForwarded()
		},
		Transport: transport,
		// Long polls and streamed answers reach the phone as they come.
		FlushInterval: -1,
		ErrorLog:      log.New(io.Discard, "", 0),
		ErrorHandler: func(w http.ResponseWriter, r *http.Request, _ error) {
			// The relay may have stopped: a connection kept from before is
			// never offered to the next request, which dials the relay anew.
			// This also ends the wait of a dial whose request has ended.
			transport.CloseIdleConnections()
			if wantsPage(r) {
				writeRetryPage(w)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusBadGateway)
			io.WriteString(w, `{"error":"relay-unreachable"}`)
		},
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		proxy.ServeHTTP(closeBoth{w}, r)
	})
}

// wantsPage says a person's browser is opening a page: only a navigation
// asks for text/html (fetch, the app, the mod and WebSockets ask for */*,
// JSON or nothing), and only a GET or HEAD is safe for the page to repeat.
// Everything else keeps the JSON answer the app and the mod read.
func wantsPage(r *http.Request) bool {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		return false
	}
	for _, accept := range r.Header.Values("Accept") {
		if strings.Contains(strings.ToLower(accept), "text/html") {
			return true
		}
	}
	return false
}

// writeRetryPage answers a browser while the relay is not answering: a page
// that asks again by itself, says nothing about the relay, loads nothing,
// and is never kept.
func writeRetryPage(w http.ResponseWriter) {
	h := w.Header()
	h.Set("Content-Type", "text/html; charset=utf-8")
	h.Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Cache-Control", "no-store")
	h.Set("Retry-After", pageRetry)
	w.WriteHeader(http.StatusServiceUnavailable)
	io.WriteString(w, retryPage)
}

// retryPage looks like the relay's own home page (relay/src/home.ts).
const retryPage = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta http-equiv="refresh" content="` + pageRetry + `">
<title>Afar relay</title>
<style>
:root{--bg:#f7f6f3;--ink:#1c1b19;--muted:#6d6a64}
@media (prefers-color-scheme:dark){:root{--bg:#141413;--ink:#eceae5;--muted:#9a978f}}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--muted);font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:30rem;padding:2rem}
h1{margin:0 0 1rem;color:var(--ink);font-size:1.5rem;font-weight:600;letter-spacing:-0.01em}
p{margin:0 0 .5rem}
</style>
</head>
<body>
<main>
<h1>Back in a few seconds</h1>
<p>The Afar relay is not answering right now, most often because it is restarting.</p>
<p>This page tries again by itself.</p>
</main>
</body>
</html>
`

// closeBoth hands ReverseProxy the phone's connection without CloseWrite.
// When the relay ends an upgraded socket (it stopped, or closed the socket
// itself), ReverseProxy would only half-close the phone's side and wait for
// the phone to close its own; a phone asleep or gone never does, and the
// socket would keep its relay slot. Without CloseWrite it closes the
// phone's side whole, so the socket ends both ways and frees its slot.
type closeBoth struct{ http.ResponseWriter }

// Unwrap keeps Flush and the rest of http.ResponseController working.
func (w closeBoth) Unwrap() http.ResponseWriter { return w.ResponseWriter }

func (w closeBoth) Hijack() (net.Conn, *bufio.ReadWriter, error) {
	conn, rw, err := http.NewResponseController(w.ResponseWriter).Hijack()
	if err != nil {
		return nil, nil, err
	}
	return wholeConn{conn}, rw, nil
}

// wholeConn is a net.Conn that offers only a whole Close, not CloseWrite.
type wholeConn struct{ net.Conn }

// relayTransport holds at most limit connections to the relay at once. The
// cap is on the dial, so it counts every connection until it closes: a
// WebSocket's too, which the transport stops counting once it is upgraded.
// A dial the relay refuses is tried again for up to wait.
func relayTransport(limit int, wait time.Duration) *http.Transport {
	slots := &connSlots{free: make(chan struct{}, limit), dialer: &net.Dialer{Timeout: 5 * time.Second}, wait: wait}
	return &http.Transport{
		DialContext:           slots.dial,
		MaxIdleConnsPerHost:   4,
		IdleConnTimeout:       relayIdle,
		ResponseHeaderTimeout: relayAnswer,
	}
}

type connSlots struct {
	free   chan struct{} // one value per open connection
	dialer *net.Dialer
	wait   time.Duration
}

// dial takes a slot before it dials, so a request over the cap fails at once
// and never waits for the relay; one that waits keeps its slot meanwhile.
func (s *connSlots) dial(ctx context.Context, network, addr string) (net.Conn, error) {
	select {
	case s.free <- struct{}{}:
	default:
		return nil, errRelayBusy
	}
	conn, err := s.dialRelay(ctx, network, addr)
	if err != nil {
		<-s.free
		return nil, err
	}
	return &slotConn{Conn: conn, release: func() { <-s.free }}, nil
}

// dialRelay dials again while the relay is not listening, as while its
// service starts it again, until it answers or s.wait has passed. Nothing
// has been sent to it yet, so a request of any method may wait this way.
//
// The relay is on loopback: a dial that fails without timing out means
// nothing listens there. A timeout has already waited its own time.
//
// The transport dials apart from the request, so a request that ends does
// not cancel ctx itself: it reaches ErrorHandler, whose
// CloseIdleConnections does.
func (s *connSlots) dialRelay(ctx context.Context, network, addr string) (net.Conn, error) {
	deadline := time.Now().Add(s.wait)
	for pause := redialFirst; ; pause = min(2*pause, redialMost) {
		conn, err := s.dialer.DialContext(ctx, network, addr)
		if err == nil || ctx.Err() != nil || isTimeout(err) || time.Until(deadline) < pause {
			return conn, err
		}
		select {
		case <-ctx.Done():
			return nil, err
		case <-time.After(pause):
		}
	}
}

func isTimeout(err error) bool {
	var ne net.Error
	return errors.As(err, &ne) && ne.Timeout()
}

// slotConn gives its slot back when it closes, once however often Close is called.
type slotConn struct {
	net.Conn
	once    sync.Once
	release func()
}

func (c *slotConn) Close() error {
	err := c.Conn.Close()
	c.once.Do(c.release)
	return err
}
