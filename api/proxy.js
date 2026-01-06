// File: /api/proxy/[...slug].js
import fetch from "node-fetch";

export default async function handler(req, res) {
  try {
    const { slug } = req.query;
    // slug is an array: ['ch00000090990000001093', 'converse', 'manifest.mpd']
    if (!slug || slug.length < 2) {
      return res.status(404).send("Not Found");
    }

    const channel = slug[0];
    const subpath = slug.slice(1, -1).join("/"); // 'converse' or any folder
    const type = slug[slug.length - 1]; // 'manifest.mpd' or fragment file

    // Build origin URL
    let originUrl = `http://136.158.97.2:6610/001/2/${channel}`;
    if (subpath) originUrl += `/${subpath}`;
    originUrl += `/${type}?NeedJITP=1&JITPMediaType=DASH&JITPDRMType=NO`;

    // Pass through query parameters from client
    const queryParams = new URL(req.url, "http://localhost").search;
    if (queryParams) originUrl += "&" + queryParams.replace(/^\?/, "");

    const headers = {
      "User-Agent": "OTT-Android/1.0.0 (Linux; Android 10; DeviceModel XYZ)",
      Accept: "*/*",
    };

    // Fetch from origin
    const originResp = await fetch(originUrl, { headers, redirect: "follow" });
    if (!originResp.ok) return res.status(502).send("Origin fetch failed");

    // === Manifest ===
    if (type === "manifest.mpd") {
      let mpdText = await originResp.text();

      // Rewrite init and fragment URLs to proxy
      mpdText = mpdText.replace(
        /fragment-\$Time\$-\$RepresentationID\$.m4s/g,
        `/api/proxy/${channel}${subpath ? "/" + subpath : ""}/fragment-$Time$-$RepresentationID$.m4s`
      );
      mpdText = mpdText.replace(
        /init-\$RepresentationID\$.mp4/g,
        `/api/proxy/${channel}${subpath ? "/" + subpath : ""}/fragment-init-$RepresentationID$.mp4`
      );

      res.setHeader("Content-Type", "application/dash+xml");
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      return res.send(mpdText);
    }

    // === Media segments ===
    if (
      (type.startsWith("fragment-") && type.endsWith(".m4s")) ||
      (type.startsWith("fragment-init") && type.endsWith(".mp4"))
    ) {
      const buffer = Buffer.from(await originResp.arrayBuffer());
      const contentType = type.endsWith(".m4s") ? "video/iso.segment" : "video/mp4";
      res.setHeader("Content-Type", contentType);
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      return res.send(buffer);
    }

    // Unknown request
    return res.status(404).send("Unknown request");
  } catch (err) {
    console.error("Proxy error:", err);
    return res.status(500).send("Server error: " + err.message);
  }
}
