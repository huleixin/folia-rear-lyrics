package io.github.huleixin.tingyu.playback;

import java.io.Closeable;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.BitSet;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/** Authenticated, random-access audio container. Files are published only after every chunk is written. */
final class EncryptedAudioFile {
    static final int CHUNK = 64 * 1024;
    private static final int MAGIC = 0x54594132; // TYA2
    private static final int IV = 12, TAG = 16, KEY = 32, FILE_ID = 16;
    private static final int PREFIX = Integer.BYTES + Long.BYTES + FILE_ID;
    private static final int HEADER = PREFIX + IV + KEY + TAG;
    private static final long MAX_SIZE = 256L * 1024 * 1024;
    private static final SecureRandom RANDOM = new SecureRandom();

    interface KeyCipher {
        Cipher create(int mode, byte[] iv) throws GeneralSecurityException, IOException;
    }

    private static IOException securityFailure(GeneralSecurityException error) {
        return new IOException("Audio cache authentication failed", error);
    }

    static long diskSize(long size) {
        if (size <= 0 || size > MAX_SIZE) return -1;
        return HEADER + size + ((size + CHUNK - 1) / CHUNK) * (IV + TAG);
    }

    private static long offset(int index) {
        return HEADER + (long) index * (CHUNK + IV + TAG);
    }

    private static int chunkLength(long size, int index) {
        return (int) Math.min(CHUNK, size - (long) index * CHUNK);
    }

    private static void authenticateHeader(Cipher cipher, byte[] prefix, String identity) {
        cipher.updateAAD(prefix);
        cipher.updateAAD(identity.getBytes(StandardCharsets.US_ASCII));
    }

    private static void authenticateChunk(Cipher cipher, byte[] prefix, int index) {
        cipher.updateAAD(prefix);
        cipher.updateAAD(ByteBuffer.allocate(Integer.BYTES).putInt(index).array());
    }

    private static void decryptChunk(RandomAccessFile file, long size, byte[] prefix, SecretKeySpec key,
        Cipher cipher, int index, byte[] record, byte[] clear) throws IOException {
        int length = chunkLength(size, index);
        file.seek(offset(index));
        file.readFully(record, 0, IV + length + TAG);
        try {
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(TAG * 8, record, 0, IV));
            authenticateChunk(cipher, prefix, index);
            cipher.doFinal(record, IV, length + TAG, clear, 0);
        } catch (GeneralSecurityException error) {
            Arrays.fill(clear, (byte) 0);
            throw securityFailure(error);
        }
    }

    static final class Writer implements Closeable {
        private final RandomAccessFile file;
        private final long size;
        private final byte[] prefix;
        private final SecretKeySpec key;
        private final Cipher cipher;
        private final byte[] clear = new byte[CHUNK];
        private final byte[] record = new byte[CHUNK + IV + TAG];
        private final BitSet written = new BitSet();
        private int current = -1;
        private boolean dirty;

        Writer(File target, long size, String identity, KeyCipher keyCipher) throws IOException {
            if (diskSize(size) < 0) throw new IOException("Invalid audio cache length");
            this.size = size;
            byte[] fileId = new byte[FILE_ID];
            RANDOM.nextBytes(fileId);
            prefix = ByteBuffer.allocate(PREFIX).putInt(MAGIC).putLong(size).put(fileId).array();
            byte[] raw = new byte[KEY];
            RANDOM.nextBytes(raw);
            try {
                key = new SecretKeySpec(raw, "AES");
                cipher = Cipher.getInstance("AES/GCM/NoPadding");
                Cipher wrap = keyCipher.create(Cipher.ENCRYPT_MODE, null);
                authenticateHeader(wrap, prefix, identity);
                byte[] wrapped = wrap.doFinal(raw);
                byte[] iv = wrap.getIV();
                if (iv.length != IV || wrapped.length != KEY + TAG) throw new IOException("Unexpected cache key format");
                RandomAccessFile opened = new RandomAccessFile(target, "rw");
                try {
                    opened.setLength(0);
                    opened.write(prefix);
                    opened.write(iv);
                    opened.write(wrapped);
                    file = opened;
                } catch (IOException failure) {
                    opened.close();
                    throw failure;
                }
            } catch (GeneralSecurityException error) {
                throw securityFailure(error);
            } finally {
                Arrays.fill(raw, (byte) 0);
            }
        }

        void write(long position, byte[] data, int start, int count) throws IOException {
            if (position < 0 || count < 0 || position > size - count) throw new IOException("Invalid audio cache range");
            while (count > 0) {
                int index = (int) (position / CHUNK);
                int within = (int) (position % CHUNK);
                int length = chunkLength(size, index);
                int copy = Math.min(count, length - within);
                if (current != index) {
                    flush();
                    current = index;
                    if (within != 0 || copy != length) {
                        if (written.get(index)) decryptChunk(file, size, prefix, key, cipher, index, record, clear);
                        else Arrays.fill(clear, (byte) 0);
                    }
                }
                System.arraycopy(data, start, clear, within, copy);
                dirty = true;
                if (within + copy == length) flush();
                position += copy;
                start += copy;
                count -= copy;
            }
        }

        private void flush() throws IOException {
            if (!dirty) return;
            try {
                byte[] iv = new byte[IV];
                RANDOM.nextBytes(iv);
                cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(TAG * 8, iv));
                authenticateChunk(cipher, prefix, current);
                int count = cipher.doFinal(clear, 0, chunkLength(size, current), record, 0);
                file.seek(offset(current));
                file.write(iv);
                file.write(record, 0, count);
                written.set(current);
                dirty = false;
            } catch (GeneralSecurityException error) {
                throw securityFailure(error);
            }
        }

        void finish() throws IOException {
            flush();
            if (written.cardinality() != (size + CHUNK - 1) / CHUNK || file.length() != diskSize(size)) {
                throw new IOException("Incomplete encrypted audio");
            }
            file.getFD().sync();
        }

        @Override public void close() throws IOException {
            Arrays.fill(clear, (byte) 0);
            file.close();
        }
    }

    static final class Reader extends InputStream {
        private final RandomAccessFile file;
        private final byte[] prefix = new byte[PREFIX];
        private final byte[] clear = new byte[CHUNK];
        private final byte[] record = new byte[CHUNK + IV + TAG];
        private final SecretKeySpec key;
        private final Cipher cipher;
        final long size;
        private long position;
        private int loaded = -1;

        Reader(File source, String identity, KeyCipher keyCipher) throws IOException {
            file = new RandomAccessFile(source, "r");
            try {
                file.readFully(prefix);
                ByteBuffer header = ByteBuffer.wrap(prefix);
                if (header.getInt() != MAGIC) throw new IOException("Unsupported audio cache format");
                size = header.getLong();
                if (diskSize(size) != file.length()) throw new IOException("Invalid encrypted audio length");
                byte[] iv = new byte[IV], wrapped = new byte[KEY + TAG];
                file.readFully(iv);
                file.readFully(wrapped);
                Cipher unwrap = keyCipher.create(Cipher.DECRYPT_MODE, iv);
                authenticateHeader(unwrap, prefix, identity);
                byte[] raw = unwrap.doFinal(wrapped);
                try {
                    key = new SecretKeySpec(raw, "AES");
                } finally {
                    Arrays.fill(raw, (byte) 0);
                }
                cipher = Cipher.getInstance("AES/GCM/NoPadding");
            } catch (GeneralSecurityException | IOException error) {
                file.close();
                if (error instanceof IOException) throw (IOException) error;
                throw securityFailure((GeneralSecurityException) error);
            }
        }

        synchronized int readAt(long at, byte[] destination, int start, int count) throws IOException {
            if (count == 0) return 0;
            if (at < 0) throw new IOException("Invalid audio read position");
            if (at >= size) return -1;
            int total = (int) Math.min(count, size-at);
            int read = 0;
            while (read < total) {
                int index = (int) (at / CHUNK);
                int within = (int) (at % CHUNK);
                if (loaded != index) {
                    loaded = -1;
                    decryptChunk(file, size, prefix, key, cipher, index, record, clear);
                    loaded = index;
                }
                int available = Math.min(total-read,chunkLength(size,index)-within);
                System.arraycopy(clear,within,destination,start+read,available);
                at+=available;
                read+=available;
            }
            return read;
        }

        @Override public synchronized int read(byte[] data, int start, int count) throws IOException {
            int received = readAt(position, data, start, count);
            if (received > 0) position += received;
            return received;
        }

        @Override public synchronized int read() throws IOException {
            byte[] one = new byte[1];
            return read(one, 0, 1) == -1 ? -1 : one[0] & 255;
        }

        @Override public synchronized long skip(long count) {
            long skipped = Math.max(0, Math.min(count, size - position));
            position += skipped;
            return skipped;
        }

        @Override public synchronized void close() throws IOException {
            Arrays.fill(clear, (byte) 0);
            loaded = -1;
            file.close();
        }
    }
}
