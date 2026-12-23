/**
 * 换景界面文案：zh-CN / zh-TW / en / in / vi。键是简体中文原文，值依次为繁体、英语、印尼语、越南语。
 * 缺译时依次回退到英语和原文；五种语言都在这里，不依赖 Folia 的界面语言表。
 */
export const LOCALES = Object.freeze(['zh-CN', 'zh-TW', 'en', 'in', 'vi']);

export const STRINGS = Object.freeze({
    "换景": ["換景", "Scene Shift", "Pergantian Latar", "Chuyển Cảnh"],
    "换景 · 复古纸感": ["換景 · 復古紙感", "Scene Shift · Retro Paper", "Pergantian Latar · Kertas Retro", "Chuyển Cảnh · Giấy Hoài Cổ"],
    "换景把一首歌切成段落，每段在横线纸、线场和剪报拼贴之间换景；一句歌词再切成几镜。画面只跟歌词时间走，拖动进度条也会跟着换。": ["換景把一首歌切成段落，每段在橫線紙、線場和剪報拼貼之間換景；一句歌詞再切成幾鏡。畫面只跟歌詞時間走，拖動進度條也會跟著換。", "Scene Shift cuts a song into sections and moves between ruled paper, thread fields and torn-paper collages; each line is cut into shots. Everything follows lyric time, so seeking moves the scenery with it.", "Pergantian Latar memotong lagu menjadi bagian dan berganti antara kertas bergaris, ladang benang, dan kolase potongan koran; tiap baris dipecah menjadi beberapa bidikan. Semua mengikuti waktu lirik, jadi menggeser bilah waktu juga menggeser latarnya.", "Chuyển Cảnh chia bài hát thành từng đoạn, luân chuyển giữa giấy kẻ dòng, bãi chỉ và cắt dán báo; mỗi dòng lời lại chia thành vài khung. Mọi thứ chạy theo thời gian lời hát nên tua cũng đổi cảnh theo."],
    "歌词": ["歌詞", "Lyrics", "Lirik", "Lời hát"],
    "纸面": ["紙面", "Paper", "Kertas", "Mặt giấy"],
    "布景与转场": ["佈景與轉場", "Scenes & transitions", "Latar & transisi", "Cảnh & chuyển tiếp"],
    "动势": ["動勢", "Motion", "Gerakan", "Chuyển động"],
    "歌词排版": ["歌詞排版", "Lyric layout", "Tata letak lirik", "Trình bày lời"],
    "手写与页码": ["手寫與頁碼", "Marks & folio", "Coretan & nomor halaman", "Nét bút & số trang"],
    "纸面点缀": ["紙面點綴", "Paper touches", "Hiasan kertas", "Trang trí giấy"],
    "颜色": ["顏色", "Colour", "Warna", "Màu sắc"],
    "布景选择": ["佈景選擇", "Scenery", "Pilihan latar", "Chọn cảnh"],
    "转场": ["轉場", "Transitions", "Transisi", "Chuyển tiếp"],
    "动画强度": ["動畫強度", "Motion intensity", "Intensitas gerak", "Cường độ chuyển động"],
    "纸张流速": ["紙張流速", "Paper speed", "Kecepatan kertas", "Tốc độ giấy"],
    "倒数拍": ["倒數拍", "Count-in", "Hitung mundur", "Đếm nhịp"],
    "歌词大小": ["歌詞大小", "Lyric size", "Ukuran lirik", "Cỡ lời hát"],
    "纸背压痕": ["紙背壓痕", "Reverse-page ghost", "Jejak halaman belakang", "Vết hằn mặt sau trang"],
    "手写批注": ["手寫批註", "Handwritten marks", "Coretan tangan", "Ghi chú viết tay"],
    "段落页码": ["段落頁碼", "Section folio", "Nomor bagian", "Số đoạn"],
    "纸面小物": ["紙面小物", "Paper props", "Properti kertas", "Đạo cụ giấy"],
    "纸面肌理": ["紙面肌理", "Paper texture", "Tekstur kertas", "Vân giấy"],
    "斜照侧光": ["斜照側光", "Raking light", "Cahaya samping", "Ánh sáng xiên"],
    "透明背景": ["透明背景", "Transparent background", "Latar transparan", "Nền trong suốt"],
    "朱砂强调色": ["硃砂強調色", "Cinnabar accent", "Aksen merah sinabar", "Màu nhấn chu sa"],
    "随段换景": ["隨段換景", "Follow sections", "Ikuti bagian", "Theo đoạn"],
    "横线纸": ["橫線紙", "Ruled paper", "Kertas bergaris", "Giấy kẻ dòng"],
    "线场": ["線場", "Thread field", "Ladang benang", "Bãi chỉ"],
    "剪报拼贴": ["剪報拼貼", "Torn-paper collage", "Kolase potongan koran", "Cắt dán báo"],
    "轮番换景": ["輪番換景", "Rotate all three", "Putar ketiganya", "Luân phiên ba cảnh"],
    "随段转场": ["隨段轉場", "Auto transitions", "Transisi otomatis", "Tự động chuyển tiếp"],
    "斜切": ["斜切", "Slanted wipe", "Sapuan miring", "Quét chéo"],
    "抽离": ["抽離", "Pull away", "Tarik menjauh", "Kéo rời"],
    "百叶": ["百葉", "Blinds", "Kerai", "Rèm lá"],
    "故障": ["故障", "Glitch", "Glitch", "Nhiễu hình"],
    "直接切换": ["直接切換", "Cut", "Potong langsung", "Cắt thẳng"],
    "平静": ["平靜", "Calm", "Tenang", "Điềm tĩnh"],
    "标准": ["標準", "Normal", "Normal", "Tiêu chuẩn"],
    "混乱": ["混亂", "Wild", "Liar", "Hỗn loạn"],
    "关闭": ["關閉", "Off", "Mati", "Tắt"],
    "开启": ["開啟", "On", "Nyala", "Bật"],
    "恢复默认": ["恢復預設", "Restore defaults", "Pulihkan bawaan", "Khôi phục mặc định"],
    "所有设置都会随 Folia 的视觉配置一起导出。": ["所有設定都會隨 Folia 的視覺設定一起匯出。", "Every setting is included when Folia exports its visual configuration.", "Semua pengaturan ikut diekspor bersama konfigurasi visual Folia.", "Mọi thiết lập đều được xuất cùng cấu hình hình ảnh của Folia."],
    "浏览器不支持画布，换景暂时无法显示。": ["瀏覽器不支援畫布，換景暫時無法顯示。", "Canvas is unavailable, so Scene Shift cannot be shown right now.", "Kanvas tidak tersedia, jadi Pergantian Latar belum dapat ditampilkan.", "Trình duyệt không hỗ trợ canvas nên Chuyển Cảnh tạm thời không thể hiển thị."],
    "已刊": ["已刊", "Published", "Terbit", "Đã in"],
    "换景渲染出错，请查看开发者控制台。": ["換景渲染出錯，請查看開發者主控台。", "Scene Shift failed to render. Check the developer console.", "Pergantian Latar gagal dirender. Periksa konsol pengembang.", "Chuyển Cảnh gặp lỗi khi vẽ. Hãy xem bảng điều khiển nhà phát triển."],
    "打开后去掉不透明的纸面与底纹，只保留歌词、拼贴和点缀，露出 Folia 自己的背景。": ["開啟後去掉不透明的紙面與底紋，只保留歌詞、拼貼和點綴，露出 Folia 自己的背景。", "Hides the opaque paper and textures, keeping only lyrics, collage and ornaments so Folia's own background shows through.", "Sembunyikan kertas dan tekstur buram, sisakan lirik, kolase, dan hiasan agar latar belakang Folia terlihat.", "Ẩn giấy và vân nền đục, chỉ giữ lời hát, cắt dán và trang trí để lộ nền riêng của Folia."],
    "按段落角色自动选布景，或固定一种，或让三种轮番出现。": ["按段落角色自動選佈景，或固定一種，或讓三種輪番出現。", "Pick scenery based on each section's role, pin one set, or rotate all three.", "Pilih latar menurut peran bagian, kunci satu set, atau putar ketiganya.", "Tự chọn cảnh theo vai trò của đoạn, cố định một cảnh, hoặc luân phiên cả ba."],
    "布景更换时的过场；只有布景真的换了才出现。": ["佈景更換時的過場；只有佈景真的換了才出現。", "How one set hands over to the next; it only appears when the scenery actually changes.", "Cara satu latar berganti ke latar berikutnya; hanya muncul saat latarnya benar-benar berubah.", "Cách một cảnh chuyển sang cảnh kế; chỉ xuất hiện khi cảnh thực sự đổi."],
    "布景和字句摆动的幅度：平静更克制，混乱更放飞。": ["佈景和字句擺動的幅度：平靜更克制，混亂更奔放。", "How far the scenery and lettering swing: calm holds back, wild lets go.", "Seberapa jauh latar dan huruf bergerak: tenang lebih hati-hati, liar lebih bebas.", "Biên độ dao động của cảnh và chữ: điềm tĩnh tiết chế hơn, hỗn loạn phóng khoáng hơn."],
    "横线纸滚动、报页下移与线场穿行的速度。": ["橫線紙滾動、報頁下移與線場穿行的速度。", "How fast the ruled paper scrolls, the newsprint moves and the thread field travels.", "Kecepatan kertas bergaris bergulir, halaman koran bergerak, dan ladang benang melintas.", "Tốc độ cuộn giấy kẻ dòng, trang báo trôi và bãi chỉ chuyển động."],
    "在强拍段落到来前倒数 3、2、1。": ["在強拍段落到來前倒數 3、2、1。", "Counts 3, 2, 1 before a loud section lands.", "Menghitung 3, 2, 1 sebelum bagian keras datang.", "Đếm ngược 3, 2, 1 trước khi đoạn mạnh bắt đầu."],
    "在 Folia 的歌词字号之上，再放大或缩小换景的字。": ["在 Folia 的歌詞字號之上，再放大或縮小換景的字。", "Makes Scene Shift's lettering larger or smaller on top of Folia's own lyric size.", "Memperbesar atau memperkecil huruf Pergantian Latar di atas ukuran lirik Folia sendiri.", "Phóng to hoặc thu nhỏ chữ của Chuyển Cảnh dựa trên cỡ lời hát sẵn có của Folia."],
    "在歌词身后压出一个放大的浅色主字，像纸背透出的墨痕。": ["在歌詞身後壓出一個放大的淺色主字，像紙背透出的墨痕。", "Presses a large pale main word behind the lyrics, like ink showing through from the back of the page.", "Membubuhkan huruf utama pucat berukuran besar di belakang lirik, seperti tinta yang tembus dari balik kertas.", "In một chữ chính lớn, nhạt màu phía sau lời hát, như mực thấm từ mặt sau trang giấy."],
    "朱砂圈画、图钉红线和「已刊」印章这些唱到才落下的笔记。": ["硃砂圈畫、圖釘紅線和「已刊」印章這些唱到才落下的筆記。", "Cinnabar ink rings, pins with red thread and a “published” stamp, each landing as its word is sung.", "Lingkaran tinta merah, paku payung dengan benang merah, dan cap “terbit” yang jatuh saat katanya dinyanyikan.", "Vòng mực chu sa, ghim chỉ đỏ và con dấu “đã in”, tất cả đáp xuống khi từ được hát tới."],
    "在页角标出当前段落和总段数。": ["在頁角標出當前段落和總段數。", "Marks the current section and the total at the page corner.", "Menandai bagian saat ini dan jumlahnya di sudut halaman.", "Ghi đoạn hiện tại và tổng số đoạn ở góc trang."],
    "咖啡渍、回形针、修正带、拍立得、便签、剪报小纸片和邮票。": ["咖啡漬、迴紋針、修正帶、拍立得、便利貼、剪報小紙片和郵票。", "Coffee stains, paper clips, correction tape, instant photos, sticky notes, clipping scraps and postage stamps.", "Noda kopi, klip kertas, selotip koreksi, foto instan, catatan tempel, guntingan kertas, dan perangko.", "Vết cà phê, kẹp giấy, băng xóa, ảnh lấy liền, giấy nhớ, mẩu báo và tem bưu chính."],
    "纸纤维、复印机尘点、颗粒与暗角。": ["紙纖維、影印機塵點、顆粒與暗角。", "Paper fibres, copier dust, grain and a soft vignette.", "Serat kertas, debu mesin fotokopi, butiran, dan bayang tepi lembut.", "Sợi giấy, bụi máy photocopy, hạt nhiễu và viền tối dịu."],
    "横过纸面的暖光和阴影，让纸像被窗边照着。": ["橫過紙面的暖光和陰影，讓紙像被窗邊照著。", "Warm light and shadow raking across the sheet, as if lit from a window.", "Berkas cahaya hangat dan bayangan yang menyapu kertas, seakan diterangi dari jendela.", "Vệt sáng ấm và bóng đổ quét ngang mặt giấy, như được chiếu từ cửa sổ."],
    "主词、重点批注、胶带与拼贴的强调色。默认是复古纸感里的朱砂红。": ["主詞、重點批註、膠帶與拼貼的強調色。預設是復古紙感裡的硃砂紅。", "Accent for main words, marks, tape and collage. Cinnabar red is the retro-paper default.", "Aksen untuk kata utama, coretan, selotip, dan kolase. Merah sinabar adalah bawaan kertas retro.", "Màu nhấn cho từ chính, ghi chú, băng dính và cắt dán. Đỏ chu sa là mặc định của giấy hoài cổ."],
});

const LIST_INDEX = { 'zh-TW': 0, en: 1, in: 2, vi: 3 };

export const normalizeLocale = (locale) => {
    const raw = String(locale ?? '').replace(/_/g, '-').toLowerCase();
    if (raw === 'zh-tw' || raw === 'zh-hk' || raw === 'zh-mo' || raw.includes('hant')) return 'zh-TW';
    if (raw === 'zh-cn' || raw === 'zh' || raw.startsWith('zh-')) return 'zh-CN';
    if (raw === 'in' || raw === 'id' || raw.startsWith('id-')) return 'in';
    if (raw === 'vi' || raw.startsWith('vi-')) return 'vi';
    return 'en';
};

/** Translate a Simplified Chinese source string into the requested Folia locale. */
export const translate = (text, locale) => {
    const key = normalizeLocale(locale);
    if (key === 'zh-CN') return String(text);
    const row = STRINGS[text];
    return row ? row[LIST_INDEX[key]] ?? row[1] ?? String(text) : String(text);
};

/** Fill {name} placeholders in a translated string. */
export const format = (text, locale, values = {}) => translate(text, locale).replace(/\{(\w+)\}/g, (whole, name) =>
    Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : whole);

/** A FoliumLabel object holding all five languages for a source string. */
export const labelOf = (text) => {
    const row = STRINGS[text];
    return {
        'zh-CN': String(text),
        'zh-TW': row?.[0] ?? String(text),
        en: row?.[1] ?? String(text),
        in: row?.[2] ?? row?.[1] ?? String(text),
        vi: row?.[3] ?? row?.[1] ?? String(text),
    };
};
