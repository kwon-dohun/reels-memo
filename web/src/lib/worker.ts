/**
 * Best-effort wake-up nudge to the Oracle worker.
 * Because jobs are persisted in Postgres (`status = 'pending'`) and claimed via
 * `claim_next_reel_job` (`FOR UPDATE SKIP LOCKED`), a failed or timed-out nudge
 * does not lose the job — the worker poller will pick it up automatically.
 */
export async function notifyWorker(reelId: string): Promise<void> {
  const workerUrl = process.env.WORKER_URL?.replace(/\/+$/, "");
  const workerSecret = process.env.WORKER_SECRET;
  if (!workerUrl || !workerSecret) {
    console.warn("WORKER_URL or WORKER_SECRET not set; relying on worker DB poller.");
    return;
  }

  try {
    const res = await fetch(`${workerUrl}/process`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Worker-Secret": workerSecret,
      },
      body: JSON.stringify({ reel_id: reelId }),
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) {
      console.warn(`Worker nudge returned ${res.status} for ${reelId}; DB poller will handle it.`);
    }
  } catch (err) {
    console.warn("Worker nudge failed (DB poller will pick up job):", err);
  }
}
