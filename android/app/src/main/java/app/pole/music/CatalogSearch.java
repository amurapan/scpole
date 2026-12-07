package app.pole.music;

import android.os.SystemClock;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

/** Fast public metadata search. No login, audio extraction or user API keys. */
final class CatalogSearch {
    private static final ConcurrentHashMap<String, HttpURLConnection> connections = new ConcurrentHashMap<>();
    private static final ConcurrentHashMap<String, JSONObject> audioMetadata = new ConcurrentHashMap<>();
    private static volatile String clientId;
    private static volatile long clientAt;
    static void cancel(String id) { HttpURLConnection c = connections.remove(id); if (c != null) c.disconnect(); }
    private static String read(String url, String id, long deadline) throws Exception {
        int remaining = (int)Math.min(6000, deadline - SystemClock.elapsedRealtime());
        if (remaining <= 0 || CatalogEngine.isCancelled(id)) throw new IOException("Search cancelled or timed out");
        HttpURLConnection c = (HttpURLConnection)new URL(url).openConnection();
        c.setConnectTimeout(remaining); c.setReadTimeout(remaining);
        c.setRequestProperty("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36");
        c.setRequestProperty("Accept-Language", "en-US,en;q=0.9");
        connections.put(id, c);
        try (var input = c.getInputStream(); var bytes = new java.io.ByteArrayOutputStream()) {
            byte[] buffer = new byte[16384]; int n;
            while ((n = input.read(buffer)) >= 0) {
                if (bytes.size() + n > 5 * 1024 * 1024 || SystemClock.elapsedRealtime() > deadline || CatalogEngine.isCancelled(id)) throw new IOException("Search response limit");
                bytes.write(buffer, 0, n);
            }
            return bytes.toString(StandardCharsets.UTF_8.name());
        } finally { connections.remove(id, c); c.disconnect(); }
    }
    private static String label(JSONObject o) {
        if (o == null) return "";
        if (o.has("simpleText")) return o.optString("simpleText");
        StringBuilder s = new StringBuilder(); JSONArray runs = o.optJSONArray("runs");
        if (runs != null) for (int i = 0; i < runs.length(); i++) s.append(runs.optJSONObject(i).optString("text"));
        return s.toString();
    }
    private static void videos(Object node, JSONArray entries, HashSet<String> seen, int depth) throws Exception {
        if (depth > 70 || entries.length() >= 12) return;
        if (node instanceof JSONArray) { JSONArray a = (JSONArray)node; for (int i = 0; i < a.length(); i++) videos(a.opt(i), entries, seen, depth + 1); }
        if (!(node instanceof JSONObject)) return;
        JSONObject o = (JSONObject)node, v = o.optJSONObject("videoRenderer");
        if (v != null && v.optString("videoId").matches("[\\w-]{11}") && seen.add(v.optString("videoId"))) {
            int seconds = 0;
            for (String part : label(v.optJSONObject("lengthText")).split(":")) try { seconds = seconds * 60 + Integer.parseInt(part); } catch (NumberFormatException ignored) { }
            JSONObject thumb = v.optJSONObject("thumbnail");
            entries.put(new JSONObject().put("id",v.optString("videoId")).put("title",label(v.optJSONObject("title"))).put("uploader",label(v.has("ownerText") ? v.optJSONObject("ownerText") : v.optJSONObject("longBylineText"))).put("duration", seconds).put("thumbnails", thumb == null ? new JSONArray() : thumb.optJSONArray("thumbnails")));
        }
        var keys = o.keys(); while (keys.hasNext()) videos(o.opt(keys.next()), entries, seen, depth + 1);
    }
    static String search(String query, String source, String id) throws Exception {
        long deadline = SystemClock.elapsedRealtime() + 10000;
        String q = URLEncoder.encode(query, StandardCharsets.UTF_8.name());
        JSONArray entries = new JSONArray();
        if ("youtube".equals(source)) {
            String html = read("https://www.youtube.com/results?search_query=" + q + "&sp=EgIQAQ%3D%3D", id, deadline);
            var marker = Pattern.compile("(?:var\\s+ytInitialData|window\\[\"ytInitialData\"\\])\\s*=\\s*").matcher(html);
            if (!marker.find()) throw new IOException("Search page changed");
            JSONObject data = (JSONObject)new JSONTokener(html.substring(marker.end())).nextValue();
            videos(data.opt("contents"), entries, new HashSet<>(), 0);
            if (entries.length() == 0) throw new IOException("No public search results");
        } else {
            String client = clientId;
            if (client == null || System.currentTimeMillis() - clientAt > 86400000) {
                String html = read("https://soundcloud.com/", id, deadline);
                var scripts = Pattern.compile("<script[^>]+src=\"(https://a-v2\\.sndcdn\\.com/assets/[^\"\\s]+\\.js)\"").matcher(html);
                ArrayList<String> urls = new ArrayList<>(); while (scripts.find()) urls.add(scripts.group(1));
                client = null;
                for (int i = urls.size() - 1; i >= Math.max(0, urls.size() - 6); i--) {
                    var match = Pattern.compile("client_id\\s*:\\s*\"([a-zA-Z0-9]{32})\"").matcher(read(urls.get(i), id, deadline));
                    if (match.find()) { client = match.group(1); clientId = client; clientAt = System.currentTimeMillis(); break; }
                }
                if (client == null) throw new IOException("Public search unavailable");
            }
            try {
                JSONArray tracks = new JSONObject(read("https://api-v2.soundcloud.com/search/tracks?q=" + q + "&client_id=" + client + "&limit=12&offset=0", id, deadline)).getJSONArray("collection");
                for (int i = 0; i < tracks.length(); i++) {
                    JSONObject v = tracks.getJSONObject(i), user = v.optJSONObject("user");
                    if (audioMetadata.size() > 100) audioMetadata.clear();
                    audioMetadata.put(v.optString("permalink_url"), v);
                    entries.put(new JSONObject().put("id",v.optString("id")).put("title",v.optString("title")).put("uploader",user == null ? "" : user.optString("username")).put("webpage_url",v.optString("permalink_url")).put("thumbnail",v.isNull("artwork_url") ? (user == null ? "" : user.optString("avatar_url")) : v.optString("artwork_url")).put("duration",v.optDouble("duration",0)/1000).put("genre",v.optString("genre")));
                }
            } catch (Exception error) { clientId = null; throw error; }
        }
        return new JSONObject().put("entries", entries).toString();
    }
    static CatalogEngine.StreamInfo soundcloudStream(String url, String id) throws Exception {
        JSONObject track = audioMetadata.get(url);
        String client = clientId;
        if (track == null || client == null || !"ALLOW".equals(track.optString("policy"))) throw new IOException("Use extractor");
        JSONArray formats = track.getJSONObject("media").getJSONArray("transcodings");
        JSONObject chosen = null;
        for (int i = 0; i < formats.length(); i++) {
            JSONObject f = formats.getJSONObject(i), format = f.getJSONObject("format");
            String type = format.optString("mime_type");
            if (f.optBoolean("snipped") || !(type.equals("audio/mpeg") || type.equals("audio/mpegurl") || type.startsWith("audio/mp4"))) continue;
            String endpoint = f.optString("url");
            if (!endpoint.startsWith("https://api-v2.soundcloud.com/media/")) continue;
            if (chosen == null) chosen = f;
            if ("progressive".equals(format.optString("protocol"))) { chosen = f; break; }
        }
        if (chosen == null) throw new IOException("Use extractor");
        String endpoint = chosen.getString("url") + "?client_id=" + client + "&track_authorization=" + URLEncoder.encode(track.optString("track_authorization"), "UTF-8");
        String audio = new JSONObject(read(endpoint, id, SystemClock.elapsedRealtime() + 5000)).getString("url");
        android.net.Uri uri = android.net.Uri.parse(audio);
        if (!"https".equals(uri.getScheme()) || uri.getHost() == null || !(uri.getHost().endsWith(".sndcdn.com") || uri.getHost().equals("playback.media-streaming.soundcloud.cloud"))) throw new IOException("Unexpected audio host");
        String mime = "hls".equals(chosen.getJSONObject("format").optString("protocol")) ? "application/x-mpegURL" : "audio/mpeg";
        JSONObject info = new JSONObject().put("title",track.optString("title")).put("uploader",track.getJSONObject("user").optString("username")).put("webpage_url",url).put("duration",track.optDouble("duration")/1000).put("thumbnail",track.optString("artwork_url"));
        return new CatalogEngine.StreamInfo(audio, mime, java.util.Collections.emptyMap(), info.toString());
    }

}
