package app.pole.music;
import android.content.Context;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import androidx.media3.common.Player;
import androidx.media3.common.MediaItem;
import org.json.JSONObject;
import org.json.JSONArray;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.LinkedHashMap;

final class ListeningStats {
    private static final LinkedHashMap<String, JSONObject> pending = new LinkedHashMap<>();
    private static SQLiteOpenHelper helper;
    private static long clock, lastSave, previousPosition;
    private static String previousId = "";
    private static boolean newPlay = true;
    private static SQLiteDatabase database(Context c) {
        if (helper == null) helper = new SQLiteOpenHelper(c.getApplicationContext(), "listening.db", null, 1) {
            @Override public void onCreate(SQLiteDatabase db) { db.execSQL("CREATE TABLE days (key TEXT PRIMARY KEY, date TEXT NOT NULL, trackId TEXT NOT NULL, title TEXT NOT NULL, artist TEXT NOT NULL, genre TEXT NOT NULL, seconds REAL NOT NULL DEFAULT 0, plays INTEGER NOT NULL DEFAULT 0)"); }
            @Override public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) { }
        };
        return helper.getWritableDatabase();
    }
    static synchronized void transition() { newPlay = true; previousPosition = 0; }
    static synchronized void sample(Context context, Player player) {
        long now = android.os.SystemClock.elapsedRealtime(); double elapsed = clock == 0 ? 0 : (now - clock) / 1000.0; clock = now;
        MediaItem item = player.getCurrentMediaItem(); long position = player.getCurrentPosition();
        if (item == null || item.mediaId.startsWith("pole_take_")) { previousPosition = 0; return; }
        double advanced = (!previousId.equals(item.mediaId) ? position : position - previousPosition) / 1000.0;
        previousPosition = position;
        try {
            if (player.isPlaying() && elapsed > 0 && elapsed <= 5 && advanced > 0 && advanced <= elapsed + 1) {
                String date = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).format(new Date()), key = date + ":" + item.mediaId;
                JSONObject row = pending.get(key);
                if (row == null) row = new JSONObject().put("key",key).put("date",date).put("trackId",item.mediaId).put("title",item.mediaMetadata.title == null ? "" : item.mediaMetadata.title.toString()).put("artist",item.mediaMetadata.artist == null ? "" : item.mediaMetadata.artist.toString()).put("genre",item.mediaMetadata.genre == null ? "" : item.mediaMetadata.genre.toString()).put("seconds",0).put("plays",0);
                row.put("seconds", row.optDouble("seconds") + Math.min(elapsed,advanced));
                if (newPlay || !previousId.equals(item.mediaId)) row.put("plays", row.optInt("plays") + 1);
                newPlay = false; pending.put(key,row);
            }
            previousId = item.mediaId;
            if (now-lastSave > 5000 || !player.isPlaying()) save(context);
        } catch (Exception ignored) { /* Statistics must never interrupt playback. */ }
    }
    static synchronized void save(Context c) {
        if (pending.isEmpty()) return;
        SQLiteDatabase db=database(c); db.beginTransaction();
        try {
            for(JSONObject row:pending.values()) {
                db.execSQL("INSERT OR IGNORE INTO days(key,date,trackId,title,artist,genre) VALUES(?,?,?,?,?,?)",new Object[]{row.optString("key"),row.optString("date"),row.optString("trackId"),row.optString("title"),row.optString("artist"),row.optString("genre")});
                db.execSQL("UPDATE days SET seconds=seconds+?,plays=plays+? WHERE key=?",new Object[]{row.optDouble("seconds"),row.optInt("plays"),row.optString("key")});
            }
            db.setTransactionSuccessful(); pending.clear(); lastSave=android.os.SystemClock.elapsedRealtime();
        } finally {db.endTransaction();}
    }
    static synchronized JSONArray read(Context c) throws Exception {
        save(c); JSONArray result=new JSONArray();
        try(var rows=database(c).rawQuery("SELECT key,date,trackId,title,artist,genre,seconds,plays FROM days ORDER BY date",null)) {
            while(rows.moveToNext())result.put(new JSONObject().put("key",rows.getString(0)).put("date",rows.getString(1)).put("trackId",rows.getString(2)).put("title",rows.getString(3)).put("artist",rows.getString(4)).put("genre",rows.getString(5)).put("seconds",rows.getDouble(6)).put("plays",rows.getInt(7)));
        }
        return result;
    }
}
