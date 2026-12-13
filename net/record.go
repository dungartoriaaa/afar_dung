package main

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// afar-net up keeps its last state in the state folder and writes it again
// every beat, so afar-net status can answer without a running node and tell
// a live process from one that stopped or crashed.
const (
	recordFile = "afar-net.json"
	nodeFile   = "tailscaled.state"
	beatEvery  = 30 * time.Second
	freshFor   = 3 * beatEvery
)

type record struct {
	event
	// PublicURL is the last address the relay was published at; it stays the same across restarts.
	PublicURL string    `json:"publicUrl,omitempty"`
	PID       int       `json:"pid"`
	Updated   time.Time `json:"updated"`
}

// isLive reports whether the process that wrote rec still runs and holds the folder.
func (rec record) isLive(now time.Time) bool {
	return rec.State != stateStopped && now.Sub(rec.Updated) < freshFor && processAlive(rec.PID)
}

type recorder struct {
	dir string
	pid int
	now func() time.Time

	mu        sync.Mutex
	last      event
	publicURL string
}

func newRecorder(dir string) *recorder {
	return &recorder{dir: dir, pid: os.Getpid(), now: time.Now}
}

func (r *recorder) write(e event) {
	r.mu.Lock()
	r.last = e
	if e.State == stateReady {
		r.publicURL = e.URL
	}
	r.mu.Unlock()
	r.save()
}

// heartbeat writes the record again every beat until ctx ends.
func (r *recorder) heartbeat(ctx context.Context) {
	ticker := time.NewTicker(beatEvery)
	go func() {
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				r.save()
			}
		}
	}()
}

// save replaces the record in one step, readable by this user only.
func (r *recorder) save() {
	r.mu.Lock()
	rec := record{event: r.last, PublicURL: r.publicURL, PID: r.pid, Updated: r.now().UTC()}
	r.mu.Unlock()
	data, err := json.Marshal(rec)
	if err != nil {
		return
	}
	part := filepath.Join(r.dir, recordFile+".part")
	if err := os.WriteFile(part, data, 0o600); err != nil {
		return
	}
	if err := os.Rename(part, filepath.Join(r.dir, recordFile)); err != nil {
		os.Remove(part)
	}
}

func readRecord(dir string) (record, bool) {
	data, err := os.ReadFile(filepath.Join(dir, recordFile))
	if err != nil {
		return record{}, false
	}
	var rec record
	if json.Unmarshal(data, &rec) != nil {
		return record{}, false
	}
	return rec, true
}

func hasNodeState(dir string) bool {
	_, err := os.Stat(filepath.Join(dir, nodeFile))
	return err == nil
}

// currentStatus is what afar-net status prints: the live state while afar-net
// up runs, else stopped with the address it last had, or logged-out.
func currentStatus(dir string) event {
	running := false
	rec, ok := readRecord(dir)
	if ok && rec.isLive(time.Now()) {
		running = true
		e := rec.event
		e.Running = &running
		return e
	}
	if !hasNodeState(dir) {
		return event{State: stateLoggedOut, Running: &running}
	}
	return event{State: stateStopped, URL: rec.PublicURL, Running: &running}
}
