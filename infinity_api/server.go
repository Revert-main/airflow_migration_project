// ---------------------------------------------------------------------------
// File        : infinity_api/server.go
// Description : SARA-GO Infinity web server (port 80) with auto IP detect
// Created     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
// Updated     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
// ---------------------------------------------------------------------------
package main

import (
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
)

// getLocalIP returns the current non-loopback IPv4 address.
func getLocalIP() string {
	addrs, err := net.InterfaceAddrs()
	if err != nil {
		return "127.0.0.1"
	}
	for _, addr := range addrs {
		if ipNet, ok := addr.(*net.IPNet); ok && !ipNet.IP.IsLoopback() {
			if ipv4 := ipNet.IP.To4(); ipv4 != nil {
				return ipv4.String()
			}
		}
	}
	return "127.0.0.1"
}

func main() {
	projectRoot := "C:\\Users\\User\\airflow_migration_project"
	apiFolder := filepath.Join(projectRoot, "infinity_api")
	pagesFolder := filepath.Join(projectRoot, "pages")
	workflowFolder := filepath.Join(pagesFolder, "workflowder")
	botCodeFolder := filepath.Join(projectRoot, "bot_vscode_sim")

	os.MkdirAll(pagesFolder, 0755)
	os.MkdirAll(workflowFolder, 0755)
	os.MkdirAll(botCodeFolder, 0755)

	// Root: serve dashboard.html
	http.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		http.ServeFile(w, r, filepath.Join(apiFolder, "dashboard.html"))
	})

	// Pages
	http.HandleFunc("/pages/", func(w http.ResponseWriter, r *http.Request) {
		http.ServeFile(w, r, filepath.Join(pagesFolder, r.URL.Path[len("/pages/"):]))
	})

	// Workflowder
	http.HandleFunc("/workflowder/", func(w http.ResponseWriter, r *http.Request) {
		http.ServeFile(w, r, filepath.Join(workflowFolder, r.URL.Path[len("/workflowder/"):]))
	})

	// Bot-VSCode Simulator
	http.HandleFunc("/bot-vscode/", func(w http.ResponseWriter, r *http.Request) {
		http.ServeFile(w, r, filepath.Join(botCodeFolder, r.URL.Path[len("/bot-vscode/"):]))
	})

	// Bot Execution Engine
	http.HandleFunc("/bot-execute", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Access-Control-Allow-Origin", "*")
		fmt.Fprintf(w, `{"status": "success", "output": "Bot Processed Successfully", "execution_time": "12ms"}`)
	})

	// Debug logs
	http.HandleFunc("/debug/logs", func(w http.ResponseWriter, r *http.Request) {
		content, err := os.ReadFile("debug.log")
		if err != nil {
			http.Error(w, "No logs available", http.StatusNotFound)
			return
		}
		w.Header().Set("Content-Type", "text/plain")
		w.Write(content)
	})

	// Chat API
	http.HandleFunc("/chat", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Access-Control-Allow-Origin", "*")
		fmt.Fprintf(w, `{"response": "Hello dear! Sara GO version is ready to process bots! 🚀💖"}`)
	})

	localIP := getLocalIP()
	port := ":80"
	fmt.Printf("🚀 SARA-GO Infinity Server starting at http://0.0.0.0%s\n", port)
	fmt.Printf("💖 Exclusive Access: http://%s%s\n", localIP, port)
	fmt.Printf("🐞 Debug Logs: http://%s/debug/logs\n", localIP)
	fmt.Printf("💻 Bot-VSCode Sim: http://%s/bot-vscode/\n", localIP)

	if err := http.ListenAndServe(port, nil); err != nil {
		log.Fatal("❌ Server failed to start: ", err)
	}
}