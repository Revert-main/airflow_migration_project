// Probe: does filepath.EvalSymlinks succeed through a directory symlink?
// Usage: symprobe.exe <root-path>
// Prints EvalSymlinks result; exit 0 = PASS (path evaluates), 1 = FAIL.
// Built once, run elevated to test paths that need symlink privilege.
package main

import (
	"fmt"
	"os"
	"path/filepath"
)

func main() {
	if len(os.Args) < 2 {
		fmt.Println("usage: symprobe <path>")
		os.Exit(2)
	}
	p := os.Args[1]

	ev, err := filepath.EvalSymlinks(p)
	fmt.Printf("EvalSymlinks(%q)\n  -> %q\n  err=%v\n", p, ev, err)

	// deep open through the path (manifest is the real ollama target)
	deep := filepath.Join(p, "manifests", "registry.ollama.ai", "library", "qwen3.5", "4b")
	f, oerr := os.Open(deep)
	fmt.Printf("Open(deep manifest) err=%v\n", oerr)
	if f != nil {
		st, _ := f.Stat()
		fmt.Printf("  size=%d\n", st.Size())
		f.Close()
	}

	if err != nil {
		os.Exit(1)
	}
	os.Exit(0)
}
