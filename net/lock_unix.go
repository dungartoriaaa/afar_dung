//go:build !windows

package main

import (
	"errors"
	"os"
	"syscall"
)

// lockExclusive takes f's lock without waiting. flock locks belong to the
// open file, so a second open of the same file is refused even in this process.
func lockExclusive(f *os.File) error {
	err := syscall.Flock(int(f.Fd()), syscall.LOCK_EX|syscall.LOCK_NB)
	if errors.Is(err, syscall.EWOULDBLOCK) {
		return errLocked
	}
	return err
}

func unlock(f *os.File) { syscall.Flock(int(f.Fd()), syscall.LOCK_UN) }
