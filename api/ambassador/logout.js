/**
 * api/ambassador/logout.js
 * POST /api/ambassador/logout
 */

import { buildSessionCookieHeader } from "../_lib/ambassador.js";
import { sendJson } from "../_lib/http.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return sendJson(res, 405, { error: "Method Not Allowed" });
  }

  const clearCookie = buildSessionCookieHeader("", true);
  return sendJson(res, 200, { success: true }, { "Set-Cookie": clearCookie });
}
