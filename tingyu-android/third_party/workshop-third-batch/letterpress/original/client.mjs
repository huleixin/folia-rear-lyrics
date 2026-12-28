// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// mods/letterpress/client.mjs
import { mountLetterpress } from './stage.mjs';

const settings = [
    {
        key: 'fontScale',
        type: 'number',
        label: { 'zh-CN': '字号', 'zh-TW': '字號', en: 'Size', in: 'Ukuran', vi: 'Cỡ chữ' },
        description: { 'zh-CN': '纸页主字的缩放倍数。', 'zh-TW': '紙頁主字的縮放倍數。', en: 'Scale of the paper text.', in: 'Skala teks utama di halaman.', vi: 'Tỉ lệ chữ chính trên trang.' },
        min: 0.7,
        max: 1.6,
        step: 0.05,
        defaultValue: 1,
    },
    {
        key: 'showTranslation',
        type: 'boolean',
        label: { 'zh-CN': '显示翻译', 'zh-TW': '顯示翻譯', en: 'Show translation', in: 'Tampilkan terjemahan', vi: 'Hiện bản dịch' },
        description: { 'zh-CN': '在正文下方显示翻译行。', 'zh-TW': '在內文下方顯示翻譯行。', en: 'Show the translation under the main lyric.', in: 'Tampilkan baris terjemahan di bawah lirik utama.', vi: 'Hiện dòng dịch dưới lời chính.' },
        defaultValue: true,
    },
    {
        key: 'accumulate',
        type: 'boolean',
        label: { 'zh-CN': '累积字模', 'zh-TW': '累積字模', en: 'Keep printed type', in: 'Simpan huruf', vi: 'Giữ con chữ' },
        description: {
            'zh-CN': '换句时不清空上一句的字模，新的字模继续叠加上去。',
            'zh-TW': '換句時不清空上一句的字模，新的字模繼續疊加上去。',
            en: 'Keep the previous line\'s printed type on the paper and keep stacking the next line on top.',
            in: 'Saat ganti baris, blok lama tetap ada dan blok baru menumpuk di atasnya.',
            vi: 'Khi đổi dòng, khối cũ vẫn còn và khối mới chồng lên trên.',
         },
        defaultValue: false,
    },
    {
        key: 'scatter',
        type: 'boolean',
        label: { 'zh-CN': '字模散列', 'zh-TW': '字模雜湊', en: 'Scatter type', in: 'Huruf tersebar', vi: 'Con chữ rải rác' },
        description: {
            'zh-CN': '打开后字模散在纸面字盘格里；关闭时严格落在对应字符上。',
            'zh-TW': '開啟後字模散在紙面字盤格里；關閉時嚴格落在對應字元上。',
            en: 'When on, the type is scattered across the paper tray; when off, each block lands exactly on its character.',
            in: 'Saat aktif, huruf tersebar di baki kertas; saat mati, tiap blok tepat di karakternya.',
            vi: 'Khi bật, con chữ rải rác trên khay giấy; khi tắt, mỗi khối nằm đúng ký tự.',
         },
        defaultValue: false,
    },
];

/** @param {import('../../mods/folium').FoliumClientApi} folium */
export default function activate(folium) {
    folium.registries.visualizers.register({
        id: 'letterpress',
        label: { 'zh-CN': '活字印刷', 'zh-TW': '活字印刷', en: 'Letterpress', in: 'Cetak timah', vi: 'In chữ rời' },
        order: 62,
        mount: (container, ctx) => mountLetterpress(container, ctx, folium),
        settings,
    });
}
