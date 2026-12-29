const crypto = require("crypto");

/**
 * Send JSON with ETag + Cache-Control headers and handle 304 Not Modified.
 */
function sendCachedJson(
  req,
  res,
  payload,
  { cacheControl = "public, max-age=60, s-maxage=300, stale-while-revalidate=600" } = {},
) {
  const body = JSON.stringify(payload);
  const etag = `W/"${crypto.createHash("sha1").update(body).digest("base64url")}"`;

  res.setHeader("Cache-Control", cacheControl);
  res.setHeader("ETag", etag);

  if (req.headers["if-none-match"] === etag) {
    return res.status(304).end();
  }

  return res.status(200).type("application/json").send(body);
}

module.exports = { sendCachedJson };
