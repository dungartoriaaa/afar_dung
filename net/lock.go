package main

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
)

// lockFile is held locked by the one afar-net that may use a state folder:
// up for as long as it runs, logout while it signs out. The OS drops the
// lock when the process ends, crashed or not, so it never goes stale. It is
// left in the folder: removing it could let a second lock start on a new file.
const lockFile = "afar-net.lock"

// errLocked says another afar-net holds the state folder.
var errLocked = errors.New("another afar-net holds the state folder")

// lockStateDir takes the state folder for this process until release is
// called, or answers errLocked at once when another process holds it.
func lockStateDir(dir string) (release func(), err error) {
	f, err := os.OpenFile(filepath.Join(dir, lockFile), os.O_RDWR|os.O_CREATE, 0o600)
	if err != nil {
		return nil, fmt.Errorf("could not open the state folder's lock: %w", err)
	}
	if err := lockExclusive(f); err != nil {
		f.Close()
		if errors.Is(err, errLocked) {
			return nil, err
		}
		return nil, fmt.Errorf("could not lock the state folder: %w", err)
	}
	return func() {
		unlock(f)
		f.Close()
	}, nil
}

// holder names the process that holds dir, as its record says, for an error message.
func holder(dir string) string {
	if rec, ok := readRecord(dir); ok && rec.PID > 0 {
		return fmt.Sprintf(" (process %d)", rec.PID)
	}
	return ""
}
