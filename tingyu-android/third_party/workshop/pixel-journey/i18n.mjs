/**
 * 像素旅途界面文案（zh-CN / zh-TW / en / in / vi）。
 * 键是中文原文；缺译时依次回退英文、原文。面板与 schema 引用的每个键都必须在这里有五种语言。
 */
export const LOCALES = Object.freeze(['zh-CN', 'zh-TW', 'en', 'in', 'vi']);

export const STRINGS = {
    '像素旅途': { 'zh-TW': '像素旅途', en: 'Pixel Journey', in: 'Perjalanan Piksel', vi: 'Hành trình điểm ảnh' },
    '透明背景': { 'zh-TW': '透明背景', en: 'Transparent background', in: 'Latar transparan', vi: 'Nền trong suốt' },
    '透明背景（透出 Folia 自己的背景）': {
        'zh-TW': '透明背景（透出 Folia 自己的背景）',
        en: 'Transparent background (show Folia’s own background)',
        in: 'Latar transparan (tampilkan latar belakang Folia sendiri)',
        vi: 'Nền trong suốt (hiện nền của chính Folia)',
    },
    '已开启': { 'zh-TW': '已開啟', en: 'On', in: 'Nyala', vi: 'Đang bật' },
    '已关闭': { 'zh-TW': '已關閉', en: 'Off', in: 'Mati', vi: 'Đang tắt' },
    '打开后不画满屏像素风景、底色、雨、扫描线、遮罩和围巾小狐，只保留像素歌词字（逐字上色、强调与可读描边）和译文，露出 Folia 自己的背景。': {
        'zh-TW': '開啟後不畫滿屏像素風景、底色、雨、掃描線、遮罩和圍巾小狐，只保留像素歌詞字（逐字上色、強調與可讀描邊）和譯文，露出 Folia 自己的背景。',
        en: 'Removes the full-screen pixel scenery, sky, rain, scanlines, veil and fox, keeping only the pixel lyric lettering (per-syllable colour, emphasis and a readable ink outline) and subtitles so Folia’s own background shows through.',
        in: 'Menghapus pemandangan piksel layar penuh, langit, hujan, garis pindai, lapisan gelap, dan rubah; hanya menyisakan huruf lirik piksel (warna per suku kata, aksen, dan garis tinta yang terbaca) serta terjemahan agar latar belakang Folia terlihat.',
        vi: 'Bỏ toàn bộ phong cảnh điểm ảnh toàn màn hình, nền trời, mưa, dòng quét, lớp phủ và cáo; chỉ giữ chữ lời hát điểm ảnh (tô màu từng chữ, nhấn mạnh và viền mực dễ đọc) cùng phụ đề để lộ nền của Folia.',
    },
    '关闭': { 'zh-TW': '關閉', en: 'Off', in: 'Mati', vi: 'Tắt' },
    '开启': { 'zh-TW': '開啟', en: 'On', in: 'Nyala', vi: 'Bật' },
    '自动': { 'zh-TW': '自動', en: 'Auto', in: 'Otomatis', vi: 'Tự động' },
    '秒': { 'zh-TW': '秒', en: 's', in: 'dtk', vi: 'giây' },
    '演出': { 'zh-TW': '演出', en: 'Perform', in: 'Aksi', vi: 'Trình diễn' },
    '风景': { 'zh-TW': '風景', en: 'Scenery', in: 'Pemandangan', vi: 'Phong cảnh' },
    '显示': { 'zh-TW': '顯示', en: 'Display', in: 'Tampilan', vi: 'Hiển thị' },
    '已选 {n} 项': { 'zh-TW': '已選 {n} 項', en: '{n} selected', in: '{n} dipilih', vi: 'Đã chọn {n}' },
    '自动搭配': { 'zh-TW': '自動搭配', en: 'Auto mix', in: 'Campuran otomatis', vi: 'Tự động phối' },
    '可多选，跟随唱速和重复句切换。': {
        'zh-TW': '可多選，跟隨唱速和重複句切換。',
        en: 'Pick any number; acts follow singing speed and repeated lines.',
        in: 'Bisa pilih banyak; aksi mengikuti kecepatan vokal dan baris berulang.',
        vi: 'Chọn nhiều tùy ý; kiểu trình diễn theo tốc độ hát và câu lặp.',
    },
    '可多选，沿途依次经过所选风景。': {
        'zh-TW': '可多選，沿途依次經過所選風景。',
        en: 'Pick any number; the journey passes through them in order.',
        in: 'Bisa pilih banyak; perjalanan melewatinya berurutan.',
        vi: 'Chọn nhiều tùy ý; hành trình đi qua theo thứ tự.',
    },
    '无法创建像素画布，像素旅途暂时无法显示。': {
        'zh-TW': '無法建立像素畫布，像素旅途暫時無法顯示。',
        en: 'The pixel canvas could not be created, so Pixel Journey cannot be shown right now.',
        in: 'Kanvas piksel tidak dapat dibuat, jadi Perjalanan Piksel belum bisa ditampilkan.',
        vi: 'Không thể tạo khung điểm ảnh nên Hành trình điểm ảnh tạm thời chưa hiển thị được.',
    },
    '演出方式': { 'zh-TW': '演出方式', en: 'Act style', in: 'Gaya aksi', vi: 'Kiểu trình diễn' },
    '立体镜头': { 'zh-TW': '立體鏡頭', en: '3D camera', in: 'Kamera 3D', vi: 'Máy quay 3D' },
    '围巾小狐': { 'zh-TW': '圍巾小狐', en: 'Scarf fox', in: 'Rubah berselendang', vi: 'Cáo quàng khăn' },
    '歌词触发星雨、花瓣与浪花': {
        'zh-TW': '歌詞觸發星雨、花瓣與浪花',
        en: 'Word-triggered star rain, petals & waves',
        in: 'Hujan bintang, kelopak & ombak dari kata',
        vi: 'Mưa sao, cánh hoa & sóng theo lời hát',
    },
    '旅途节奏': { 'zh-TW': '旅途節奏', en: 'Journey rhythm', in: 'Irama perjalanan', vi: 'Nhịp hành trình' },
    '沿途风景': { 'zh-TW': '沿途風景', en: 'Scenery', in: 'Pemandangan', vi: 'Phong cảnh' },
    '换景': { 'zh-TW': '換景', en: 'Scene changes', in: 'Ganti pemandangan', vi: 'Đổi cảnh' },
    '像素密度': { 'zh-TW': '像素密度', en: 'Pixel density', in: 'Kepadatan piksel', vi: 'Mật độ điểm ảnh' },
    '译文': { 'zh-TW': '譯文', en: 'Subtitles', in: 'Terjemahan', vi: 'Bản dịch' },
    '画面': { 'zh-TW': '畫面', en: 'Picture', in: 'Gambar', vi: 'Hình ảnh' },
    '景物移动速度': { 'zh-TW': '景物移動速度', en: 'Scenery scroll speed', in: 'Kecepatan gerak pemandangan', vi: 'Tốc độ cảnh vật' },
    '跳跃与运镜': { 'zh-TW': '跳躍與運鏡', en: 'Jump & camera motion', in: 'Lompatan & gerak kamera', vi: 'Nhảy & chuyển động máy quay' },
    '透视深度': { 'zh-TW': '透視深度', en: 'Perspective depth', in: 'Kedalaman perspektif', vi: 'Độ sâu phối cảnh' },
    '像素碎片': { 'zh-TW': '像素碎片', en: 'Pixel particles', in: 'Partikel piksel', vi: 'Mảnh vụn điểm ảnh' },
    '每处停留': { 'zh-TW': '每處停留', en: 'Dwell per scene', in: 'Lama tiap pemandangan', vi: 'Thời gian mỗi cảnh' },
    '歌词大小': { 'zh-TW': '歌詞大小', en: 'Lyric size', in: 'Ukuran lirik', vi: 'Cỡ lời hát' },
    '背景压暗': { 'zh-TW': '背景壓暗', en: 'Background dim', in: 'Peredupan latar', vi: 'Làm tối nền' },
    '复古扫描线': { 'zh-TW': '復古掃描線', en: 'Retro scanlines', in: 'Garis pindai retro', vi: 'Dòng quét cổ điển' },
    '沿途风景的多选位掩码（0–63）：0 为自动/全部，第 1–6 位分别对应六处风景；自定义面板用复选框写入同一掩码。': {
        'zh-TW': '沿途風景的多選位元遮罩（0–63）：0 為自動／全部，第 1–6 位分別對應六處風景；自訂面板用核取方塊寫入同一遮罩。',
        en: 'Multi-select bitmask for the scenery (0–63): 0 means automatic/all; bits 1–6 select the six landscapes. The custom panel uses checkboxes that write this same mask.',
        in: 'Bitmask pilihan ganda untuk pemandangan (0–63): 0 berarti otomatis/semua; bit 1–6 memilih enam lanskap. Panel khusus memakai kotak centang yang menulis mask yang sama.',
        vi: 'Bitmask chọn nhiều phong cảnh (0–63): 0 là tự động/tất cả; bit 1–6 chọn sáu phong cảnh. Bảng riêng dùng hộp kiểm ghi cùng bitmask này.',
    },
    '演出方式的多选位掩码（0–7）：0 为自动/全部，第 1–3 位分别对应踩字冒险、像素爆破、世界漫游。': {
        'zh-TW': '演出方式的多選位元遮罩（0–7）：0 為自動／全部，第 1–3 位分別對應踩字冒險、像素爆破、世界漫遊。',
        en: 'Multi-select bitmask for performance acts (0–7): 0 means automatic/all; bits 1–3 select Step Adventure, Pixel Blast and World Roam.',
        in: 'Bitmask pilihan ganda untuk aksi panggung (0–7): 0 berarti otomatis/semua; bit 1–3 memilih Petualangan Pijak Huruf, Ledakan Piksel, dan Jelajah Dunia.',
        vi: 'Bitmask chọn nhiều kiểu trình diễn (0–7): 0 là tự động/tất cả; bit 1–3 là Phiêu lưu bước chữ, Nổ điểm ảnh và Dạo quanh thế giới.',
    },
    '景物随歌词推进的移动速度（百分比，100 为上游默认）。': {
        'zh-TW': '景物隨歌詞推進的移動速度（百分比，100 為上游預設）。',
        en: 'How fast the scenery moves with the lyrics (percent; 100 is the upstream default).',
        in: 'Seberapa cepat pemandangan bergerak mengikuti lirik (persen; 100 adalah bawaan upstream).',
        vi: 'Tốc độ cảnh vật trôi theo lời hát (phần trăm; 100 là mặc định upstream).',
    },
    '跳跃、入场与运镜的幅度（百分比，0 关闭动作）。': {
        'zh-TW': '跳躍、入場與運鏡的幅度（百分比，0 關閉動作）。',
        en: 'Amount of jumping, entrance and camera movement (percent; 0 turns motion off).',
        in: 'Besarnya lompatan, kemunculan, dan gerak kamera (persen; 0 mematikan gerakan).',
        vi: 'Biên độ nhảy, xuất hiện và chuyển động máy quay (phần trăm; 0 tắt chuyển động).',
    },
    '是否画围巾小狐；透明背景模式下不画。': {
        'zh-TW': '是否畫圍巾小狐；透明背景模式下不畫。',
        en: 'Draws the little scarf fox. Hidden in transparent-background mode.',
        in: 'Menggambar rubah kecil berselendang. Disembunyikan dalam mode latar transparan.',
        vi: 'Vẽ chú cáo quàng khăn. Ẩn trong chế độ nền trong suốt.',
    },
    '歌词像素字的整体大小（百分比，100 为上游默认）。': {
        'zh-TW': '歌詞像素字的整體大小（百分比，100 為上游預設）。',
        en: 'Overall size of the pixel lyric lettering (percent; 100 is the upstream default).',
        in: 'Ukuran keseluruhan huruf lirik piksel (persen; 100 adalah bawaan upstream).',
        vi: 'Cỡ tổng thể của chữ lời hát điểm ảnh (phần trăm; 100 là mặc định upstream).',
    },
    '是否画歌词译文（标题画面始终显示歌手）；译文内容跟随 Folia 的字幕设置。': {
        'zh-TW': '是否畫歌詞譯文（標題畫面始終顯示歌手）；譯文內容跟隨 Folia 的字幕設定。',
        en: 'Draws the lyric translation (title cards always show the artist). Which text appears follows Folia’s subtitle settings.',
        in: 'Menggambar terjemahan lirik (kartu judul selalu menampilkan artis). Teks yang tampil mengikuti pengaturan subtitle Folia.',
        vi: 'Vẽ bản dịch lời hát (thẻ tiêu đề luôn hiện ca sĩ). Nội dung hiện theo cài đặt phụ đề của Folia.',
    },
    '逐字点亮与句间穿行时喷出的像素碎片数量（百分比；同时控制散字幅度）。': {
        'zh-TW': '逐字點亮與句間穿行時噴出的像素碎片數量（百分比；同時控制散字幅度）。',
        en: 'Number of pixel particles burst on each syllable and between lines (percent; also controls how far glyphs scatter).',
        in: 'Jumlah partikel piksel yang meletup tiap suku kata dan antar baris (persen; juga mengatur seberapa jauh huruf berserakan).',
        vi: 'Số mảnh vụn điểm ảnh bung ra theo từng chữ và giữa các dòng (phần trăm; cũng điều khiển độ tán xạ của chữ).',
    },
    '复古扫描线强度（百分比，0 关闭）。': {
        'zh-TW': '復古掃描線強度（百分比，0 關閉）。',
        en: 'Strength of the retro scanline overlay (percent; 0 turns it off).',
        in: 'Kekuatan lapisan garis pindai retro (persen; 0 mematikannya).',
        vi: 'Cường độ lớp dòng quét cổ điển (phần trăm; 0 tắt).',
    },
    '在风景上叠加的深色压暗强度（百分比，0 关闭）。': {
        'zh-TW': '在風景上疊加的深色壓暗強度（百分比，0 關閉）。',
        en: 'Strength of the dark veil over the scenery (percent; 0 turns it off).',
        in: 'Kekuatan lapisan gelap di atas pemandangan (persen; 0 mematikannya).',
        vi: 'Cường độ lớp tối phủ lên phong cảnh (phần trăm; 0 tắt).',
    },
    '每处风景的停留时长（秒）。': {
        'zh-TW': '每處風景的停留時長（秒）。',
        en: 'How long each scenery stays on screen (seconds).',
        in: 'Berapa lama setiap pemandangan tampil (detik).',
        vi: 'Mỗi phong cảnh lưu lại bao lâu (giây).',
    },
    '歌词触发的星雨、花瓣、浪花等像素魔法效果；透明背景模式下关闭。': {
        'zh-TW': '歌詞觸發的星雨、花瓣、浪花等像素魔法效果；透明背景模式下關閉。',
        en: 'Pixel magic triggered by keywords (star rain, petals, waves). Switched off in transparent-background mode.',
        in: 'Sihir piksel yang dipicu kata kunci (hujan bintang, kelopak, ombak). Dimatikan dalam mode latar transparan.',
        vi: 'Phép màu điểm ảnh kích hoạt bởi từ khóa (mưa sao, cánh hoa, sóng). Tắt trong chế độ nền trong suốt.',
    },
    '像素画布密度：0 粗颗粒、1 标准、2 细腻。': {
        'zh-TW': '像素畫布密度：0 粗顆粒、1 標準、2 細膩。',
        en: 'Pixel canvas density: 0 coarse, 1 standard, 2 fine.',
        in: 'Kepadatan kanvas piksel: 0 kasar, 1 standar, 2 halus.',
        vi: 'Mật độ khung điểm ảnh: 0 thô, 1 tiêu chuẩn, 2 mịn.',
    },
    '旅途镜头的接力方式：0 自动接力、1 侧向跟拍、2 斜后追逐、3 高空俯瞰。': {
        'zh-TW': '旅途鏡頭的接力方式：0 自動接力、1 側向跟拍、2 斜後追逐、3 高空俯瞰。',
        en: 'How the travelling shot is handed over: 0 auto relay, 1 side tracking, 2 rear chase, 3 high overhead.',
        in: 'Cara pengambilan gambar perjalanan: 0 estafet otomatis, 1 ikut dari samping, 2 kejar dari belakang, 3 lihat dari atas.',
        vi: 'Cách chuyển cảnh hành trình: 0 tự động nối tiếp, 1 quay ngang, 2 đuổi từ phía sau, 3 nhìn từ trên cao.',
    },
    '镜头透视深度（百分比，0 关闭透视）。': {
        'zh-TW': '鏡頭透視深度（百分比，0 關閉透視）。',
        en: 'Perspective depth of the camera (percent; 0 turns perspective off).',
        in: 'Kedalaman perspektif kamera (persen; 0 mematikan perspektif).',
        vi: 'Độ sâu phối cảnh của máy quay (phần trăm; 0 tắt phối cảnh).',
    },
    '自动接力': { 'zh-TW': '自動接力', en: 'Auto relay', in: 'Estafet otomatis', vi: 'Tự động nối tiếp' },
    '侧向跟拍': { 'zh-TW': '側向跟拍', en: 'Side tracking', in: 'Ikut dari samping', vi: 'Quay ngang' },
    '斜后追逐': { 'zh-TW': '斜後追逐', en: 'Rear chase', in: 'Kejar dari belakang', vi: 'Đuổi phía sau' },
    '高空俯瞰': { 'zh-TW': '高空俯瞰', en: 'High overhead', in: 'Dari atas', vi: 'Trên cao' },
    '踩字冒险': { 'zh-TW': '踩字冒險', en: 'Step Adventure', in: 'Petualangan Pijak Huruf', vi: 'Phiêu lưu bước chữ' },
    '像素爆破': { 'zh-TW': '像素爆破', en: 'Pixel Blast', in: 'Ledakan Piksel', vi: 'Nổ điểm ảnh' },
    '世界漫游': { 'zh-TW': '世界漫遊', en: 'World Roam', in: 'Jelajah Dunia', vi: 'Dạo quanh thế giới' },
    '落日海港': { 'zh-TW': '落日海港', en: 'Sunset Harbour', in: 'Pelabuhan Senja', vi: 'Bến cảng hoàng hôn' },
    '萤火森林': { 'zh-TW': '螢火森林', en: 'Firefly Forest', in: 'Hutan Kunang-kunang', vi: 'Rừng đom đóm' },
    '云上风车': { 'zh-TW': '雲上風車', en: 'Windmills in the Clouds', in: 'Kincir di Awan', vi: 'Cối xay trên mây' },
    '霓虹雨巷': { 'zh-TW': '霓虹雨巷', en: 'Neon Rain Alley', in: 'Lorong Hujan Neon', vi: 'Ngõ mưa neon' },
    '深海遗迹': { 'zh-TW': '深海遺跡', en: 'Deep-sea Ruins', in: 'Reruntuhan Dasar Laut', vi: 'Di tích đáy biển' },
    '星河彼岸': { 'zh-TW': '星河彼岸', en: 'Beyond the Star River', in: 'Seberang Sungai Bintang', vi: 'Bờ bên kia sông sao' },
    '粗颗粒': { 'zh-TW': '粗顆粒', en: 'Coarse', in: 'Kasar', vi: 'Thô' },
    '标准': { 'zh-TW': '標準', en: 'Standard', in: 'Standar', vi: 'Tiêu chuẩn' },
    '细腻': { 'zh-TW': '細膩', en: 'Fine', in: 'Halus', vi: 'Mịn' },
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
