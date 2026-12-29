import http from "k6/http";
import { check } from "k6";
export const options = {
  vus: 200,
  duration: "30s",
  thresholds: {
    checks: ["rate==1"],
    http_req_failed: ["rate==0"],
    "http_req_waiting{page:thread}": ["p(95)<400"],
  },
};
export default function () {
  if (!__ENV.BASE_URL || !__ENV.THREAD_PATH)
    throw Error("Provide a test environment and a seeded thread path");
  for (const [page, path] of [
    ["feed", "/feed"],
    ["thread", __ENV.THREAD_PATH],
  ]) {
    const res = http.get(__ENV.BASE_URL + path, {
      tags: { page },
      redirects: 0,
    });
    check(res, {
      loaded: (r) => r.status === 200,
      "expected page": (r) =>
        r.body?.includes(
          page === "thread" ? "<h2>Conversation</h2>" : "<h1>Discussions</h1>",
        ),
    });
  }
}
