package io.github.huleixin.tingyu;

import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.List;
import java.util.Random;

// android/app/src/main/java/io/github/huleixin/tingyu/RearRandomVisualizer.java
// The existing native relay owns one bounded selection ledger for both screens, even with JS frozen.
final class RearRandomVisualizer {
    private static final LinkedHashMap<String, Selection> rules = new LinkedHashMap<>();
    private static final class Selection {
        String last = "", lastSong = "", overrideStamp = "";
        final Set<String> used = new LinkedHashSet<>();
    }

    /** Same song/rule returns its receipt. A complete round consumes each effective candidate once. */
    static synchronized String select(JSONObject policy, String song, String current) {
        if (policy == null || !policy.optBoolean("enabled") || song == null || song.isEmpty()) return current;
        final String workshopSeed = policy.optString("seed", "");
        final boolean workshopTarget = workshopSeed.endsWith(":workshop-front") || workshopSeed.endsWith(":workshop-rear");
        List<String> modes = new ArrayList<>();
        JSONArray values = policy.optJSONArray("modes");
        if (values != null) for (int i = 0; i < Math.min(64, values.length()); i++) {
            String mode = values.optString(i, "");
            boolean eligibleLength=mode.startsWith("ext:")
                ? workshopTarget && mode.length() <= 96 && mode.matches("ext:[a-z][a-z0-9]*(?:[.][a-z][a-z0-9-]*){1,5}")
                : mode.length() <= 64 && !RearFixedConfigProjection.spoofed(mode);
            if (!mode.isEmpty() && eligibleLength && !modes.contains(mode)) modes.add(mode);
        }
        if (modes.isEmpty()) return current;
        String seed = policy.optString("seed", "rear");
        // Session/screen owns the choice. Editing the pool applies to the next song,
        // rather than silently rebuilding the choice already on screen.
        Selection selection = rules.get(seed);
        if (selection == null) {
            selection = new Selection(); selection.last = current; rules.put(seed, selection);
            if (modes.contains(current)) selection.used.add(current);
            while (rules.size() > 8) rules.remove(rules.keySet().iterator().next());
        }
        // The initial song also represents an explicit manual override for the current song.
        String override = policy.optString("initialSongKey") + ":" + current;
        if (song.equals(policy.optString("initialSongKey")) && !override.equals(selection.overrideStamp)) {
            selection.overrideStamp = override;
            selection.last = current; selection.lastSong = song;
            if (modes.contains(current)) selection.used.add(current);
            return current;
        }
        if (song.equals(selection.lastSong)) return selection.last;
        // Reconcile install/entitlement/pool edits only on a new song. Keep a bounded round
        // and never reroll the already-issued same-song receipt.
        selection.used.retainAll(modes);
        List<String> candidates = new ArrayList<>(modes); candidates.removeAll(selection.used);
        if (candidates.isEmpty()) { selection.used.clear(); candidates = new ArrayList<>(modes); }
        // At the round boundary, avoid repeating the final stage when possible.
        if (candidates.size() > 1) candidates.remove(selection.last);
        String mode = candidates.get(new Random((seed + ":" + song).hashCode()).nextInt(candidates.size()));
        selection.last = mode; selection.lastSong = song; selection.used.add(mode);
        return mode;
    }
}
