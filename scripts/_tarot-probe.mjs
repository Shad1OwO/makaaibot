
const base = "https://ourtarot.vercel.app";
const key = "ot_test-stVJ6NQHUgI6uHBPgbbqYoim";

async function post(label, body) {
  const t0 = Date.now();
    const res = await fetch(base + "/api/draw", {
    method: "POST",
    headers: { "Content-Type": "application/json", OURTAROT_API_KEY: key },
    body: JSON.stringify(body),
  });
  const raw = await res.text();
  let parsed = null; try { parsed = JSON.parse(raw); } catch {}
  console.log("\n=== " + label + " -> " + res.status + " (" + (Date.now() - t0) + "ms) ===");
  console.log(raw.slice(0, 900));
  return { status: res.status, body: parsed, raw };
}

// 1. shuffle gives an order
const shuffled = await post("shuffle", { action: "shuffle", size: 78, rounds: 3 });
const order = shuffled.body?.order;

// 2. cut with that order
if (Array.isArray(order)) {
  await post("cut with order", { action: "cut", order, cut: 26 });
  await post("cut no index", { action: "cut", order });
}

// 3. orient variations - it mentions 'count'
if (Array.isArray(order)) {
  await post("orient count+order", { action: "orient", order, count: 3 });
  await post("orient count only", { action: "orient", count: 3 });
  await post("orient size=3 order", { action: "orient", size: 3, order });
}
