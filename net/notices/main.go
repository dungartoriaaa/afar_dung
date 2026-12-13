// Command notices writes the third-party notices afar-net's release ships
// beside its binaries: the licence of the Go standard library, and every
// licence file of each module afar-net links on any target the release
// builds. Run it from net/:
//
//	go run ./notices > THIRD_PARTY_NOTICES-afar-net.txt
//
// It fails when a linked module has no licence file at its root, so no new
// dependency ships without its notice.
package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
)

// targets are the systems .github/workflows/release-core.yml builds afar-net for.
var targets = []string{"windows/amd64", "windows/arm64", "darwin/amd64", "darwin/arm64", "linux/amd64", "linux/arm64"}

// buildTags are the release build's: they change what is linked.
const buildTags = "ts_omit_logtail"

// licencePrefixes start the names of the files a module's notice is made of.
var licencePrefixes = []string{"LICENSE", "LICENCE", "COPYING", "NOTICE", "PATENTS"}

// section is one part of the notices: a name and the files that make its notice.
type section struct {
	title string
	files []file
}

type file struct {
	name string
	text []byte
}

func main() {
	if err := run(os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, "notices:", err)
		os.Exit(1)
	}
}

func run(w io.Writer) error {
	var linked []string
	for _, target := range targets {
		mods, err := linkedOn(target)
		if err != nil {
			return err
		}
		linked = append(linked, mods...)
	}
	dirs, err := download(unique(linked))
	if err != nil {
		return err
	}
	goroot, err := goEnv("GOROOT")
	if err != nil {
		return err
	}
	goVersion, err := goEnv("GOVERSION")
	if err != nil {
		return err
	}
	std, err := licenceFiles(goroot)
	if err != nil || len(std) == 0 {
		return fmt.Errorf("no licence for the Go standard library in %s (%v)", goroot, err)
	}
	sections := []section{{title: "Go standard library " + goVersion, files: std}}
	for _, mod := range unique(linked) {
		files, err := licenceFiles(dirs[mod])
		if err != nil {
			return fmt.Errorf("%s: %w", mod, err)
		}
		if len(files) == 0 {
			return fmt.Errorf("%s has no licence file at its root: add its notice by hand before shipping it", mod)
		}
		sections = append(sections, section{title: strings.Replace(mod, "@", " ", 1), files: files})
	}
	return write(w, sections)
}

// linkedOn lists the modules, as path@version, that afar-net links on one GOOS/GOARCH target.
func linkedOn(target string) ([]string, error) {
	goos, goarch, ok := strings.Cut(target, "/")
	if !ok {
		return nil, fmt.Errorf("%q is not GOOS/GOARCH", target)
	}
	cmd := exec.Command("go", "list", "-deps", "-tags", buildTags,
		"-f", "{{with .Module}}{{if not .Main}}{{.Path}}@{{.Version}}{{end}}{{end}}", ".")
	cmd.Env = append(os.Environ(), "GOOS="+goos, "GOARCH="+goarch, "CGO_ENABLED=0")
	out, err := output(cmd)
	if err != nil {
		return nil, fmt.Errorf("listing what %s links: %w", target, err)
	}
	return lines(out), nil
}

// download fetches the modules into the module cache, if they are not there yet, and says where each is.
func download(mods []string) (map[string]string, error) {
	out, err := output(exec.Command("go", append([]string{"mod", "download", "-json"}, mods...)...))
	if err != nil {
		return nil, fmt.Errorf("downloading the modules: %w", err)
	}
	dirs := map[string]string{}
	dec := json.NewDecoder(bytes.NewReader(out))
	for {
		var m struct{ Path, Version, Dir, Error string }
		if err := dec.Decode(&m); errors.Is(err, io.EOF) {
			break
		} else if err != nil {
			return nil, err
		}
		if m.Error != "" || m.Dir == "" {
			return nil, fmt.Errorf("%s@%s is not in the module cache: %s", m.Path, m.Version, m.Error)
		}
		dirs[m.Path+"@"+m.Version] = m.Dir
	}
	return dirs, nil
}

func goEnv(name string) (string, error) {
	out, err := output(exec.Command("go", "env", name))
	return strings.TrimSpace(string(out)), err
}

func output(cmd *exec.Cmd) ([]byte, error) {
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	out, err := cmd.Output()
	if err != nil {
		return nil, fmt.Errorf("%v: %s", err, strings.TrimSpace(stderr.String()))
	}
	return out, nil
}

// licenceFiles reads the licence, notice and patent files at the root of dir, in name order.
func licenceFiles(dir string) ([]file, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	var files []file
	for _, entry := range entries {
		if !entry.Type().IsRegular() || !isLicence(entry.Name()) {
			continue
		}
		text, err := os.ReadFile(filepath.Join(dir, entry.Name()))
		if err != nil {
			return nil, err
		}
		files = append(files, file{name: entry.Name(), text: text})
	}
	sort.Slice(files, func(i, j int) bool { return files[i].name < files[j].name })
	return files, nil
}

func isLicence(name string) bool {
	if strings.HasSuffix(name, ".go") {
		return false // Code that prints a licence is not one.
	}
	upper := strings.ToUpper(name)
	for _, prefix := range licencePrefixes {
		if strings.HasPrefix(upper, prefix) {
			return true
		}
	}
	return false
}

const rule = "================================================================================"

func write(w io.Writer, sections []section) error {
	out := bufio.NewWriter(w)
	fmt.Fprintln(out, "Third-party notices for afar-net")
	fmt.Fprintln(out)
	fmt.Fprintln(out, "afar-net, Afar's built-in Tailscale node, is written in Go. Its binaries")
	fmt.Fprintln(out, "contain the Go standard library and the modules below, each linked on at")
	fmt.Fprintln(out, "least one of the systems it is released for. Each section holds the")
	fmt.Fprintln(out, "licence files the module ships, unchanged.")
	for _, s := range sections {
		fmt.Fprintf(out, "\n%s\n%s\n", rule, s.title)
		for _, f := range s.files {
			fmt.Fprintf(out, "\n--- %s ---\n\n", f.name)
			text := strings.ReplaceAll(string(f.text), "\r\n", "\n")
			out.WriteString(strings.TrimRight(text, "\n") + "\n")
		}
	}
	return out.Flush()
}

func lines(out []byte) []string {
	var got []string
	for _, line := range strings.Split(string(out), "\n") {
		if line = strings.TrimSpace(line); line != "" {
			got = append(got, line)
		}
	}
	return got
}

// unique sorts names and drops repeats.
func unique(names []string) []string {
	seen := map[string]bool{}
	var out []string
	for _, n := range names {
		if !seen[n] {
			seen[n] = true
			out = append(out, n)
		}
	}
	sort.Strings(out)
	return out
}
