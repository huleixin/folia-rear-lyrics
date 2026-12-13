// Content-addressed URLs survive power transitions. Only the current epoch
// may commit a decoded image. The active custom photo stays pinned during a swap.
export function projectedImages(read:(id:string, guard:number)=>Promise<Uint8Array>, current:()=>number) {
    const urls = new Map<string,string>();
    async function resolve(root:any, guard:number, active?:string) {
        const photo = root.background?.customImage;
        let missing = false;
        let dimensions: string | undefined;
        const check = () => { if (guard !== current()) throw Error('retired image'); };
        async function visit(value:any):Promise<void> {
            if (!value || typeof value !== 'object') return;
            for (const key of Object.keys(value)) {
                check();
                const item = value[key];
                if (typeof item !== 'string' || !item.startsWith('theme-resource:')) {
                    if (typeof item === 'object') await visit(item);
                    continue;
                }
                const id = item.slice('theme-resource:'.length);
                const custom = value === photo && key === 'url';
                const cached = urls.get(id);
                let url = cached;
                try {
                    if (!url) {
                        const raw = await read(id,guard);
                        check();
                        url = URL.createObjectURL(new Blob([raw as BlobPart]));
                    }
                    if (custom && url !== active) {
                        const image = new Image();
                        image.src = url;
                        await image.decode();
                        check();
                        if (!image.naturalWidth || !image.naturalHeight) throw Error('invalid photo');
                        dimensions = image.naturalWidth + 'x' + image.naturalHeight;
                    }
                } catch {
                    if (url && !cached) URL.revokeObjectURL(url);
                    check();
                    // Keep lyrics/clock live even if the provider is temporarily
                    // unavailable. A new activation can fetch the photo again.
                    if (custom) missing = true;
                    value[key] = null;
                    continue;
                }
                urls.delete(id);
                urls.set(id,url);
                value[key] = url;
                if (urls.size > 32) {
                    for (const [old, candidate] of urls) {
                        if (candidate === active || candidate === photo?.url) continue;
                        urls.delete(old);
                        URL.revokeObjectURL(candidate);
                        break;
                    }
                }
            }
        }
        await visit(root);
        check();
        return {missing, dimensions};
    }
    return Object.assign(resolve, {clear() {
        for (const url of urls.values()) URL.revokeObjectURL(url);
        urls.clear();
    }});
}
