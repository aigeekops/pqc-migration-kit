package main

import (
	"crypto/x509"
	"encoding/json"
	"errors"
	"io"
	"net"
	"os"
	"syscall/js"
	"time"
)

// The Worker supplies one already-open socket to its configured site. Go owns TLS and HTTP on it.
type socket struct {
	bridge  js.Value
	pending []byte
}

func wait(promise js.Value) (js.Value, error) {
	type outcome struct {
		value js.Value
		err   error
	}
	ch := make(chan outcome, 1)
	done := js.FuncOf(func(_ js.Value, args []js.Value) any { ch <- outcome{value: args[0]}; return nil })
	fail := js.FuncOf(func(_ js.Value, _ []js.Value) any { ch <- outcome{err: errors.New("socket I/O failed")}; return nil })
	defer done.Release()
	defer fail.Release()
	promise.Call("then", done, fail)
	reply := <-ch
	return reply.value, reply.err
}

func (s *socket) Read(p []byte) (int, error) {
	for len(s.pending) == 0 {
		chunk, err := wait(s.bridge.Call("read"))
		if err != nil {
			return 0, err
		}
		if chunk.IsNull() {
			return 0, io.EOF
		}
		s.pending = make([]byte, chunk.Get("byteLength").Int())
		js.CopyBytesToGo(s.pending, chunk)
	}
	n := copy(p, s.pending)
	s.pending = s.pending[n:]
	return n, nil
}
func (s *socket) Write(p []byte) (int, error) {
	chunk := js.Global().Get("Uint8Array").New(len(p))
	js.CopyBytesToJS(chunk, p)
	if _, err := wait(s.bridge.Call("write", chunk)); err != nil {
		return 0, err
	}
	return len(p), nil
}

// The Worker closes the TCP stream at the request deadline, including pending reads.
func (s *socket) Close() error                     { return nil }
func (s *socket) LocalAddr() net.Addr              { return &net.TCPAddr{} }
func (s *socket) RemoteAddr() net.Addr             { return &net.TCPAddr{} }
func (s *socket) SetDeadline(time.Time) error      { return nil }
func (s *socket) SetReadDeadline(time.Time) error  { return nil }
func (s *socket) SetWriteDeadline(time.Time) error { return nil }

func main() {
	bridge := js.Global().Get(os.Args[1])
	roots := x509.NewCertPool()
	output := result{Error: "service_error"}
	if roots.AppendCertsFromPEM([]byte(bridge.Get("roots").String())) {
		output = check(&socket{bridge: bridge}, bridge.Get("host").String(), roots)
	}
	data, _ := json.Marshal(output)
	bridge.Set("result", string(data))
}
