import { describe, expect, it } from "vitest";

import { failureOf } from "./turn-failure";

describe("failureOf", () => {
  it("names the kind and the HTTP status the engine's details start with", () => {
    expect(failureOf("overloaded", '529 {"type":"error","error":{"type":"overloaded_error"}}')).toEqual({ kind: "overloaded", status: 529, mayPass: true });
    expect(failureOf("server_error", "API Error: 500 Internal server error")).toEqual({ kind: "server_error", status: 500, mayPass: true });
  });

  it("says only what it is told: no status without one, a kind it does not know as none", () => {
    expect(failureOf("billing_error", "Credit balance is too low")).toEqual({ kind: "billing_error", mayPass: false });
    expect(failureOf("cloud_credential_error", "")).toEqual({ mayPass: false });
    expect(failureOf(undefined, "")).toEqual({ mayPass: false });
    // A number later in the text is no status.
    expect(failureOf("unknown", "Request failed after 529 ms")).toEqual({ mayPass: false });
  });
});
