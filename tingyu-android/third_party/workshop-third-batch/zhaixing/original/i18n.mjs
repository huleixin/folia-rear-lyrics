/** 摘星界面文案（zh-CN / zh-TW / en / in / vi）。键为中文原文，缺译时回退英文再回退原文。 */
export const LOCALES = Object.freeze(['zh-CN', 'zh-TW', 'en', 'in', 'vi']);

export const STRINGS = {
    '摘星': { 'zh-TW': '摘星', en: 'Stargazing', in: 'Memetik Bintang', vi: 'Hái Sao' },
    '银河': { 'zh-TW': '銀河', en: 'Galaxy', in: 'Galaksi', vi: 'Thiên hà' },
    '歌词': { 'zh-TW': '歌詞', en: 'Lyrics', in: 'Lirik', vi: 'Lời hát' },
    '透明背景': { 'zh-TW': '透明背景', en: 'Transparent background', in: 'Latar belakang transparan', vi: 'Nền trong suốt' },
    '透明背景 · 透出 Folia 自己的背景': {
        'zh-TW': '透明背景 · 透出 Folia 自己的背景',
        en: 'Transparent background · show Folia’s own backdrop',
        in: 'Latar belakang transparan · tampilkan latar Folia sendiri',
        vi: 'Nền trong suốt · để lộ nền của chính Folia',
    },
    '打开后隐藏银河、星云、银盘与星流等全部背景，只保留星尘歌词，露出 Folia 自己的背景。': {
        'zh-TW': '開啟後隱藏銀河、星雲、銀盤與星流等全部背景，只保留星塵歌詞，露出 Folia 自己的背景。',
        en: 'Hides the galaxy, nebula, disk and star stream, leaving only the stardust lyrics so Folia’s own background shows through.',
        in: 'Menyembunyikan galaksi, nebula, piringan, dan aliran bintang; hanya lirik debu bintang yang tersisa sehingga latar belakang Folia terlihat.',
        vi: 'Ẩn thiên hà, tinh vân, đĩa sao và dòng sao, chỉ giữ lời hát bụi sao để lộ nền của Folia.',
    },
    '配色方式': { 'zh-TW': '配色方式', en: 'Colour source', in: 'Sumber warna', vi: 'Nguồn màu' },
    '固定配色': { 'zh-TW': '固定配色', en: 'Fixed palette', in: 'Palet tetap', vi: 'Bảng màu cố định' },
    '跟随封面': { 'zh-TW': '跟隨封面', en: 'Follow cover art', in: 'Ikuti sampul', vi: 'Theo ảnh bìa' },
    '银河配色': { 'zh-TW': '銀河配色', en: 'Galaxy palette', in: 'Palet galaksi', vi: 'Bảng màu thiên hà' },
    '星河': { 'zh-TW': '星河', en: 'Star River', in: 'Sungai Bintang', vi: 'Sông Sao' },
    '极光': { 'zh-TW': '極光', en: 'Aurora', in: 'Aurora', vi: 'Cực quang' },
    '蔷薇': { 'zh-TW': '薔薇', en: 'Rose', in: 'Mawar', vi: 'Hoa hồng' },
    '鎏金': { 'zh-TW': '鎏金', en: 'Gilded', in: 'Sepuhan emas', vi: 'Mạ vàng' },
    '无可用封面时使用「{name}」。选择色板可固定配色。': {
        'zh-TW': '無可用封面時使用「{name}」。選擇色板可固定配色。',
        en: 'Uses “{name}” when no cover colours are available. Pick a palette to use a fixed look.',
        in: 'Memakai “{name}” bila warna sampul tidak tersedia. Pilih palet untuk tampilan tetap.',
        vi: 'Dùng “{name}” khi không có màu bìa. Chọn bảng màu để cố định phong cách.',
    },
    '银盘与星云': { 'zh-TW': '銀盤與星雲', en: 'Disk & nebula', in: 'Piringan & nebula', vi: 'Đĩa & tinh vân' },
    '银盘倾角': { 'zh-TW': '銀盤傾角', en: 'Disk tilt', in: 'Kemiringan piringan', vi: 'Độ nghiêng đĩa' },
    '旋转速度': { 'zh-TW': '旋轉速度', en: 'Orbit speed', in: 'Kecepatan rotasi', vi: 'Tốc độ quay' },
    '星云亮度': { 'zh-TW': '星雲亮度', en: 'Nebula brightness', in: 'Kecerahan nebula', vi: 'Độ sáng tinh vân' },
    '星尘聚字': { 'zh-TW': '星塵聚字', en: 'Stardust lettering', in: 'Huruf debu bintang', vi: 'Chữ bụi sao' },
    '飞行时长': { 'zh-TW': '飛行時長', en: 'Gather time', in: 'Waktu pengumpulan', vi: 'Thời gian tụ sao' },
    '成字时长': { 'zh-TW': '成字時長', en: 'Letter settle time', in: 'Waktu huruf terbentuk', vi: 'Thời gian thành chữ' },
    '歌词大小': { 'zh-TW': '歌詞大小', en: 'Lyric size', in: 'Ukuran lirik', vi: 'Cỡ lời hát' },
    '重点词': { 'zh-TW': '重點詞', en: 'Highlighted words', in: 'Kata sorotan', vi: 'Từ nhấn mạnh' },
    '下一句': { 'zh-TW': '下一句', en: 'Next line', in: 'Baris berikutnya', vi: 'Câu tiếp theo' },
    '关闭': { 'zh-TW': '關閉', en: 'Off', in: 'Mati', vi: 'Tắt' },
    '开启': { 'zh-TW': '開啟', en: 'On', in: 'Aktif', vi: 'Bật' },
    'WebGL 不可用，摘星暂时无法显示。': {
        'zh-TW': 'WebGL 不可用，摘星暫時無法顯示。',
        en: 'WebGL is unavailable, so Stargazing cannot be shown right now.',
        in: 'WebGL tidak tersedia, jadi Memetik Bintang belum dapat ditampilkan.',
        vi: 'WebGL không khả dụng nên Hái Sao tạm thời không thể hiển thị.',
    },
    '关闭提示': { 'zh-TW': '關閉提示', en: 'Dismiss', in: 'Tutup', vi: 'Đóng' },
};

export const normalizeLocale = (locale) => {
    const raw = String(locale ?? '').replace(/_/g, '-').toLowerCase();
    if (raw === 'zh-tw' || raw === 'zh-hk' || raw === 'zh-mo' || raw.includes('hant')) return 'zh-TW';
    if (raw === 'zh-cn' || raw === 'zh' || raw.startsWith('zh-')) return 'zh-CN';
    if (raw === 'in' || raw === 'id' || raw.startsWith('id-')) return 'in';
    if (raw === 'vi' || raw.startsWith('vi-')) return 'vi';
    return 'en';
};

export const translate = (text, locale) => {
    const key = normalizeLocale(locale);
    if (key === 'zh-CN') return String(text);
    const entry = STRINGS[text];
    return entry?.[key] ?? entry?.en ?? String(text);
};

export const format = (text, locale, values = {}) => translate(text, locale).replace(/\{(\w+)\}/g, (whole, name) =>
    Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : whole);

export const labelOf = (text) => ({
    'zh-CN': String(text),
    'zh-TW': STRINGS[text]?.['zh-TW'] ?? String(text),
    en: STRINGS[text]?.en ?? String(text),
    in: STRINGS[text]?.in ?? STRINGS[text]?.en ?? String(text),
    vi: STRINGS[text]?.vi ?? STRINGS[text]?.en ?? String(text),
});
