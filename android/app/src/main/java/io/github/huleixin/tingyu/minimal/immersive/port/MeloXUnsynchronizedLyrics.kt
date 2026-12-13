package io.github.huleixin.tingyu.minimal.immersive.port

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// SPDX-License-Identifier: GPL-3.0-only
// Ported from lladlam/MeloX-Android 0.7.3, c04f36b9af540806b3bb185b347572e9ca12d87d.
// Tingyu: existing state, permitted system fonts and local artwork; no upstream business services.


@Composable
internal fun MeloXUnsynchronizedLyrics(
    lines: List<LyricLine>,
    modifier: Modifier = Modifier,
    headerInset: Dp = 0.dp,
    footerInset: Dp = 0.dp,
) {
    LazyColumn(
        modifier.fillMaxSize().padding(top = headerInset, bottom = footerInset).clipToBounds(),
        contentPadding = PaddingValues(horizontal = 28.dp, vertical = if (headerInset > 0.dp) 8.dp else 32.dp),
    ) {
        item {
            Text("歌词暂无时间轴 · 可手动滚动", color = Color.White.copy(alpha = .55f),
                fontSize = 14.sp, modifier = Modifier.padding(bottom = 24.dp))
        }
        items(lines) { line ->
            Text(line.text, color = Color.White.copy(alpha = .85f), fontSize = 25.sp,
                lineHeight = 36.sp, modifier = Modifier.padding(bottom = 16.dp))
        }
    }
}
