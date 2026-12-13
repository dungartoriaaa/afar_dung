package main

import (
	"bufio"
	"context"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestProxyForwardsToTheRelayWithTheCallerKnown(t *testing.T) {
	relay := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprintf(w, "%s %s host=%s fwd-host=%s fwd-proto=%s fwd-for=%s origin=%s",
			r.Method, r.URL.RequestURI(), r.Host, r.Header.Get("X-Forwarded-Host"), r.Header.Get("X-Forwarded-Proto"),
			r.Header.Get("X-Forwarded-For"), r.Header.Get("Origin"))
	}))
	defer relay.Close()
	relayAddr := strings.TrimPrefix(relay.URL, "http://")
	front := httptest.NewServer(relayProxy(relayAddr))
	defer front.Close()

	req, _ := http.NewRequest("GET", front.URL+"/v1/info?x=1", nil)
	req.Host = "afar.tail1234.ts.net"
	req.Header.Set("Origin", "https://app.example")
	req.Header.Set("X-Forwarded-For", "203.0.113.9") // A caller's own claim is dropped.
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(res.Body)
	res.Body.Close()
	want := "GET /v1/info?x=1 host=" + relayAddr + " fwd-host=afar.tail1234.ts.net fwd-proto=http fwd-for=127.0.0.1 origin=https://app.example"
	if string(body) != want {
		t.Fatalf("relay saw %q\nwant      %q", body, want)
	}
}

// stoppedRelay is an address on this computer that nothing answers, as while the relay restarts.
func stoppedRelay(t *testing.T) string {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	addr := ln.Addr().String()
	ln.Close()
	return addr
}

// browserAccept is what a browser asks for when a person opens a page.
const browserAccept = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"

// askThrough sends one request to url and says what came back.
func askThrough(t *testing.T, method, url, accept string) (*http.Response, string) {
	t.Helper()
	var body io.Reader
	if method == http.MethodPost {
		body = strings.NewReader(`{"x":1}`)
	}
	req, err := http.NewRequest(method, url, body)
	if err != nil {
		t.Fatal(err)
	}
	if accept != "" {
		req.Header.Set("Accept", accept)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	text, _ := io.ReadAll(res.Body)
	res.Body.Close()
	return res, string(text)
}

// The app and the mod read why a call failed from the JSON answer, whatever they ask for.
func TestProxySaysWhenTheRelayIsDown(t *testing.T) {
	front := httptest.NewServer(relayProxyWith(stoppedRelay(t), 0))
	defer front.Close()
	for _, c := range []struct{ method, accept string }{
		{"GET", ""}, {"GET", "*/*"}, {"GET", "application/json"}, {"POST", "application/json"}, {"POST", browserAccept},
	} {
		res, body := askThrough(t, c.method, front.URL+"/v1/info", c.accept)
		if res.StatusCode != http.StatusBadGateway || res.Header.Get("Content-Type") != "application/json" || body != `{"error":"relay-unreachable"}` {
			t.Fatalf("%s with Accept %q got %d %q, want 502 relay-unreachable", c.method, c.accept, res.StatusCode, body)
		}
	}
}

// A person who opens the relay's address while it restarts gets a page that
// tries again by itself, rather than JSON, and it tells them nothing about the relay.
func TestProxyShowsABrowserAPageWhileTheRelayIsDown(t *testing.T) {
	addr := stoppedRelay(t)
	front := httptest.NewServer(relayProxyWith(addr, 0))
	defer front.Close()
	for _, method := range []string{"GET", "HEAD"} {
		res, body := askThrough(t, method, front.URL+"/", browserAccept)
		h := res.Header
		if res.StatusCode != http.StatusServiceUnavailable || h.Get("Content-Type") != "text/html; charset=utf-8" ||
			h.Get("Cache-Control") != "no-store" || h.Get("Retry-After") == "" {
			t.Fatalf("%s got %d %v, want 503 HTML that is never kept", method, res.StatusCode, h)
		}
		if method == "HEAD" {
			continue
		}
		if !strings.Contains(body, `<meta http-equiv="refresh"`) {
			t.Fatalf("the page does not ask again by itself:\n%s", body)
		}
		for _, leak := range []string{"relay-unreachable", `{"error"`, addr, "127.0.0.1", "<script", "src=", "http://", "https://"} {
			if strings.Contains(body, leak) {
				t.Fatalf("the page holds %q:\n%s", leak, body)
			}
		}
	}
}

// The relay is back within the wait: a request that came in while it was
// down reaches it, body and all, rather than failing.
func TestProxyWaitsForARelayThatStartsAgain(t *testing.T) {
	addr := stoppedRelay(t)
	relay := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		fmt.Fprintf(w, "%s %s", r.Method, body)
	})}
	defer relay.Close()
	go func() {
		time.Sleep(300 * time.Millisecond)
		if ln, err := net.Listen("tcp", addr); err == nil {
			relay.Serve(ln)
		}
	}()
	front := httptest.NewServer(relayProxy(addr))
	defer front.Close()

	start := time.Now()
	res, body := askThrough(t, "POST", front.URL+"/v1/rooms/r/send", "application/json")
	if res.StatusCode != http.StatusOK || body != `POST {"x":1}` {
		t.Fatalf("got %d %q, want the relay's answer once it was back", res.StatusCode, body)
	}
	t.Logf("answered %v after it came in", time.Since(start).Round(time.Millisecond))
}

// While the relay restarts, the requests within Funnel's share wait for it,
// and one past the share is still answered at once rather than after the wait.
func TestProxyRefusesPastItsShareAtOnceWhileTheRelayIsDown(t *testing.T) {
	front := httptest.NewServer(relayProxy(stoppedRelay(t)))
	defer front.Close()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel() // Ends the requests that wait, so front closes at once.
	client := &http.Client{Transport: &http.Transport{}}
	defer client.CloseIdleConnections()

	const extra = 8
	codes := make(chan int, maxRelayConns+extra)
	for i := 0; i < maxRelayConns+extra; i++ {
		go func() {
			req, _ := http.NewRequestWithContext(ctx, "GET", front.URL+"/v1/info", nil)
			res, err := client.Do(req)
			if err != nil {
				codes <- 0
				return
			}
			io.Copy(io.Discard, res.Body)
			res.Body.Close()
			codes <- res.StatusCode
		}()
	}
	early := time.After(relayRestart / 2)
	for refused := 0; refused < extra; refused++ {
		select {
		case code := <-codes:
			if code != http.StatusBadGateway {
				t.Fatalf("a request past the share got %d, want 502", code)
			}
		case <-early:
			t.Fatalf("%d requests past the share were refused before the wait ended, want %d", refused, extra)
		}
	}
	select {
	case code := <-codes:
		t.Fatalf("a request within the share got %d, want it to wait for the relay", code)
	case <-time.After(300 * time.Millisecond):
	}
}

// A request that ends while it waits for the relay stops dialing it, or it
// would hold its place in Funnel's share for the whole wait.
func TestProxyStopsWaitingForTheRelayWhenTheRequestEnds(t *testing.T) {
	addr := stoppedRelay(t)
	front := httptest.NewServer(relayProxy(addr))
	defer front.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 150*time.Millisecond)
	defer cancel()
	req, _ := http.NewRequestWithContext(ctx, "GET", front.URL+"/v1/info", nil)
	if res, err := http.DefaultClient.Do(req); err == nil {
		res.Body.Close()
		t.Fatalf("got %d before the request ended, want it to wait for the relay", res.StatusCode)
	}
	time.Sleep(300 * time.Millisecond) // The proxy learns the request ended.

	ln, err := net.Listen("tcp", addr)
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	dialed := make(chan struct{}, 1)
	go func() {
		if conn, err := ln.Accept(); err == nil {
			conn.Close()
			dialed <- struct{}{}
		}
	}()
	select {
	case <-dialed:
		t.Fatal("the proxy still dialed the relay after the request ended")
	case <-time.After(2 * redialMost):
	}
}

// A long poll's answer reaches the phone as the relay writes it, not when it ends.
func TestProxyStreamsTheRelaysAnswerAsItComes(t *testing.T) {
	release := make(chan struct{})
	relay := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		io.WriteString(w, "first\n")
		w.(http.Flusher).Flush()
		<-release
		io.WriteString(w, "second\n")
	}))
	defer relay.Close()
	defer close(release)
	front := httptest.NewServer(relayProxy(strings.TrimPrefix(relay.URL, "http://")))
	defer front.Close()

	res, err := http.Get(front.URL + "/v1/rooms/r/poll")
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	line := make(chan string, 1)
	go func() {
		text, _ := bufio.NewReader(res.Body).ReadString('\n')
		line <- text
	}()
	select {
	case text := <-line:
		if text != "first\n" {
			t.Fatalf("got %q first", text)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("the relay's first line did not come through while it held the rest")
	}
}

// A relay that upgrades /v1/socket and echoes every line back, as a WebSocket would carry frames.
func echoUpgrade(t *testing.T) *httptest.Server {
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.EqualFold(r.Header.Get("Upgrade"), "websocket") {
			http.Error(w, "upgrade-required", http.StatusUpgradeRequired)
			return
		}
		conn, buf, err := w.(http.Hijacker).Hijack()
		if err != nil {
			t.Error(err)
			return
		}
		defer conn.Close()
		buf.WriteString("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n")
		buf.Flush()
		for {
			line, err := buf.ReadString('\n')
			if err != nil {
				return
			}
			buf.WriteString("echo " + line)
			buf.Flush()
		}
	}))
}

func TestProxyCarriesAWebSocketUpgradeBothWays(t *testing.T) {
	relay := echoUpgrade(t)
	defer relay.Close()
	front := httptest.NewServer(relayProxy(strings.TrimPrefix(relay.URL, "http://")))
	defer front.Close()

	conn, err := net.Dial("tcp", strings.TrimPrefix(front.URL, "http://"))
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	conn.SetDeadline(time.Now().Add(5 * time.Second))
	fmt.Fprint(conn, "GET /v1/socket HTTP/1.1\r\nHost: afar.tail1234.ts.net\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"+
		"Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n")
	reader := bufio.NewReader(conn)
	res, err := http.ReadResponse(reader, nil)
	if err != nil {
		t.Fatal(err)
	}
	if res.StatusCode != http.StatusSwitchingProtocols {
		t.Fatalf("status %d, want 101", res.StatusCode)
	}
	for _, line := range []string{"hello\n", "again\n"} {
		fmt.Fprint(conn, line)
		got, err := reader.ReadString('\n')
		if err != nil || got != "echo "+line {
			t.Fatalf("read %q (%v), want %q", got, err, "echo "+line)
		}
	}
}

// connCounter counts a test relay's open connections and the most it had at once.
type connCounter struct {
	mu        sync.Mutex
	open, max int
}

func (c *connCounter) track(_ net.Conn, state http.ConnState) {
	c.mu.Lock()
	defer c.mu.Unlock()
	switch state {
	case http.StateNew:
		c.open++
		c.max = max(c.max, c.open)
	case http.StateClosed, http.StateHijacked:
		c.open--
	}
}

func (c *connCounter) most() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.max
}

// Long polls from the internet fill Funnel's share of the relay and no more:
// the one past it is answered at once, and the relay keeps room for the computer.
func TestProxyHoldsAtMostItsShareOfTheRelay(t *testing.T) {
	hold := make(chan struct{})
	counter := &connCounter{}
	relay := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		<-hold
		io.WriteString(w, "{}")
	}))
	relay.Config.ConnState = counter.track
	relay.Start()
	defer relay.Close()
	front := httptest.NewServer(relayProxy(strings.TrimPrefix(relay.URL, "http://")))
	defer front.Close()
	client := &http.Client{Transport: &http.Transport{}}
	defer client.CloseIdleConnections()

	const extra = 8
	codes := make(chan int, maxRelayConns+extra)
	for i := 0; i < maxRelayConns+extra; i++ {
		go func() {
			res, err := client.Get(front.URL + "/v1/rooms/r/poll?wait=25")
			if err != nil {
				codes <- 0
				return
			}
			io.Copy(io.Discard, res.Body)
			res.Body.Close()
			codes <- res.StatusCode
		}()
	}
	refused := 0
	for refused < extra {
		select {
		case code := <-codes:
			if code != http.StatusBadGateway {
				t.Fatalf("a request past the cap got %d, want 502 at once", code)
			}
			refused++
		case <-time.After(5 * time.Second):
			close(hold)
			t.Fatalf("%d requests past the cap were refused, want %d; the relay had %d connections at once", refused, extra, counter.most())
		}
	}
	close(hold)
	for i := 0; i < maxRelayConns; i++ {
		if code := <-codes; code != http.StatusOK {
			t.Fatalf("a request within the cap got %d", code)
		}
	}
	if got := counter.most(); got > maxRelayConns {
		t.Fatalf("the relay had %d connections from Funnel at once, want at most %d", got, maxRelayConns)
	}
}

// upgrade opens a WebSocket through front, or says the status it got instead.
func upgrade(t *testing.T, front string) (net.Conn, int) {
	t.Helper()
	conn, err := net.Dial("tcp", front)
	if err != nil {
		t.Fatal(err)
	}
	conn.SetDeadline(time.Now().Add(5 * time.Second))
	fmt.Fprint(conn, "GET /v1/socket HTTP/1.1\r\nHost: afar.tail1234.ts.net\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"+
		"Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n")
	res, err := http.ReadResponse(bufio.NewReader(conn), nil)
	if err != nil {
		conn.Close()
		t.Fatal(err)
	}
	if res.StatusCode != http.StatusSwitchingProtocols {
		conn.Close()
		return nil, res.StatusCode
	}
	conn.SetDeadline(time.Time{})
	return conn, res.StatusCode
}

// An upgraded socket keeps its relay connection for hours, so it counts in
// Funnel's share until it closes, and frees its place when it does.
func TestProxyCountsOpenSocketsInItsShare(t *testing.T) {
	relay := echoUpgrade(t)
	defer relay.Close()
	front := httptest.NewServer(relayProxy(strings.TrimPrefix(relay.URL, "http://")))
	defer front.Close()
	addr := strings.TrimPrefix(front.URL, "http://")

	var sockets []net.Conn
	defer func() {
		for _, c := range sockets {
			c.Close()
		}
	}()
	for i := 0; i < maxRelayConns; i++ {
		conn, code := upgrade(t, addr)
		if conn == nil {
			t.Fatalf("socket %d got %d, want 101", i, code)
		}
		sockets = append(sockets, conn)
	}
	if conn, code := upgrade(t, addr); conn != nil || code != http.StatusBadGateway {
		if conn != nil {
			conn.Close()
		}
		t.Fatalf("a socket past the cap got %d, want 502", code)
	}
	sockets[0].Close()
	sockets = sockets[1:]
	waitFor(t, "the closed socket's place", func() bool {
		conn, _ := upgrade(t, addr)
		if conn != nil {
			sockets = append(sockets, conn)
		}
		return conn != nil
	})
}

func TestProxyLetsGoOfIdleAndSilentRelayConnections(t *testing.T) {
	tr := relayTransport(maxRelayConns, relayRestart)
	if tr.IdleConnTimeout != relayIdle || tr.MaxIdleConnsPerHost > 8 || tr.ResponseHeaderTimeout <= 25*time.Second {
		t.Fatalf("idle %v, kept idle %d, answer wait %v", tr.IdleConnTimeout, tr.MaxIdleConnsPerHost, tr.ResponseHeaderTimeout)
	}
	if tr.Proxy != nil {
		t.Fatal("the relay on this computer must never be reached through a proxy")
	}
}
