package main

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestLicenceFilesAreTheNoticesAtTheRoot(t *testing.T) {
	dir := t.TempDir()
	for name, text := range map[string]string{
		"LICENSE": "BSD", "NOTICE.txt": "Apache notice", "PATENTS": "grant", "COPYING.md": "GPL? no", "license.go": "package x",
		"README.md": "readme",
	} {
		os.WriteFile(filepath.Join(dir, name), []byte(text), 0o600)
	}
	os.MkdirAll(filepath.Join(dir, "LICENSES"), 0o700) // A folder is not a file to copy.
	files, err := licenceFiles(dir)
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, f := range files {
		names = append(names, f.name)
	}
	if got := strings.Join(names, ","); got != "COPYING.md,LICENSE,NOTICE.txt,PATENTS" {
		t.Fatalf("picked %s", got)
	}
}

func TestNoticesHoldEachModulesFilesUnderItsName(t *testing.T) {
	var out bytes.Buffer
	err := write(&out, []section{
		{title: "Go standard library go1.27.4", files: []file{{name: "LICENSE", text: []byte("Copyright The Go Authors.\r\n\r\n")}}},
		{title: "tailscale.com v1.106.4", files: []file{{name: "LICENSE", text: []byte("BSD 3-Clause")}}},
	})
	if err != nil {
		t.Fatal(err)
	}
	text := out.String()
	for _, want := range []string{
		"Third-party notices for afar-net\n",
		rule + "\nGo standard library go1.27.4\n\n--- LICENSE ---\n\nCopyright The Go Authors.\n",
		rule + "\ntailscale.com v1.106.4\n\n--- LICENSE ---\n\nBSD 3-Clause\n",
	} {
		if !strings.Contains(text, want) {
			t.Fatalf("notices lack %q:\n%s", want, text)
		}
	}
	if strings.Contains(text, "\r") {
		t.Fatal("notices keep Windows line ends")
	}
}

func TestUniqueSortsAndDropsRepeats(t *testing.T) {
	got := unique([]string{"tailscale.com@v1.106.4", "golang.org/x/sys@v0.50.0", "tailscale.com@v1.106.4"})
	if strings.Join(got, " ") != "golang.org/x/sys@v0.50.0 tailscale.com@v1.106.4" {
		t.Fatalf("unique = %v", got)
	}
}
