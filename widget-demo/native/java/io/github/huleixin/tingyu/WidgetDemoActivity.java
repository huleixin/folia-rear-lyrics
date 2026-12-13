package io.github.huleixin.tingyu;

import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.webkit.WebViewAssetLoader;

// A hardware-accelerated 4×2 preview and control page using the same bundle as the MAML theme.
public final class WidgetDemoActivity extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net/";
    private WebView web;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        WebViewAssetLoader assets = new WebViewAssetLoader.Builder()
            .addPathHandler("/assets/desktop-widget/", new WebViewAssetLoader.PathHandler() {
                private final WebViewAssetLoader.AssetsPathHandler delegate =
                    new WebViewAssetLoader.AssetsPathHandler(WidgetDemoActivity.this);
                @Override public WebResourceResponse handle(String path) {
                    return delegate.handle("desktop-widget/" + path);
                }
            }).build();
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.addJavascriptInterface(new Bridge(), "TingyuDesktop");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return assets.shouldInterceptRequest(request.getUrl());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !request.getUrl().toString().startsWith(ORIGIN + "assets/desktop-widget/");
            }
        });
        setContentView(web);
        web.loadUrl(ORIGIN + "assets/desktop-widget/control.html");
    }

    @Override protected void onResume() {
        super.onResume();
        if (web != null) {
            web.onResume();
            web.evaluateJavascript("window.widgetVisibility?.(true)", null);
        }
    }

    @Override protected void onPause() {
        if (web != null) {
            web.evaluateJavascript("window.widgetVisibility?.(false)", null);
            web.onPause();
        }
        super.onPause();
    }

    @Override protected void onDestroy() {
        if (web != null) {
            web.removeJavascriptInterface("TingyuDesktop");
            ((android.view.ViewGroup) web.getParent()).removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    public final class Bridge {
        @JavascriptInterface public String request(String query) {
            if (query == null || query.length() > 2400) return "";
            Uri uri = Uri.parse("content://" + getPackageName() + ".desktop/bridge?" + query);
            try (Cursor cursor = getContentResolver().query(uri, null, null, null, null)) {
                return cursor != null && cursor.moveToFirst() ? cursor.getString(0) : "";
            }
        }

        @JavascriptInterface public void openPlayer() {
            runOnUiThread(() -> startActivity(new Intent(WidgetDemoActivity.this, MainActivity.class)));
        }
    }
}
