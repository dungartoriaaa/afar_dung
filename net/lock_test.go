package main

import (
	"bufio"
	"context"
	"errors"
	"io"
	"os"
	"os/exec"
	"sync/atomic"
	"testing"
	"time"

	"tailscale.com/types/logger"
)

// Two afar-net up started on one folder at the same moment: one runs, the
// other is refused at once, every time.
func TestOnlyOneUpRunsOnAFolder(t *testing.T) {
	fast := timing{waitEvery: time.Millisecond, readyEvery: time.Millisecond, loginNudge: time.Second}
	for i := 0; i < 50; i++ {
		dir := t.TempDir()
		var starts atomic.Int32
		start := func(string, string, logger.Logf) (node, error) {
			starts.Add(1)
			f := &fakeNode{}
			f.setStatuses(needsLogin("https://login.tailscale.com/a/x"))
			return f, nil
		}
		ctx, cancel := context.WithCancel(context.Background())
		gate := make(chan struct{})
		errs := make(chan error, 2)
		for j := 0; j < 2; j++ {
			go func() {
				<-gate
				errs <- serveWith(ctx, upConfig{relay: "127.0.0.1:1", dir: dir, hostname: "afar"}, newPrinter(io.Discard), nil, start, fast)
			}()
		}
		close(gate)
		select {
		case err := <-errs:
			if err == nil {
				t.Fatal("an afar-net up stopped on its own")
			}
		case <-time.After(5 * time.Second):
			cancel()
			t.Fatalf("try %d: both afar-net up run on one folder (%d nodes started)", i, starts.Load())
		}
		cancel()
		if err := <-errs; err != nil {
			t.Fatal(err)
		}
		if starts.Load() != 1 {
			t.Fatalf("try %d: %d nodes started, want 1", i, starts.Load())
		}
	}
}

func TestLockIsFreedWhenItsHolderLetsGo(t *testing.T) {
	dir := t.TempDir()
	release, err := lockStateDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := lockStateDir(dir); !errors.Is(err, errLocked) {
		t.Fatalf("second lock: %v, want errLocked", err)
	}
	release()
	again, err := lockStateDir(dir)
	if err != nil {
		t.Fatalf("lock after release: %v", err)
	}
	again()
}

// TestLockHelperProcess holds the lock of AFAR_NET_LOCK_DIR until its stdin closes.
func TestLockHelperProcess(t *testing.T) {
	dir := os.Getenv("AFAR_NET_LOCK_DIR")
	if dir == "" {
		t.Skip("run by TestLockHoldsAcrossProcesses")
	}
	release, err := lockStateDir(dir)
	if err != nil {
		os.Stdout.WriteString("failed " + err.Error() + "\n")
		os.Exit(1)
	}
	defer release()
	os.Stdout.WriteString("locked\n")
	io.Copy(io.Discard, os.Stdin)
	os.Exit(0) // Without releasing: the OS drops the lock with the process.
}

func TestLockHoldsAcrossProcesses(t *testing.T) {
	dir := t.TempDir()
	cmd := exec.Command(os.Args[0], "-test.run=^TestLockHelperProcess$")
	cmd.Env = append(os.Environ(), "AFAR_NET_LOCK_DIR="+dir)
	stdin, _ := cmd.StdinPipe()
	stdout, _ := cmd.StdoutPipe()
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	line, _ := bufio.NewReader(stdout).ReadString('\n')
	if line != "locked\n" {
		stdin.Close()
		cmd.Wait()
		t.Fatalf("helper said %q", line)
	}
	if _, err := lockStateDir(dir); !errors.Is(err, errLocked) {
		t.Fatalf("lock held by another process: %v, want errLocked", err)
	}
	stdin.Close()
	cmd.Wait()
	release, err := lockStateDir(dir)
	if err != nil {
		t.Fatalf("lock after its holder exited: %v", err)
	}
	release()
}
