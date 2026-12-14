package io.github.huleixin.tingyu.playback;

import java.io.File;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.Random;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;
import static org.junit.Assert.*;

public class EncryptedAudioFileTest {
    @Rule public final TemporaryFolder temporary = new TemporaryFolder();

    static EncryptedAudioFile.KeyCipher testKey() throws Exception {
        KeyGenerator generator = KeyGenerator.getInstance("AES");
        generator.init(256);
        SecretKey key = generator.generateKey();
        return (mode, iv) -> {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            if (iv == null) cipher.init(mode,key);
            else cipher.init(mode,key,new GCMParameterSpec(128,iv));
            return cipher;
        };
    }

    @Test public void rewritesAcrossRangesAndSeeksWithoutChangingAudio() throws Exception {
        int chunk = EncryptedAudioFile.CHUNK;
        byte[] audio = new byte[chunk*2+123];
        new Random(23).nextBytes(audio);
        File file = temporary.newFile();
        EncryptedAudioFile.KeyCipher key = testKey();
        try (EncryptedAudioFile.Writer writer = new EncryptedAudioFile.Writer(file,audio.length,"song",key)) {
            writer.write(chunk-17,audio,chunk-17,chunk+29);
            writer.write(0,audio,0,chunk-17);
            writer.write(chunk*2+12,audio,chunk*2+12,111);
            writer.finish();
        }
        byte[] serialized = Files.readAllBytes(file.toPath());
        assertEquals(EncryptedAudioFile.diskSize(audio.length),serialized.length);
        assertFalse(Arrays.equals(audio,Arrays.copyOfRange(serialized,serialized.length-audio.length,serialized.length)));
        try (EncryptedAudioFile.Reader reader = new EncryptedAudioFile.Reader(file,"song",key)) {
            byte[] range = new byte[90];
            assertEquals(chunk-30,reader.skip(chunk-30));
            assertEquals(range.length,reader.read(range));
            assertArrayEquals(Arrays.copyOfRange(audio,chunk-30,chunk+60),range);
            assertEquals(range.length,reader.readAt(9,range,0,range.length));
            assertArrayEquals(Arrays.copyOfRange(audio,9,99),range);
            assertEquals(-1,reader.readAt(audio.length,range,0,range.length));
        }
    }

    @Test public void rejectsWrongIdentityWrongKeyAndTamperedChunk() throws Exception {
        File file = temporary.newFile();
        EncryptedAudioFile.KeyCipher key = testKey();
        byte[] clear = new byte[EncryptedAudioFile.CHUNK+19];
        try (EncryptedAudioFile.Writer writer = new EncryptedAudioFile.Writer(file,clear.length,"song",key)) {
            writer.write(0,clear,0,clear.length);
            writer.finish();
        }
        assertThrows(IOException.class,() -> new EncryptedAudioFile.Reader(file,"other-song",key));
        EncryptedAudioFile.KeyCipher replacement = testKey();
        assertThrows(IOException.class,() -> new EncryptedAudioFile.Reader(file,"song",replacement));
        try (RandomAccessFile disk = new RandomAccessFile(file,"rw")) {
            disk.seek(disk.length()-1);
            int previous = disk.readUnsignedByte();
            disk.seek(disk.length()-1);
            disk.writeByte(previous ^ 1);
        }
        try (EncryptedAudioFile.Reader reader = new EncryptedAudioFile.Reader(file,"song",key)) {
            byte[] output = new byte[19];
            Arrays.fill(output,(byte) 9);
            assertThrows(IOException.class,() -> reader.readAt(EncryptedAudioFile.CHUNK,output,0,output.length));
            for (byte value : output) assertEquals(9,value);
        }
    }

    @Test public void freshFilesAndRewrittenRecordsAreRandomized() throws Exception {
        File file = temporary.newFile();
        EncryptedAudioFile.KeyCipher key = testKey();
        byte[] clear = new byte[EncryptedAudioFile.CHUNK];
        byte[] first;
        try (EncryptedAudioFile.Writer writer = new EncryptedAudioFile.Writer(file,clear.length,"song",key)) {
            writer.write(0,clear,0,clear.length);
            writer.finish();
            first=Files.readAllBytes(file.toPath());
            writer.write(0,clear,0,clear.length);
            writer.finish();
            assertFalse(Arrays.equals(first,Files.readAllBytes(file.toPath())));
        }
        try (EncryptedAudioFile.Writer writer = new EncryptedAudioFile.Writer(file,clear.length,"song",key)) {
            writer.write(0,clear,0,clear.length);
            writer.finish();
            assertFalse(Arrays.equals(first,Files.readAllBytes(file.toPath())));
        }
    }
}
