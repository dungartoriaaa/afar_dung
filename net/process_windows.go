//go:build windows

package main

import "golang.org/x/sys/windows"

// stillActive is what GetExitCodeProcess answers for a process that has not exited.
const stillActive = 259

// processAlive reports whether a process with this id runs. Opening it is
// not enough: an exited process stays openable while its parent holds it.
func processAlive(pid int) bool {
	if pid <= 0 {
		return false
	}
	h, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, uint32(pid))
	if err != nil {
		return false
	}
	defer windows.CloseHandle(h)
	var code uint32
	if err := windows.GetExitCodeProcess(h, &code); err != nil {
		return false
	}
	return code == stillActive
}
