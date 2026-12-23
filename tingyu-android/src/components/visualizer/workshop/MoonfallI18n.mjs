/*! Moonfall / 月落星阶 © 2026 KaFuuChino2006 (Zilux2), Folium adapter furry-maimai-fork; TingYu host adaptation 2026-12-22. SPDX-License-Identifier: AGPL-3.0-only. Corresponding source and notices supplied with distribution. */
/**
 * 月落星阶界面文案（zh-CN / zh-TW / en / in / vi）。
 *
 * 键是中文原文；zh-CN 直接使用键本身，其余四语必须非空。缺译时回退英文再回退原文。
 * 注册名、全部设置 label/group/description/options、单位、面板可见文案和错误提示都收在这张表里；
 * 设置与面板只通过 labelOf()/translate() 取字。面板用「字面可见文本扫描」验证 en/in/vi 无中文残留。
 */
export const LOCALES = Object.freeze(['zh-CN', 'zh-TW', 'en', 'in', 'vi']);

export const STRINGS = {
    /* ── 注册、顶部透明卡与面板通用文案 ─────────────────────────────── */
    '月落星阶': { 'zh-TW': '月落星階', en: 'Moonfall', in: 'Moonfall', vi: 'Moonfall' },
    '月落星阶设置': { 'zh-TW': '月落星階設定', en: 'Moonfall settings', in: 'Pengaturan Moonfall', vi: 'Cài đặt Moonfall' },
    '透明背景': { 'zh-TW': '透明背景', en: 'Transparent background', in: 'Latar belakang transparan', vi: 'Nền trong suốt' },
    '透明背景 · 透出 Folia 自己的背景': {
        'zh-TW': '透明背景 · 透出 Folia 自己的背景',
        en: 'Transparent background · show Folia’s own backdrop',
        in: 'Latar belakang transparan · tampilkan latar Folia sendiri',
        vi: 'Nền trong suốt · để lộ nền của chính Folia',
    },
    'FOLIA 专属': { 'zh-TW': 'FOLIA 專屬', en: 'FOLIA EXCLUSIVE', in: 'KHUSUS FOLIA', vi: 'DÀNH RIÊNG CHO FOLIA' },
    '已开启：Folia 背景直接透出': {
        'zh-TW': '已開啟：Folia 背景直接透出',
        en: 'On: Folia’s background shows through directly',
        in: 'Aktif: latar belakang Folia terlihat langsung',
        vi: 'Bật: nền Folia hiện xuyên trực tiếp',
    },
    '已关闭：按完整月落星阶画面显示': {
        'zh-TW': '已關閉：按完整月落星階畫面顯示',
        en: 'Off: full Moonfall scene is shown',
        in: 'Mati: pemandangan Moonfall lengkap ditampilkan',
        vi: 'Tắt: hiển thị toàn cảnh Moonfall đầy đủ',
    },
    '打开后隐藏整屏夜空、月相、阶梯与光浪等背景，只保留歌词、沿线细光与逐字星火，让 Folia 自己的背景直接透出。': {
        'zh-TW': '開啟後隱藏整屏夜空、月相、階梯與光浪等背景，只保留歌詞、沿線細光與逐字星火，讓 Folia 自己的背景直接透出。',
        en: 'Hides the full-screen night sky, moons, staircase and light waves, keeping only the lyric, its fine rail light and per-glyph sparks so Folia’s own background shows through.',
        in: 'Menyembunyikan langit malam, bulan, tangga, dan gelombang cahaya layar penuh; hanya lirik, cahaya rel halus, dan percikan tiap huruf yang tersisa sehingga latar Folia sendiri terlihat.',
        vi: 'Ẩn toàn bộ bầu trời đêm, mặt trăng, bậc thang và sóng sáng; chỉ giữ lời hát, ánh sáng ray mảnh và tia lửa từng chữ để lộ nền của chính Folia.',
    },
    '恢复默认': { 'zh-TW': '恢復預設', en: 'Reset to defaults', in: 'Kembalikan bawaan', vi: 'Khôi phục mặc định' },
    '只重置月落星阶的参数，不影响其他模组与 Folia 设置。': {
        'zh-TW': '只重置月落星階的參數，不影響其他模組與 Folia 設定。',
        en: 'Only resets Moonfall’s own parameters; other mods and Folia settings are untouched.',
        in: 'Hanya mengatur ulang parameter Moonfall; mod lain dan pengaturan Folia tidak tersentuh.',
        vi: 'Chỉ đặt lại các tham số của Moonfall; không ảnh hưởng đến mod khác hay cài đặt Folia.',
    },
    '无法保存设置，请重试。': {
        'zh-TW': '無法儲存設定，請重試。',
        en: 'Could not save settings. Please try again.',
        in: 'Gagal menyimpan pengaturan. Silakan coba lagi.',
        vi: 'Không thể lưu cài đặt. Vui lòng thử lại.',
    },
    '月落星阶渲染失败，暂时无法显示。': {
        'zh-TW': '月落星階渲染失敗，暫時無法顯示。',
        en: 'Moonfall failed to render and cannot be shown right now.',
        in: 'Moonfall gagal dirender dan untuk sementara tidak dapat ditampilkan.',
        vi: 'Moonfall không thể kết xuất và tạm thời chưa hiển thị được.',
    },

    /* ── 六个页签 ───────────────────────────────────────────────── */
    '镜头': { 'zh-TW': '鏡頭', en: 'Camera', in: 'Kamera', vi: 'Máy quay' },
    '歌词': { 'zh-TW': '歌詞', en: 'Lyrics', in: 'Lirik', vi: 'Lời hát' },
    '阶梯': { 'zh-TW': '階梯', en: 'Staircase', in: 'Tangga', vi: 'Bậc thang' },
    '月相': { 'zh-TW': '月相', en: 'Moons', in: 'Bulan', vi: 'Mặt trăng' },
    '星空': { 'zh-TW': '星空', en: 'Starry sky', in: 'Langit berbintang', vi: 'Bầu trời sao' },
    '星海': { 'zh-TW': '星海', en: 'Star sea', in: 'Laut bintang', vi: 'Biển sao' },

    /* ── 47 个滑杆标签 ────────────────────────────────────────────── */
    '移动速度': { 'zh-TW': '移動速度', en: 'Travel speed', in: 'Kecepatan gerak', vi: 'Tốc độ di chuyển' },
    '镜头旋转': { 'zh-TW': '鏡頭旋轉', en: 'Camera roll', in: 'Putaran kamera', vi: 'Xoay máy quay' },
    '镜头远近': { 'zh-TW': '鏡頭遠近', en: 'Camera distance', in: 'Jarak kamera', vi: 'Khoảng cách máy quay' },
    '俯视偏角': { 'zh-TW': '俯視偏角', en: 'Downward tilt', in: 'Kemiringan pandang', vi: 'Góc nghiêng nhìn xuống' },
    '绕轴半径': { 'zh-TW': '繞軸半徑', en: 'Orbit radius', in: 'Radius orbit sumbu', vi: 'Bán kính quanh trục' },
    '绕轴速度': { 'zh-TW': '繞軸速度', en: 'Orbit speed', in: 'Kecepatan orbit sumbu', vi: 'Tốc độ quay quanh trục' },
    '左右摇摆': { 'zh-TW': '左右搖擺', en: 'Side sway', in: 'Goyang kiri-kanan', vi: 'Đung đưa ngang' },
    '侧倾起伏': { 'zh-TW': '側傾起伏', en: 'Roll sway', in: 'Onggok bergelombang', vi: 'Nghiêng lắc lư' },
    '推拉幅度': { 'zh-TW': '推拉幅度', en: 'Dolly breathing', in: 'Napas dolly', vi: 'Đẩy kéo nhịp thở' },
    '阶梯旋转': { 'zh-TW': '階梯旋轉', en: 'Stair rotation', in: 'Rotasi tangga', vi: 'Xoay bậc thang' },
    '阶梯起伏': { 'zh-TW': '階梯起伏', en: 'Stair undulation', in: 'Naik-turun tangga', vi: 'Nhấp nhô bậc thang' },
    '阶梯宽度': { 'zh-TW': '階梯寬度', en: 'Stair width', in: 'Lebar tangga', vi: 'Độ rộng bậc thang' },
    '波浪速度': { 'zh-TW': '波浪速度', en: 'Wave speed', in: 'Kecepatan gelombang', vi: 'Tốc độ sóng' },
    '波峰亮度': { 'zh-TW': '波峰亮度', en: 'Crest brightness', in: 'Kecerahan puncak', vi: 'Độ sáng đỉnh sóng' },
    '光带宽度': { 'zh-TW': '光帶寬度', en: 'Light band width', in: 'Lebar pita cahaya', vi: 'Độ rộng dải sáng' },
    '波峰间距': { 'zh-TW': '波峰間距', en: 'Wave spacing', in: 'Jarak puncak gelombang', vi: 'Khoảng cách đỉnh sóng' },
    '阶梯底光': { 'zh-TW': '階梯底光', en: 'Stair base glow', in: 'Cahaya dasar tangga', vi: 'Ánh sáng nền bậc thang' },
    '金线粗细': { 'zh-TW': '金線粗細', en: 'Gold line thickness', in: 'Ketebalan garis emas', vi: 'Độ dày đường vàng' },
    '交织光丝': { 'zh-TW': '交織光絲', en: 'Interwoven filaments', in: 'Serat cahaya terjalin', vi: 'Sợi sáng đan xen' },
    '沿线流光': { 'zh-TW': '沿線流光', en: 'Running lights', in: 'Cahaya berjalan', vi: 'Ánh sáng chạy dọc' },
    '流光速度': { 'zh-TW': '流光速度', en: 'Runner speed', in: 'Kecepatan cahaya berjalan', vi: 'Tốc độ ánh sáng chạy' },
    '歌词大小': { 'zh-TW': '歌詞大小', en: 'Lyric size', in: 'Ukuran lirik', vi: 'Cỡ lời hát' },
    '字距': { 'zh-TW': '字距', en: 'Letter spacing', in: 'Jarak huruf', vi: 'Khoảng cách chữ' },
    '距内沿': { 'zh-TW': '距內沿', en: 'Inset from rim', in: 'Jarak dari tepi', vi: 'Cách mép trong' },
    '弧线跨度': { 'zh-TW': '弧線跨度', en: 'Arc span', in: 'Bentang busur', vi: 'Độ trải cung' },
    '唱词辉光': { 'zh-TW': '唱詞輝光', en: 'Sung-word glow', in: 'Pendar kata dinyanyikan', vi: 'Ánh tỏa chữ hát' },
    '文字衬光': { 'zh-TW': '文字襯光', en: 'Text backing glow', in: 'Cahaya latar teks', vi: 'Ánh nền chữ' },
    '沿环滑行幅度': { 'zh-TW': '沿環滑行幅度', en: 'Slide along ring', in: 'Geser sepanjang lingkar', vi: 'Trượt dọc vòng' },
    '滑入时间': { 'zh-TW': '滑入時間', en: 'Slide-in time', in: 'Waktu geser masuk', vi: 'Thời gian trượt vào' },
    '滑出时间': { 'zh-TW': '滑出時間', en: 'Slide-out time', in: 'Waktu geser keluar', vi: 'Thời gian trượt ra' },
    '主月亮大小': { 'zh-TW': '主月亮大小', en: 'Main moon size', in: 'Ukuran bulan utama', vi: 'Cỡ mặt trăng chính' },
    '公转半径': { 'zh-TW': '公轉半徑', en: 'Orbit radius', in: 'Radius orbit', vi: 'Bán kính quỹ đạo' },
    '初始月相': { 'zh-TW': '初始月相', en: 'Starting phase', in: 'Fase awal', vi: 'Pha ban đầu' },
    '月相变化速度': { 'zh-TW': '月相變化速度', en: 'Moon phase speed', in: 'Kecepatan fase bulan', vi: 'Tốc độ đổi pha' },
    '月亮公转速度': { 'zh-TW': '月亮公轉速度', en: 'Moon orbit speed', in: 'Kecepatan orbit bulan', vi: 'Tốc độ quỹ đạo trăng' },
    '月晕亮度': { 'zh-TW': '月暈亮度', en: 'Moon halo brightness', in: 'Kecerahan halo bulan', vi: 'Độ sáng quầng trăng' },
    '小月相大小': { 'zh-TW': '小月相大小', en: 'Small moon size', in: 'Ukuran bulan kecil', vi: 'Cỡ trăng nhỏ' },
    '小月相变化速度': { 'zh-TW': '小月相變化速度', en: 'Small moon speed', in: 'Kecepatan bulan kecil', vi: 'Tốc độ trăng nhỏ' },
    '星空密度': { 'zh-TW': '星空密度', en: 'Star density', in: 'Kepadatan bintang', vi: 'Mật độ sao' },
    '星尘密度': { 'zh-TW': '星塵密度', en: 'Stardust density', in: 'Kepadatan debu bintang', vi: 'Mật độ bụi sao' },
    '整体辉光': { 'zh-TW': '整體輝光', en: 'Overall bloom', in: 'Pendar keseluruhan', vi: 'Ánh tỏa tổng thể' },
    '背景亮度': { 'zh-TW': '背景亮度', en: 'Background brightness', in: 'Kecerahan latar', vi: 'Độ sáng nền' },
    '极光帷幕': { 'zh-TW': '極光帷幕', en: 'Aurora veil', in: 'Tirai aurora', vi: 'Màn cực quang' },
    '星盘亮度': { 'zh-TW': '星盤亮度', en: 'Astrolabe brightness', in: 'Kecerahan astrolab', vi: 'Độ sáng đĩa tinh tú' },
    '光环强度': { 'zh-TW': '光環強度', en: 'Halo strength', in: 'Kekuatan halo', vi: 'Cường độ quầng' },
    '逐字星火': { 'zh-TW': '逐字星火', en: 'Per-glyph sparks', in: 'Percikan per huruf', vi: 'Tia lửa từng chữ' },
    '低频律动': { 'zh-TW': '低頻律動', en: 'Bass pulse', in: 'Denyut bass', vi: 'Nhịp bass' },

    /* ── 21 个枚举项与选项 ───────────────────────────────────────── */
    '渲染质量': { 'zh-TW': '渲染質量', en: 'Render quality', in: 'Kualitas render', vi: 'Chất lượng kết xuất' },
    '省电': { 'zh-TW': '省電', en: 'Power saver', in: 'Hemat daya', vi: 'Tiết kiệm năng lượng' },
    '均衡': { 'zh-TW': '均衡', en: 'Balanced', in: 'Seimbang', vi: 'Cân bằng' },
    '精细': { 'zh-TW': '精細', en: 'Fine', in: 'Halus', vi: 'Tinh tế' },
    '镜头模式': { 'zh-TW': '鏡頭模式', en: 'Camera mode', in: 'Mode kamera', vi: 'Chế độ máy quay' },
    '平稳移动': { 'zh-TW': '平穩移動', en: 'Steady travel', in: 'Gerak stabil', vi: 'Di chuyển êm' },
    '固定镜头': { 'zh-TW': '固定鏡頭', en: 'Locked camera', in: 'Kamera tetap', vi: 'Máy quay cố định' },
    '自由运镜': { 'zh-TW': '自由運鏡', en: 'Free camera', in: 'Kamera bebas', vi: 'Máy quay tự do' },
    '移动方向': { 'zh-TW': '移動方向', en: 'Travel direction', in: 'Arah gerak', vi: 'Hướng di chuyển' },
    '向前推进': { 'zh-TW': '向前推進', en: 'Push forward', in: 'Maju ke depan', vi: 'Tiến về trước' },
    '向后拉远': { 'zh-TW': '向後拉遠', en: 'Pull back', in: 'Mundur menjauh', vi: 'Lùi ra xa' },
    '开场穿入': { 'zh-TW': '開場穿入', en: 'Opening fly-in', in: 'Terbang masuk pembuka', vi: 'Bay vào mở đầu' },
    '关闭': { 'zh-TW': '關閉', en: 'Off', in: 'Mati', vi: 'Tắt' },
    '开启': { 'zh-TW': '開啟', en: 'On', in: 'Aktif', vi: 'Bật' },
    '显示歌词': { 'zh-TW': '顯示歌詞', en: 'Show lyrics', in: 'Tampilkan lirik', vi: 'Hiện lời hát' },
    '星海光影': { 'zh-TW': '星海光影', en: 'Star ocean', in: 'Laut bintang', vi: 'Biển sao ánh sáng' },
    '换句光环': { 'zh-TW': '換句光環', en: 'Line-change halo', in: 'Halo pergantian baris', vi: 'Quầng đổi câu' },
    '中心星盘': { 'zh-TW': '中心星盤', en: 'Centre astrolabe', in: 'Astrolab tengah', vi: 'Đĩa tinh tú trung tâm' },
    '光浪方向': { 'zh-TW': '光浪方向', en: 'Wave direction', in: 'Arah gelombang', vi: 'Hướng sóng sáng' },
    '向下': { 'zh-TW': '向下', en: 'Downward', in: 'Ke bawah', vi: 'Xuống dưới' },
    '向上': { 'zh-TW': '向上', en: 'Upward', in: 'Ke atas', vi: 'Lên trên' },
    '主月亮': { 'zh-TW': '主月亮', en: 'Main moon', in: 'Bulan utama', vi: 'Mặt trăng chính' },
    '月亮星轨': { 'zh-TW': '月亮星軌', en: 'Moon tracks', in: 'Jalur bulan', vi: 'Quỹ đạo trăng' },
    '外圈小月相': { 'zh-TW': '外圈小月相', en: 'Outer moons', in: 'Bulan luar', vi: 'Trăng vòng ngoài' },
    '配色方式': { 'zh-TW': '配色方式', en: 'Colour source', in: 'Sumber warna', vi: 'Nguồn màu' },
    '固定配色': { 'zh-TW': '固定配色', en: 'Fixed palette', in: 'Palet tetap', vi: 'Bảng màu cố định' },
    '跟随封面': { 'zh-TW': '跟隨封面', en: 'Follow cover art', in: 'Ikuti sampul', vi: 'Theo ảnh bìa' },
    '场景配色': { 'zh-TW': '場景配色', en: 'Scene palette', in: 'Palet pemandangan', vi: 'Bảng màu cảnh' },
    '月金': { 'zh-TW': '月金', en: 'Moon gold', in: 'Emas bulan', vi: 'Vàng trăng' },
    '冰蓝': { 'zh-TW': '冰藍', en: 'Ice blue', in: 'Biru es', vi: 'Xanh băng' },
    '蔷薇': { 'zh-TW': '薔薇', en: 'Rose', in: 'Mawar', vi: 'Hồng tường vi' },
    '翡翠': { 'zh-TW': '翡翠', en: 'Jade', in: 'Giok', vi: 'Ngọc lục bảo' },
    '歌词沿边位置': { 'zh-TW': '歌詞沿邊位置', en: 'Lyric arc side', in: 'Sisi busur lirik', vi: 'Vị trí cung lời hát' },
    '自动选弧': { 'zh-TW': '自動選弧', en: 'Auto arc', in: 'Busur otomatis', vi: 'Cung tự động' },
    '上弧': { 'zh-TW': '上弧', en: 'Upper arc', in: 'Busur atas', vi: 'Cung trên' },
    '下弧': { 'zh-TW': '下弧', en: 'Lower arc', in: 'Busur bawah', vi: 'Cung dưới' },
    '备用字体': { 'zh-TW': '備用字體', en: 'Fallback typeface', in: 'Huruf cadangan', vi: 'Kiểu chữ dự phòng' },
    '宋体': { 'zh-TW': '宋體', en: 'Songti serif', in: 'Songti (serif)', vi: 'Tống thể (chân)' },
    '黑体': { 'zh-TW': '黑體', en: 'Heiti sans', in: 'Heiti (sans)', vi: 'Hắc thể (không chân)' },
    '楷体': { 'zh-TW': '楷體', en: 'Kaiti script', in: 'Kaiti (skrip)', vi: 'Khải thể (bút)' },
    '歌词颜色': { 'zh-TW': '歌詞顏色', en: 'Lyric colour', in: 'Warna lirik', vi: 'Màu lời hát' },
    '月白': { 'zh-TW': '月白', en: 'Moon white', in: 'Putih bulan', vi: 'Trắng trăng' },
    '雾紫': { 'zh-TW': '霧紫', en: 'Mist violet', in: 'Ungu kabut', vi: 'Tím sương' },
    '珊瑚': { 'zh-TW': '珊瑚', en: 'Coral', in: 'Koral', vi: 'San hô' },
    '跟随场景': { 'zh-TW': '跟隨場景', en: 'Follow scene', in: 'Ikuti pemandangan', vi: 'Theo cảnh' },
    '唱词光浪': { 'zh-TW': '唱詞光浪', en: 'Sung-wave light', in: 'Gelombang cahaya lirik', vi: 'Sóng sáng lời hát' },
    '双线扶手': { 'zh-TW': '雙線扶手', en: 'Twin rails', in: 'Dua rel', vi: 'Tay vịn đôi' },
    '边角星盘': { 'zh-TW': '邊角星盤', en: 'Corner astrolabes', in: 'Astrolab sudut', vi: 'Đĩa tinh tú góc' },
    '星座连线': { 'zh-TW': '星座連線', en: 'Constellations', in: 'Garis rasi bintang', vi: 'Nối chòm sao' },

    /* ── 分组标题 ────────────────────────────────────────────────── */
    '视角': { 'zh-TW': '視角', en: 'View', in: 'Sudut pandang', vi: 'Góc nhìn' },
    '沿轴移动': { 'zh-TW': '沿軸移動', en: 'Along the axis', in: 'Sepanjang sumbu', vi: 'Dọc theo trục' },
    '沿弧排字': { 'zh-TW': '沿弧排字', en: 'Arc typography', in: 'Tata huruf busur', vi: 'Xếp chữ theo cung' },
    '沿环换句': { 'zh-TW': '沿環換句', en: 'Ring transitions', in: 'Transisi lingkar', vi: 'Chuyển câu theo vòng' },
    '文字光影': { 'zh-TW': '文字光影', en: 'Light & shadow', in: 'Cahaya & bayang', vi: 'Sáng tối chữ' },
    '螺旋阶梯': { 'zh-TW': '螺旋階梯', en: 'Spiral stairs', in: 'Tangga spiral', vi: 'Cầu thang xoắn ốc' },
    '光浪': { 'zh-TW': '光浪', en: 'Light waves', in: 'Gelombang cahaya', vi: 'Sóng sáng' },
    '线条': { 'zh-TW': '線條', en: 'Lines', in: 'Garis', vi: 'Đường nét' },
    '主月亮光影': { 'zh-TW': '主月亮光影', en: 'Main moon light', in: 'Cahaya bulan utama', vi: 'Sáng tối mặt trăng chính' },
    '外圈月相': { 'zh-TW': '外圈月相', en: 'Outer moon phases', in: 'Fase bulan luar', vi: 'Pha trăng vòng ngoài' },
    '夜空与辉光': { 'zh-TW': '夜空與輝光', en: 'Night sky & glow', in: 'Langit malam & pendar', vi: 'Bầu đêm & ánh tỏa' },
    '换句涟漪': { 'zh-TW': '換句漣漪', en: 'Line-change ripples', in: 'Riak pergantian baris', vi: 'Gợn sóng đổi câu' },
    '深空星盘': { 'zh-TW': '深空星盤', en: 'Deep-space astrolabe', in: 'Astrolab luar angkasa', vi: 'Đĩa tinh tú vũ trụ sâu' },
    '极光与律动': { 'zh-TW': '極光與律動', en: 'Aurora & pulse', in: 'Aurora & denyut', vi: 'Cực quang & nhịp điệu' },

    /* ── 上游提示与 Folia 补充说明 ───────────────────────────────── */
    '沿中轴匀速向前，关闭摇摆和侧倾。容易晕动时可选固定镜头。': {
        'zh-TW': '沿中軸勻速向前，關閉搖擺和側傾。容易暈動時可選固定鏡頭。',
        en: 'Move steadily forward along the axis with sway and roll off. Pick Locked camera if motion makes you dizzy.',
        in: 'Maju stabil di sepanjang sumbu tanpa goyangan dan onggokan. Pilih Kamera tetap bila gerakan membuat pusing.',
        vi: 'Tiến đều dọc trục, tắt đung đưa và nghiêng. Chọn Máy quay cố định nếu dễ bị chóng mặt.',
    },
    '镜头保持静止。要让阶梯也停止转动，请将阶梯旋转调到 0。': {
        'zh-TW': '鏡頭保持靜止。要讓階梯也停止轉動，請將階梯旋轉調到 0。',
        en: 'The camera stays still. To stop the staircase turning too, set Stair rotation to 0.',
        in: 'Kamera diam. Agar tangga juga berhenti berputar, atur Rotasi tangga ke 0.',
        vi: 'Máy quay đứng yên. Để bậc thang ngừng xoay, đặt Xoay bậc thang về 0.',
    },
    '可独立调节绕轴、摇摆与推拉。将幅度调到 0 即可关闭对应动作。': {
        'zh-TW': '可獨立調節繞軸、搖擺與推拉。將幅度調到 0 即可關閉對應動作。',
        en: 'Tune orbit, sway and dolly breathing independently. Set an amount to 0 to turn that motion off.',
        in: 'Atur orbit, goyangan, dan napas dolly secara terpisah. Atur besaran ke 0 untuk mematikan gerak itu.',
        vi: 'Điều chỉnh quay quanh trục, đung đưa và đẩy kéo độc lập. Đặt biên độ về 0 để tắt chuyển động đó.',
    },
    '优先使用 Folia 当前主题的完整字体栈；仅当宿主字体栈为空时，才使用这里选择的备用字族。': {
        'zh-TW': '優先使用 Folia 目前主題的完整字體堆疊；僅當宿主字體堆疊為空時，才使用這裡選擇的備用字族。',
        en: 'Uses Folia’s full theme font stack first; the fallback typeface here is only used when the host stack is empty.',
        in: 'Mendahulukan tumpukan font lengkap tema Folia saat ini; huruf cadangan di sini hanya dipakai bila tumpukan host kosong.',
        vi: 'Ưu tiên toàn bộ ngăn xếp phông chữ của giao diện Folia hiện tại; kiểu chữ dự phòng ở đây chỉ dùng khi ngăn xếp máy chủ trống.',
    },
    '跟随封面且取到封面色时，歌词色从封面取色；固定配色或无可用封面时按这里选择的颜色。': {
        'zh-TW': '跟隨封面且取到封面色時，歌詞色從封面取色；固定配色或無可用封面時按這裡選擇的顏色。',
        en: 'With cover colours available in Follow cover art mode, lyric colour comes from the cover; otherwise the colour chosen here applies.',
        in: 'Bila warna sampul tersedia dalam mode Ikuti sampul, warna lirik diambil dari sampul; selain itu warna yang dipilih di sini yang berlaku.',
        vi: 'Khi có màu bìa ở chế độ Theo ảnh bìa, màu lời hát lấy từ bìa; nếu không, dùng màu bạn chọn ở đây.',
    },
    '星空、阶梯、月相和歌词随歌曲封面一起换色。没有可用封面时使用固定配色。': {
        'zh-TW': '星空、階梯、月相和歌詞隨歌曲封面一起換色。沒有可用封面時使用固定配色。',
        en: 'Stars, staircase, moons and lyrics recolour with the cover art. A fixed palette is used when no cover colours are available.',
        in: 'Bintang, tangga, bulan, dan lirik ikut berubah warna mengikuti sampul. Palet tetap dipakai bila warna sampul tidak tersedia.',
        vi: 'Bầu sao, bậc thang, mặt trăng và lời hát đổi màu theo ảnh bìa. Dùng bảng màu cố định khi không có màu bìa.',
    },
    '点选任一色板会切回固定配色；跟随封面时色板仅作为无封面兜底。': {
        'zh-TW': '點選任一色板會切回固定配色；跟隨封面時色板僅作為無封面兜底。',
        en: 'Pick any swatch to switch back to a fixed palette; while following cover art, the palette only serves as the no-cover fallback.',
        in: 'Pilih swatch mana pun untuk kembali ke palet tetap; saat mengikuti sampul, palet hanya menjadi cadangan tanpa sampul.',
        vi: 'Chọn bất kỳ bảng màu nào để quay lại màu cố định; khi theo ảnh bìa, bảng màu chỉ dùng dự phòng khi không có bìa.',
    },
    '选择镜头运动方式；固定镜头下沿轴移动与开场穿入不生效。': {
        'zh-TW': '選擇鏡頭運動方式；固定鏡頭下沿軸移動與開場穿入不生效。',
        en: 'Choose how the camera moves; travel along the axis and opening fly-in do not apply to a locked camera.',
        in: 'Pilih cara kamera bergerak; gerak sepanjang sumbu dan terbang masuk pembuka tidak berlaku untuk kamera tetap.',
        vi: 'Chọn cách máy quay di chuyển; di chuyển dọc trục và bay vào mở đầu không áp dụng khi cố định máy quay.',
    },

    /* ── 单位（随数字显示） ──────────────────────────────────────── */
    '%': { 'zh-TW': '%', en: '%', in: '%', vi: '%' },
    '°': { 'zh-TW': '°', en: '°', in: '°', vi: '°' },
    '°/秒': { 'zh-TW': '°/秒', en: '°/s', in: '°/dtk', vi: '°/giây' },
    ' ms': { 'zh-TW': ' ms', en: ' ms', in: ' ms', vi: ' ms' },
};

export const normalizeLocale = (locale) => {
    const raw = String(locale ?? '').replace(/_/g, '-').toLowerCase();
    if (raw === 'zh-tw' || raw === 'zh-hk' || raw === 'zh-mo' || raw.includes('hant')) return 'zh-TW';
    if (raw === 'zh-cn' || raw === 'zh' || raw.startsWith('zh-')) return 'zh-CN';
    if (raw === 'in' || raw === 'id' || raw.startsWith('id-')) return 'in';
    if (raw === 'vi' || raw.startsWith('vi-')) return 'vi';
    if (raw === 'en' || raw.startsWith('en-')) return 'en';
    return 'en';
};

export const translate = (text, locale) => {
    const key = normalizeLocale(locale);
    const source = String(text);
    if (key === 'zh-CN') return source;
    const entry = STRINGS[source];
    return entry?.[key] ?? entry?.en ?? source;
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
