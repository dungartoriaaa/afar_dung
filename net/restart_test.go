package main

import (
	"bufio"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

// The relay on this computer is started again when Afar updates it: its
// sockets and held polls through Funnel end, and the phones dial again. These
// tests stand a relay on a fixed port, stop it with phones on it, and start it
// again on the same port, as its service does.

// restartable is a relay that answers /v1/info, holds /poll, and upgrades
// WebSockets; stop ends every connection it has, as its process exiting does.
type restartable struct {
	t     *testing.T
	addr  string
	mu    sync.Mutex
	ln    net.Listener
	conns map[net.Conn]bool
	quit  chan struct{}
}

func newRestartable(t *testing.T) *restartable {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	r := &restartable{t: t, addr: ln.Addr().String()}
	r.serve(ln)
	t.Cleanup(func() { r.stop(true) })
	return r
}

func (r *restartable) serve(ln net.Listener) {
	r.mu.Lock()
	r.ln, r.conns, r.quit = ln, map[net.Conn]bool{}, make(chan struct{})
	quit, conns := r.quit, r.conns
	r.mu.Unlock()
	// A connection this relay accepted as it stopped ends at once, as every
	// socket of a process gone does; stop ends the ones it had before.
	track := func(c net.Conn, state http.ConnState) {
		if state != http.StateNew && state != http.StateHijacked {
			return
		}
		r.mu.Lock()
		defer r.mu.Unlock()
		select {
		case <-quit:
			c.Close()
		default:
			conns[c] = true
		}
	}
	srv := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		switch {
		case req.URL.Path == "/v1/info":
			io.WriteString(w, `{"afar":1}`)
		case strings.HasSuffix(req.URL.Path, "/poll"):
			select {
			case <-quit:
			case <-time.After(3 * time.Second): // 25 s on the relay; shorter keeps the test quick.
				io.WriteString(w, `{"items":[]}`)
			}
		case strings.EqualFold(req.Header.Get("Upgrade"), "websocket"):
			conn, buf, err := w.(http.Hijacker).Hijack()
			if err != nil {
				return
			}
			track(conn, http.StateHijacked)
			buf.WriteString("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n")
			buf.Flush()
			io.Copy(io.Discard, buf) // Holds the socket until either side ends it.
		}
	}), ConnState: track}
	go srv.Serve(ln)
}

// stop ends every connection: abruptly (a reset, as Windows ends a killed
// process's sockets) or in order (a FIN, as a stopped process on macOS and
// Linux ends them).
func (r *restartable) stop(abrupt bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.ln == nil {
		return
	}
	r.ln.Close()
	close(r.quit)
	for c := range r.conns {
		if tcp, ok := c.(*net.TCPConn); ok && abrupt {
			tcp.SetLinger(0)
		}
		c.Close()
	}
	r.ln, r.conns = nil, nil
}

func (r *restartable) start() {
	ln, err := net.Listen("tcp", r.addr)
	if err != nil {
		r.t.Fatal(err)
	}
	r.serve(ln)
}

// silentSocket upgrades through front and then neither reads, writes nor
// closes: a phone that went to sleep or off the network with its socket open.
func silentSocket(t *testing.T, front string) net.Conn {
	t.Helper()
	conn, code := upgrade(t, front)
	if conn == nil {
		t.Fatalf("socket got %d, want 101", code)
	}
	t.Cleanup(func() { conn.Close() })
	return conn
}

func infoThrough(front string) int {
	client := &http.Client{Timeout: 2 * time.Second, Transport: &http.Transport{DisableKeepAlives: true}}
	res, err := client.Get("http://" + front + "/v1/info")
	if err != nil {
		return 0
	}
	io.Copy(io.Discard, res.Body)
	res.Body.Close()
	return res.StatusCode
}

// servesWithin says how long the proxy took to answer through front once the relay was back.
func servesWithin(t *testing.T, front string, limit time.Duration) time.Duration {
	t.Helper()
	start := time.Now()
	for infoThrough(front) != http.StatusOK {
		if time.Since(start) > limit {
			t.Fatalf("the relay answered, but nothing came through the proxy for %v", limit)
		}
		time.Sleep(20 * time.Millisecond)
	}
	return time.Since(start)
}

// Phones asleep fill Funnel's share of the relay with their sockets. The
// relay stops in order and starts again: each socket it ended must end for
// the phone too and give its place back, or nothing gets through again
// until those phones' connections time out, many minutes later.
func TestProxyServesAgainAfterTheRelayStartsAgainWithPhonesAsleep(t *testing.T) {
	for _, abrupt := range []bool{false, true} {
		relay := newRestartable(t)
		front := httptest.NewServer(relayProxy(relay.addr))
		addr := strings.TrimPrefix(front.URL, "http://")
		sockets := make([]net.Conn, 0, maxRelayConns)
		for i := 0; i < maxRelayConns; i++ {
			sockets = append(sockets, silentSocket(t, addr))
		}
		if code := infoThrough(addr); code != http.StatusBadGateway {
			t.Fatalf("with every place taken, /v1/info got %d, want 502 at once", code)
		}

		relay.stop(abrupt)
		relay.start()
		took := servesWithin(t, addr, 5*time.Second)
		t.Logf("abrupt stop %v: through the proxy %v after the relay was back", abrupt, took.Round(time.Millisecond))
		// Each phone learns its socket ended, so it dials again.
		for i, c := range sockets {
			c.SetReadDeadline(time.Now().Add(2 * time.Second))
			if _, err := c.Read(make([]byte, 1)); err == nil || isTimeout(err) {
				t.Fatalf("socket %d is still open after the relay ended it (%v)", i, err)
			}
		}
		front.Close()
	}
}

// A phone that keeps its socket: it dials again with the app's backoff
// whenever the socket ends, and says when it is back.
func phoneOn(t *testing.T, front string, stop <-chan struct{}, back chan<- struct{}) {
	backoff := []time.Duration{100 * time.Millisecond, 200 * time.Millisecond, 400 * time.Millisecond, 800 * time.Millisecond}
	for attempt := 0; ; {
		select {
		case <-stop:
			return
		default:
		}
		conn, err := net.Dial("tcp", front)
		if err == nil {
			conn.SetDeadline(time.Now().Add(5 * time.Second))
			io.WriteString(conn, "GET /v1/rooms/r/ws HTTP/1.1\r\nHost: afar.tail1234.ts.net\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"+
				"Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n")
			reader := bufio.NewReader(conn)
			res, err := http.ReadResponse(reader, nil)
			if err == nil && res.StatusCode == http.StatusSwitchingProtocols {
				attempt = 0
				back <- struct{}{}
				conn.SetDeadline(time.Time{})
				go func() { <-stop; conn.Close() }()
				io.Copy(io.Discard, reader) // Until the socket ends.
			}
			conn.Close()
		}
		select {
		case <-stop:
			return
		case <-time.After(backoff[min(attempt, len(backoff)-1)]):
		}
		attempt++
	}
}

// Phones on sockets and held polls, then the relay stops and starts again:
// everything is back through the proxy within seconds of the relay answering.
func TestProxyCarriesPhonesAndPollsAcrossARelayRestart(t *testing.T) {
	relay := newRestartable(t)
	front := httptest.NewServer(relayProxy(relay.addr))
	defer front.Close()
	addr := strings.TrimPrefix(front.URL, "http://")
	stop := make(chan struct{})
	defer close(stop)

	const phones, polls = 24, 16
	back := make(chan struct{}, 4*phones)
	for i := 0; i < phones; i++ {
		go phoneOn(t, addr, stop, back)
	}
	for i := 0; i < phones; i++ {
		<-back
	}
	client := &http.Client{Transport: &http.Transport{MaxIdleConnsPerHost: polls}}
	defer client.CloseIdleConnections()
	for i := 0; i < polls; i++ {
		go func() {
			for {
				select {
				case <-stop:
					return
				default:
				}
				res, err := client.Get(front.URL + "/v1/rooms/r/poll?wait=25")
				if err == nil {
					io.Copy(io.Discard, res.Body)
					res.Body.Close()
				}
				time.Sleep(50 * time.Millisecond)
			}
		}()
	}
	time.Sleep(200 * time.Millisecond) // The polls are held.

	relay.stop(true)
	time.Sleep(500 * time.Millisecond) // Phones and polls dial a relay that is not there.
	relay.start()
	took := servesWithin(t, addr, 5*time.Second)
	deadline := time.After(5 * time.Second)
	for i := 0; i < phones; i++ {
		select {
		case <-back:
		case <-deadline:
			t.Fatalf("%d of %d phones were back within 5 s", i, phones)
		}
	}
	t.Logf("through the proxy %v after the relay was back", took.Round(time.Millisecond))
}

// sendThrough posts through front once: a request that cannot be sent twice,
// so one that went out on a connection the relay had already ended fails.
func sendThrough(front string) int {
	client := &http.Client{Timeout: 2 * time.Second, Transport: &http.Transport{DisableKeepAlives: true}}
	res, err := client.Post("http://"+front+"/v1/rooms/r/send", "application/json", strings.NewReader(`{"x":1}`))
	if err != nil {
		return 0
	}
	io.Copy(io.Discard, res.Body)
	res.Body.Close()
	return res.StatusCode
}

// sendTogether posts n requests through front at once and says what each got.
func sendTogether(front string, n int) []int {
	codes := make([]int, n)
	var wg sync.WaitGroup
	for i := range codes {
		wg.Add(1)
		go func() { defer wg.Done(); codes[i] = sendThrough(front) }()
	}
	wg.Wait()
	return codes
}

// The proxy keeps a few connections to the relay idle between requests. Once
// the relay stopped, none of them is used again: every request after it is
// back goes out on a connection to the relay as it runs now.
func TestProxyNeverReusesAConnectionFromBeforeTheRelayStopped(t *testing.T) {
	for _, abrupt := range []bool{false, true} {
		relay := newRestartable(t)
		// A short wait for the relay, so the send while it is stopped is answered.
		front := httptest.NewServer(relayProxyWith(relay.addr, 200*time.Millisecond))
		addr := strings.TrimPrefix(front.URL, "http://")
		// Several at once leave as many connections idle as the proxy keeps.
		for _, code := range sendTogether(addr, 8) {
			if code != http.StatusOK {
				t.Fatalf("before the stop a send got %d", code)
			}
		}

		relay.stop(abrupt)
		if code := sendThrough(addr); code != http.StatusBadGateway {
			t.Fatalf("with the relay stopped a send got %d, want 502", code)
		}
		relay.start()
		for i, code := range sendTogether(addr, 8) {
			if code != http.StatusOK {
				t.Fatalf("abrupt stop %v: send %d after the relay was back got %d, want 200", abrupt, i, code)
			}
		}
		front.Close()
	}
}
