package main

import (
	"bufio"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"math/big"
	"net"
	"strings"
	"testing"
	"time"
)

func measureFixture(t *testing.T, host, response string) result {
	t.Helper()
	pub, key, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	template := &x509.Certificate{SerialNumber: big.NewInt(1), DNSNames: []string{"shop.example"},
		NotBefore: time.Now().Add(-time.Hour), NotAfter: time.Now().Add(time.Hour)}
	der, err := x509.CreateCertificate(rand.Reader, template, template, pub, key)
	if err != nil {
		t.Fatal(err)
	}
	leaf, err := x509.ParseCertificate(der)
	if err != nil {
		t.Fatal(err)
	}
	roots := x509.NewCertPool()
	roots.AddCert(leaf)
	src, peer := net.Pipe()
	defer src.Close()
	_ = src.SetDeadline(time.Now().Add(3 * time.Second))
	go func() {
		defer peer.Close()
		server := tls.Server(peer, &tls.Config{Certificates: []tls.Certificate{{Certificate: [][]byte{der}, PrivateKey: key}}})
		reader := bufio.NewReader(server)
		request, err := reader.ReadString('\n')
		if err != nil {
			return
		}
		if request != "GET / HTTP/1.1\r\n" {
			t.Errorf("unexpected request %q", request)
			return
		}
		for {
			header, err := reader.ReadString('\n')
			if err != nil {
				return
			}
			if header == "\r\n" {
				break
			}
		}
		_, _ = server.Write([]byte(response))
	}()
	return check(src, host, roots)
}

func TestSameConnection(t *testing.T) {
	for _, tc := range []struct {
		status string
		want   int
	}{{"302 Found", 302}, {"404 Not Found", 404}} {
		f := measureFixture(t, "shop.example", "HTTP/1.1 103 Early Hints\r\n\r\nHTTP/1.1 "+tc.status+"\r\n\r\n")
		if f.Error != "" || f.HTTPStatus != tc.want || f.Protocol != "TLS 1.3" || f.Group == "" || f.Cipher == "" {
			t.Fatalf("%+v", f)
		}
	}
}

func TestPartialAndInvalidEvidence(t *testing.T) {
	if f := measureFixture(t, "wrong.example", "HTTP/1.1 200 OK\r\n"); f.Error != "certificate" || f.HTTPStatus != 0 || f.Group != "" {
		t.Fatalf("%+v", f)
	}
	if f := measureFixture(t, "shop.example", "not HTTP\r\n"); f.HTTPReason != "no_response" || f.Group == "" || f.HTTPStatus != 0 {
		t.Fatalf("%+v", f)
	}
	if _, _, err := firstStatus(strings.NewReader("HTTP/1.1 999 Bad\r\n")); err == nil {
		t.Fatal("accepted invalid status")
	}
}
