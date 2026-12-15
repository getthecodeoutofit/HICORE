// Optional shared rolling archive using a Redis-compatible REST endpoint.
const endpoint = process.env.UPSTASH_REDIS_REST_URL,
  key = process.env.UPSTASH_REDIS_REST_TOKEN;
export const configured = !!(endpoint && key);
export async function redis(commands) {
  if (!configured || !endpoint.startsWith("https://")) throw Error();
  const response = await fetch(endpoint.replace(/\/$/, "") + "/pipeline", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(commands),
    signal: AbortSignal.timeout(2200),
    redirect: "error",
  });
  if (!response.ok) throw Error();
  const results = await response.json();
  if (results.some((r) => r.error)) throw Error();
  return results[0].result;
}
export const archiveKey = "hicore:sim:forecasts:v1";
