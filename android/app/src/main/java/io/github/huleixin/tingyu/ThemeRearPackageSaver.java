package io.github.huleixin.tingyu;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.JSObject;
import org.json.JSONObject;
import java.io.*;

/** The user chooses the destination first; only verified theme bytes are written. */
final class ThemeRearPackageSaver {
    private static final java.util.concurrent.ExecutorService IO=java.util.concurrent.Executors.newSingleThreadExecutor(task->{Thread thread=new Thread(task,"theme-package-io");thread.setDaemon(true);return thread;});
    static void execute(Runnable task){IO.execute(task);}
    static Intent destination(String title) {
        return new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/zip")
            .addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE,title);
    }
    static JSObject save(Context context,Uri destination,boolean download,boolean rollback)throws Exception {
        if(destination==null)throw new IOException("未选择保存位置");
        if(download)ThemeRearPackages.download(context);
        JSONObject meta=ThemeRearPackages.exportMeta(context,rollback);
        File verified=ThemeRearPackages.exportFile(context,meta);
        try(InputStream in=new FileInputStream(verified);OutputStream out=context.getContentResolver().openOutputStream(destination,"wt")){
            if(out==null)throw new IOException("无法写入所选位置");
            in.transferTo(out);
        }
        return new JSObject().put("saved",true).put("version",meta.optString("themeVersion")).put("sha256",meta.optString("sha256"));
    }
}
