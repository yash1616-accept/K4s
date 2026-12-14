import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  vus: 5,
  duration: "20s",
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<500"],
  },
};

const BASE_URL = __ENV.KUBEDEPLOY_URL || "http://127.0.0.1:8000";

export default function () {
  const healthRes = http.get(`${BASE_URL}/api/health`);
  check(healthRes, {
    "health status 200": (r) => r.status === 200,
  });

  const metricsRes = http.get(`${BASE_URL}/metrics`);
  check(metricsRes, {
    "metrics status 200": (r) => r.status === 200,
    "metrics has http_requests": (r) =>
      r.body.includes("kubedeploy_http_requests_total"),
  });

  if (__ENV.KUBEDEPLOY_TOKEN) {
    const headers = { Authorization: `Bearer ${__ENV.KUBEDEPLOY_TOKEN}` };
    const depRes = http.get(`${BASE_URL}/api/deployments`, { headers });
    check(depRes, {
      "deployments status 200": (r) => r.status === 200,
    });
    const monRes = http.get(`${BASE_URL}/api/monitoring/summary`, { headers });
    check(monRes, {
      "monitoring status 200": (r) => r.status === 200,
    });
  }

  sleep(1);
}
