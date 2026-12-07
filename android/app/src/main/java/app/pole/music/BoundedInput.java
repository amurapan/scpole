package app.pole.music;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;

/** Bounded reads on every supported Android API, including before readNBytes. */
final class BoundedInput {
    static byte[] read(InputStream stream, int maximum) throws IOException {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        byte[] buffer = new byte[Math.min(8192, maximum)];
        while (output.size() < maximum) {
            int count = stream.read(buffer, 0, Math.min(buffer.length, maximum - output.size()));
            if (count < 0) break;
            output.write(buffer, 0, count);
        }
        return output.toByteArray();
    }
}
