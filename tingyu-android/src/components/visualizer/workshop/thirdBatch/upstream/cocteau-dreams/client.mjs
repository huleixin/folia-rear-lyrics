// Cocteau Dreams — a Folia lyric style (Folium 1 mod, client entry only).
// Light particles leave long-exposure trails; 3D lyric letters condense out of those trails
// and ride a slow fluid flow. See README.md.
import { mountCocteau } from './lib/mount.mjs';
import { SETTINGS } from './lib/settings.mjs';

const MOD_ID = 'cocteau-dreams';
const BRAND = 'Cocteau Dreams';
const GRANT_KEY = 'coverGrant'; // storage key: the host file grant of the chosen cover

export function createShared() {
  const listeners = new Set();
  const shared = {
    coverUrl: null,
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    setCover(url) { shared.coverUrl = url || null; listeners.forEach((f) => f()); },
  };
  return shared;
}

export default function activate(folium) {
  const shared = createShared();
  const warn = (what, e) => folium.log?.warn?.(`${MOD_ID}: ${what}: ${e && e.message}`);

  // Cover reads and writes run one at a time, so a slow startup restore or a second command
  // can never overwrite a newer choice or leave a grant behind.
  let queue = Promise.resolve();
  const serial = (job) => {
    const run = queue.then(job);
    queue = run.catch(() => {});
    return run;
  };
  // The host keeps a grant until it is released; deleting our storage key is not enough.
  const release = async (grantId) => {
    if (!grantId) return;
    try {
      await folium.ui.releaseFile(grantId);
    } catch (e) {
      warn('could not release a cover file grant', e);
    }
  };

  folium.registries.visualizers.register({
    id: 'lyric',
    label: { en: BRAND, es: BRAND },
    order: 440,
    mount: (container, ctx) => mountCocteau(folium, container, ctx, shared),
    settings: SETTINGS,
    // we paint our own (cover) background; subtitles and translations stay with the host
    hostLayers: { background: false, subtitles: true },
  });

  // Optional: a high-resolution cover supplied by the owner (used instead of the song's cover).
  folium.registries.commands.register({
    id: 'pick-cover',
    label: { en: `${BRAND}: choose a high-resolution cover…`, es: `${BRAND}: elegir portada en alta resolución…` },
    description: { en: 'Pick an image to use instead of the song cover (its colours always apply; turn on Show cover to see it).', es: 'Elegí una imagen en lugar de la portada (sus colores se aplican siempre; activá Mostrar portada para verla).' },
    run: async () => {
      const f = await folium.ui.pickFile({ accept: 'image', persist: true });
      if (!f) return { message: 'Cancelled' };
      return serial(async () => {
        let oldId;
        try {
          oldId = await folium.storage.get(GRANT_KEY);
          if (f.grantId) await folium.storage.set(GRANT_KEY, f.grantId);
          else await folium.storage.delete(GRANT_KEY);
        } catch (e) {
          if (f.grantId !== oldId) await release(f.grantId); // not saved: keep the old cover
          throw e;
        }
        shared.setCover(f.url);
        if (oldId !== f.grantId) await release(oldId);
        return { message: `Cover set: ${f.name}` };
      });
    },
  });
  folium.registries.commands.register({
    id: 'clear-cover',
    label: { en: `${BRAND}: use the song cover again`, es: `${BRAND}: volver a la portada de la canción` },
    description: { en: 'Go back to the song cover (visible with Show cover on).', es: 'Vuelve a la portada de la canción (visible con Mostrar portada activado).' },
    run: () => serial(async () => {
      const oldId = await folium.storage.get(GRANT_KEY);
      await folium.storage.delete(GRANT_KEY);
      shared.setCover(null);
      await release(oldId);
      return { message: 'Using the song cover' };
    }),
  });

  if (folium.env && folium.env.context === 'main') {
    serial(async () => {
      const gid = await folium.storage.get(GRANT_KEY);
      if (!gid) return;
      const f = await folium.ui.restoreFile(gid);
      if (f) shared.setCover(f.url);
      else await folium.storage.delete(GRANT_KEY); // the file is gone: forget the stale id
    }).catch((e) => warn('could not restore the chosen cover', e));
  }
}
