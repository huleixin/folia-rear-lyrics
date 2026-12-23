package io.github.huleixin.tingyu.cast

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import io.github.huleixin.tingyu.MainActivity
import io.github.huleixin.tingyu.R

// A user-initiated LAN-connected-device foreground session; never auto-resumes a prior TV.
class TvCastService : Service() {
    companion object {
        private const val CHANNEL = "tingyu_tv_cast"
        private const val ID = 0x7456
        private const val STOP = "io.github.huleixin.tingyu.cast.STOP"
        private var current: TvCastService? = null
        internal fun refresh(state: TvCastState) {
            current?.let { service ->
                service.getSystemService(NotificationManager::class.java)
                    .notify(ID, service.notification(state))
            }
        }
    }
    override fun onCreate() {
        super.onCreate()
        if (!TvCastController.enabledForBuild()) { stopSelf(); return }
        val manager = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= 26)
            manager.createNotificationChannel(NotificationChannel(CHANNEL, "听屿电视投屏", NotificationManager.IMPORTANCE_LOW))
        val first = notification(TvCastController.state.value)
        if (Build.VERSION.SDK_INT >= 29) startForeground(ID, first, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE)
        else startForeground(ID, first)
        current = this
    }
    private fun notification(state: TvCastState) =
        NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(if (state.name.isNullOrEmpty()) "听屿 · 电视投屏" else "听屿 · ${state.name}")
            .setContentText(if (state.phase == "paused") "已暂停" else "局域网音视频投屏")
            .setOngoing(true).setOnlyAlertOnce(true)
            .setContentIntent(PendingIntent.getActivity(this, ID, Intent(this, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
            .addAction(0, "停止投屏", PendingIntent.getService(this, ID+1, Intent(this, TvCastService::class.java)
                .setAction(STOP), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
            .build()
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (!TvCastController.enabledForBuild()) { stopSelf(); return START_NOT_STICKY }
        if (intent?.action == STOP) TvCastController.stop()
        return START_NOT_STICKY
    }
    override fun onDestroy() {
        if (current === this) current = null
        stopForeground(STOP_FOREGROUND_REMOVE)
        TvCastController.onServiceDestroyed()
        super.onDestroy()
    }
    override fun onBind(intent: Intent?): IBinder? = null
}