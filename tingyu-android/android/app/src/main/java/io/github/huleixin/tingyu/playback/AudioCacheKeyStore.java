package io.github.huleixin.tingyu.playback;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import java.io.IOException;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** A non-exportable cache-only key wraps one randomly generated content key per audio file. */
final class AudioCacheKeyStore {
    private static final String ALIAS = "tingyu.audio-cache.wrap.v2";
    static final EncryptedAudioFile.KeyCipher CIPHER = AudioCacheKeyStore::createCipher;
    private static SecretKey cachedKey;

    private static synchronized SecretKey key(boolean create) throws GeneralSecurityException, IOException {
        if (cachedKey != null) return cachedKey;
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        SecretKey key = (SecretKey) store.getKey(ALIAS, null);
        if (key == null && create) {
            KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            generator.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setKeySize(256)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true)
                .build());
            key = generator.generateKey();
        }
        if (key == null) throw new IOException("Audio cache key unavailable");
        cachedKey = key;
        return key;
    }

    private static Cipher createCipher(int mode, byte[] iv) throws GeneralSecurityException, IOException {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        if (mode == Cipher.ENCRYPT_MODE) cipher.init(mode, key(true));
        else cipher.init(mode, key(false), new GCMParameterSpec(128, iv));
        return cipher;
    }
}
