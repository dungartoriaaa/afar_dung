use crate::support::{
    Helper, data_dir, envelope,
    relay::{Relay, receive, send, stored},
    sandbox,
};
use serde_json::json;
use std::time::Duration;
use tokio::time::{Instant, MissedTickBehavior, interval};

#[cfg(target_os = "windows")]
async fn rss_bytes(pid: u32) -> u64 {
    let powershell = std::path::Path::new(&std::env::var_os("SystemRoot").unwrap())
        .join("System32/WindowsPowerShell/v1.0/powershell.exe");
    let output = tokio::process::Command::new(powershell)
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            &format!("(Get-Process -Id {pid}).WorkingSet64"),
        ])
        .output()
        .await
        .unwrap();
    assert!(output.status.success());
    std::str::from_utf8(&output.stdout)
        .unwrap()
        .trim()
        .parse()
        .unwrap()
}

#[cfg(target_os = "linux")]
async fn rss_bytes(pid: u32) -> u64 {
    let status = std::fs::read_to_string(format!("/proc/{pid}/status")).unwrap();
    status
        .lines()
        .find_map(|line| line.strip_prefix("VmRSS:"))
        .unwrap()
        .split_whitespace()
        .next()
        .unwrap()
        .parse::<u64>()
        .unwrap()
        * 1024
}

#[cfg(target_os = "macos")]
async fn rss_bytes(pid: u32) -> u64 {
    let output = tokio::process::Command::new("/bin/ps")
        .args(["-o", "rss=", "-p", &pid.to_string()])
        .output()
        .await
        .unwrap();
    assert!(output.status.success());
    std::str::from_utf8(&output.stdout)
        .unwrap()
        .trim()
        .parse::<u64>()
        .unwrap()
        * 1024
}

fn median(samples: &[u64]) -> u64 {
    let mut ordered = samples.to_vec();
    ordered.sort_unstable();
    ordered[ordered.len() / 2]
}

#[tokio::test]
#[ignore = "ten minutes of wall-clock time; run with --ignored --nocapture"]
async fn ten_minute_bidirectional_rss() {
    let directory = sandbox();
    let relay = Relay::new(directory.path()).await;
    let mut helper = Helper::start(&data_dir(directory.path()), &relay.url()).await;
    let pid = helper.child.id().unwrap();
    let mut socket = relay.accept(0).await;
    let started = Instant::now();
    let mut tick = interval(Duration::from_millis(250));
    tick.set_missed_tick_behavior(MissedTickBehavior::Skip);
    let mut sample_at = started;
    let mut heartbeat_at = started;
    let mut samples = Vec::new();
    let mut seq = 0;
    while started.elapsed() < Duration::from_secs(600) {
        tick.tick().await;
        if Instant::now() >= heartbeat_at {
            assert!((200..300).contains(&helper.api.post("/v1/heartbeat", None).await));
            heartbeat_at = Instant::now() + Duration::from_secs(5);
        }
        seq += 1;
        let mut outbound = envelope("computer", "phone", seq);
        outbound["ct"] = json!("a".repeat(4096));
        assert_eq!(helper.api.post("/v1/send", Some(&outbound)).await, 202);
        assert_eq!(receive(&mut socket).await, outbound);
        stored(&mut socket, &outbound, seq).await;
        let mut inbound = envelope("phone", "computer", seq);
        inbound["ct"] = json!("b".repeat(4096));
        send(&mut socket, &json!({"rseq":seq,"envelope":inbound})).await;
        let event = helper.until("frame").await;
        assert_eq!(event["rseq"], seq);
        assert_eq!(event["envelope"], inbound);
        assert!((200..300).contains(&helper.api.post("/v1/ack", Some(&json!({"rseq":seq}))).await));
        assert_eq!(receive(&mut socket).await, json!({"t":"ack","rseq":seq}));
        if Instant::now() >= sample_at {
            samples.push(rss_bytes(pid).await);
            sample_at += Duration::from_secs(10);
        }
    }
    assert_eq!(helper.api.health().await["queueLength"], 0);
    assert!((200..300).contains(&helper.api.post("/v1/shutdown", None).await));
    helper.finish().await;
    assert!(samples.len() >= 60);
    // Skip the first 30 seconds for allocator warmup. Compare one-minute windows so a transient
    // working-set spike or a single sample at shutdown does not decide the outcome.
    let steady = &samples[3..];
    let early = median(&steady[..6]);
    let late = median(&steady[steady.len() - 6..]);
    eprintln!(
        "elapsed {:?}, {seq} frames each direction, {} RSS samples, bytes min={} max={} early_median={early} late_median={late} growth={}",
        started.elapsed(),
        samples.len(),
        steady.iter().min().unwrap(),
        steady.iter().max().unwrap(),
        i128::from(late) - i128::from(early)
    );
    assert!(
        late <= early + 2 * 1024 * 1024,
        "steady-state median grew by more than 2 MiB"
    );
}
