// Server locale per la copia offline: serve la cartella "sito" su http://127.0.0.1,
// con supporto Range (necessario a Safari per i video) e tipi MIME corretti su ogni sistema.
package main

import (
	"bytes"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

var mimeTypes = map[string]string{
	".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json",
	".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
	".gif": "image/gif", ".ico": "image/x-icon", ".avif": "image/avif", ".mp4": "video/mp4", ".webm": "video/webm",
	".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".otf": "font/otf", ".txt": "text/plain; charset=utf-8",
}

func findRoot() string {
	exe, _ := os.Executable()
	exe, _ = filepath.EvalSymlinks(exe)
	cwd, _ := os.Getwd()
	for _, d := range []string{filepath.Dir(exe), filepath.Dir(filepath.Dir(exe)), cwd} {
		if st, err := os.Stat(filepath.Join(d, "sito", "it", "index.html")); err == nil && !st.IsDir() {
			return filepath.Join(d, "sito")
		}
	}
	return ""
}

// The image proxy (/_ipx/) serves WebP/SVG under .jpg names: detect the real type from the bytes.
func sniff(file string) string {
	f, err := os.Open(file)
	if err != nil {
		return ""
	}
	defer f.Close()
	b := make([]byte, 512)
	n, _ := f.Read(b)
	b = b[:n]
	switch {
	case len(b) > 12 && string(b[0:4]) == "RIFF" && string(b[8:12]) == "WEBP":
		return "image/webp"
	case bytes.Contains(bytes.ToLower(b), []byte("<svg")):
		return "image/svg+xml"
	}
	return http.DetectContentType(b)
}

func main() {
	root := findRoot()
	if root == "" {
		fmt.Println("ERRORE: cartella \"sito\" non trovata accanto al programma.")
		pause()
		return
	}
	fs := http.FileServer(http.Dir(root))
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := path.Clean("/" + r.URL.Path)
		if strings.HasSuffix(r.URL.Path, "/") && p != "/" {
			p += "/" // Clean drops the trailing slash; FileServer needs it for directory indexes
		}
		if p == "/" {
			http.Redirect(w, r, "/it/", http.StatusFound)
			return
		}
		local := filepath.Join(root, filepath.FromSlash(p))
		st, err := os.Stat(local)
		if err != nil {
			fmt.Printf("  404  %s\n", r.URL.Path)
			http.NotFound(w, r)
			return
		}
		if !st.IsDir() {
			if strings.HasPrefix(p, "/_ipx/") {
				w.Header().Set("Content-Type", sniff(local))
			} else if t, ok := mimeTypes[strings.ToLower(filepath.Ext(p))]; ok {
				w.Header().Set("Content-Type", t)
			}
		}
		w.Header().Set("Cache-Control", "no-cache")
		r.URL.Path = p // "//" collapsed without a redirect
		fs.ServeHTTP(w, r)
	})

	var ln net.Listener
	var err error
	for port := 8080; port < 8200; port++ {
		if ln, err = net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", port)); err == nil {
			break
		}
	}
	if ln == nil {
		fmt.Println("ERRORE: nessuna porta libera tra 8080 e 8199.")
		pause()
		return
	}
	url := fmt.Sprintf("http://127.0.0.1:%d/it/", ln.Addr().(*net.TCPAddr).Port)
	fmt.Println("Copia offline attiva su:", url)
	fmt.Println("Cartella servita:", root)
	fmt.Println("Per fermarla chiudi questa finestra (o premi Ctrl+C).")
	if os.Getenv("NO_BROWSER") == "" {
		go func() { time.Sleep(400 * time.Millisecond); openBrowser(url) }()
	}
	if err := (&http.Server{Handler: handler}).Serve(ln); err != nil {
		fmt.Println("ERRORE:", err)
		pause()
	}
}

func openBrowser(url string) {
	switch runtime.GOOS {
	case "windows":
		exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
	case "darwin":
		exec.Command("open", url).Start()
	default:
		exec.Command("xdg-open", url).Start()
	}
}

func pause() {
	fmt.Println("Premi Invio per chiudere.")
	fmt.Scanln()
}
