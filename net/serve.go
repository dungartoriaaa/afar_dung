package main

import (
	"context"
	"errors"
	"fmt"
	"net"
	"time"

	"tailscale.com/types/logger"
)

// shutdownGrace is how long requests under way may finish after a stop.
const shutdownGrace = 3 * time.Second

// serve is afar-net up: it starts the node, walks it to a published relay
// and keeps it there until ctx ends, then closes Funnel and the node.
func serve(ctx context.Context, cfg upConfig, out *printer, logf logger.Logf) error {
	return serveWith(ctx, cfg, out, logf, startNode, defaultTiming)
}

func serveWith(ctx context.Context, cfg upConfig, out *printer, logf logger.Logf, start startNodeFunc, t timing) error {
	release, err := lockStateDir(cfg.dir)
	if errors.Is(err, errLocked) {
		return fmt.Errorf("another afar-net%s already runs with this state folder", holder(cfg.dir))
	}
	if err != nil {
		return err
	}
	defer release()
	rec := newRecorder(cfg.dir)
	report := func(e event) {
		out.print(e)
		rec.write(e)
	}
	report(event{State: stateStarting})
	n, err := start(cfg.dir, cfg.hostname, logf)
	if err != nil {
		report(event{State: stateStopped})
		return err
	}
	rec.heartbeat(ctx)
	web := newRelayServer(cfg.relay)
	r := &runner{
		node:    n,
		serve:   func(ln net.Listener) { go web.Serve(ln) },
		now:     time.Now,
		changed: n.Changed(ctx),
		timing:  t,
	}
	r.run(ctx, report)

	stopping, cancel := context.WithTimeout(context.Background(), shutdownGrace)
	defer cancel()
	web.Shutdown(stopping)
	n.Close()
	report(event{State: stateStopped})
	return nil
}
