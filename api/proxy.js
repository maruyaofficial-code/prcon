import fetch from "node-fetch";

export default async function handler(req, res) {
  const { slug } = req.query; 
  // slug will be an array like ['ch00000090990000001093', 'manifest.mpd'] or ['ch00000090990000001093', 'fragment-1234-f1-v1-x3.m4s']
  if (!slug || slug.length < 2) {
    return res.status(404).send("Not Found");
  }

  const channel = slug[0];
  const type = slug.slice(1).join("/");

  const headers = {
    "User-Agent": "OTT-Android/1.0.0 (Linux; Android 10; DeviceModel XYZ)",
    Accept: "*/*",
  };

  try {
    if (type === "manifest.mpd") {
      const originUrl = `http://136.158.97.2:6610/001/2/${channel}/manifest.mpd?NeedJITP=1&JITPMediaType=DASH&JITPDRMType=NO`;

      const originResp = await fetch(originUrl, { headers, redirect: "follow" });

      if (!originResp.ok) return res.status(502).send("Origin fetch failed");

      let mpdText = await originResp.text();

      // Rewrite segments to point to this Vercel API
      mpdText = mpdText.replace(
        /fragment-\$Time\$-\$RepresentationID\$.m4s/g,
        `/api/proxy/${channel}/fragment-$Time$-$RepresentationID$.m4s`
      );
      mpdText = mpdText.replace(
        /init-\$RepresentationID\$.mp4/g,
        `/api/proxy/${channel}/fragment-init-$RepresentationID$.mp4`
      );

      res.setHeader("Content-Type", "application/dash+xml");
      return res.send(mpdText);
    }

    // Media segments or init segments
    if (
      (type.startsWith("fragment-") && type.endsWith(".m4s")) ||
      (type.startsWith("fragment-init") && type.endsWith(".mp4"))
    ) {
      const originUrl = `http://136.158.97.2:6610/001/2/${channel}/${type}?NeedJITP=1&JITPMediaType=DASH&JITPDRMType=NO`;

      const originResp = await fetch(originUrl, { headers, redirect: "follow" });

      if (!originResp.ok) return res.status(502).send("Segment fetch failed");

      const buffer = Buffer.from(await originResp.arrayBuffer());
      const contentType = type.endsWith(".m4s") ? "video/iso.segment" : "video/mp4";

      res.setHeader("Content-Type", contentType);
      return res.send(buffer);
    }

    res.status(404).send("Unknown request");
  } catch (err) {
    res.status(500).send("Server error: " + err.message);
  }
}
