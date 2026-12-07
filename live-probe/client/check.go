package main

import (
	"bufio"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"fmt"
	"io"
	"net"
	"strconv"
	"strings"
)

type result struct {
	Protocol    string `json:"protocol,omitempty"`
	Group       string `json:"group,omitempty"`
	Cipher      string `json:"cipher,omitempty"`
	HTTPVersion string `json:"httpVersion,omitempty"`
	HTTPStatus  int    `json:"httpStatus,omitempty"`
	TLSReason   string `json:"tlsReason,omitempty"`
	HTTPReason  string `json:"httpReason,omitempty"`
	Error       string `json:"error,omitempty"`
}

// Read the first final status on this connection, without downloading a response body.
func firstStatus(r io.Reader) (string, int, error) {
	reader := bufio.NewReader(io.LimitReader(r, 65536))
	for {
		line, err := reader.ReadString('\n')
		if err != nil {
			return "", 0, err
		}
		version, rest, ok := strings.Cut(strings.TrimSuffix(line, "\r\n"), " ")
		code, _, _ := strings.Cut(rest, " ")
		status, err := strconv.Atoi(code)
		if !ok || (version != "HTTP/1.0" && version != "HTTP/1.1") || len(code) != 3 || err != nil || status < 100 || status > 599 {
			return "", 0, errors.New("invalid status line")
		}
		if status >= 200 || status == 101 {
			return strings.ToLower(version), status, nil
		}
		for {
			header, err := reader.ReadString('\n')
			if err != nil {
				return "", 0, err
			}
			if header == "\r\n" {
				break
			}
		}
	}
}

func check(conn net.Conn, host string, roots *x509.CertPool) result {
	client := tls.Client(conn, &tls.Config{ServerName: host, RootCAs: roots, NextProtos: []string{"http/1.1"}})
	if err := client.Handshake(); err != nil {
		var verify *tls.CertificateVerificationError
		if errors.As(err, &verify) {
			return result{Error: "certificate"}
		}
		return result{Error: "tls"}
	}
	state := client.ConnectionState()
	facts := result{Protocol: tls.VersionName(state.Version), Cipher: tls.CipherSuiteName(state.CipherSuite)}
	if state.CurveID != 0 {
		facts.Group = state.CurveID.String()
	} else {
		facts.TLSReason = "no_group"
	}
	if _, err := fmt.Fprintf(client, "GET / HTTP/1.1\r\nHost: %s\r\nConnection: close\r\n\r\n", host); err != nil {
		facts.HTTPReason = "no_response"
		return facts
	}
	version, status, err := firstStatus(client)
	if err != nil {
		facts.HTTPReason = "no_response"
	} else {
		facts.HTTPVersion, facts.HTTPStatus = version, status
	}
	return facts
}
