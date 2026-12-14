import java.lang.reflect.Method;
import java.util.Arrays;
import java.util.zip.ZipFile;
import javax.xml.parsers.DocumentBuilderFactory;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

/** Run on Android with the reference back-screen host APK on the classpath. */
public final class ThemeMamlCommands {
    private final Class<?> varsClass = Class.forName("com.miui.maml.data.Variables");
    private final Class<?> expression = Class.forName("com.miui.maml.data.Expression");
    private final Object vars = varsClass.getConstructor().newInstance();
    private final Method build = expression.getMethod("build", varsClass, String.class);
    private final Method numeric = varsClass.getMethod("put", String.class, double.class);
    private final Method string = varsClass.getMethod("put", String.class, Object.class);
    private final Document manifest;

    private ThemeMamlCommands(String file) throws Exception {
        try (ZipFile zip = new ZipFile(file)) {
            manifest = DocumentBuilderFactory.newInstance().newDocumentBuilder()
                .parse(zip.getInputStream(zip.getEntry("manifest.xml")));
        }
    }

    private void check(String function, int... expected) throws Exception {
        NodeList commands = manifest.getElementsByTagName("WebViewCommand");
        String prefix = "window." + function + " && window." + function + "(";
        int checked = 0;
        for (int i = 0; i < commands.getLength(); i++) {
            String params = ((Element) commands.item(i)).getAttribute("params");
            if (!params.contains(prefix)) continue;
            Object compiled = build.invoke(null, vars, params);
            String js = (String) expression.getMethod("evaluateStr").invoke(compiled);
            if (!js.startsWith(prefix) || !js.endsWith(")")) throw new AssertionError(js);
            String[] args = js.substring(prefix.length(), js.length() - 1).split(",", -1);
            if (args.length != expected.length) throw new AssertionError(js);
            for (int j = 0; j < args.length; j++) {
                if (args[j].isEmpty() || Double.parseDouble(args[j]) != expected[j])
                    throw new AssertionError(js + " expected " + Arrays.toString(expected));
            }
            if (checked++ == 0) System.out.println(js);
        }
        if (checked == 0) throw new AssertionError("Missing " + function);
    }

    private void checkVariable(String name, int expected) throws Exception {
        NodeList declarations = manifest.getElementsByTagName("Var");
        for (int i = 0; i < declarations.getLength(); i++) {
            Element var = (Element) declarations.item(i);
            if (!name.equals(var.getAttribute("name"))) continue;
            Object code = build.invoke(null, vars, var.getAttribute("expression"));
            double value = (Double) expression.getMethod("evaluate").invoke(code);
            if (value != expected) throw new AssertionError(name + "=" + value);
            numeric.invoke(vars, name, value);
            return;
        }
        throw new AssertionError("Missing " + name);
    }

    private void test() throws Exception {
        for (String key : new String[]{"isAodState","aod_displayMode","aod_playing","aod_enabled","webAodReady"})
            numeric.invoke(vars, key, 1d);
        string.invoke(vars, "webAodSong", "track");
        string.invoke(vars, "aod_songId", "track");
        numeric.invoke(vars, "aod_displayState", 3d);
        numeric.invoke(vars, "aod_renderAllowed", 1d);
        check("themeAodState", 1,1,3,0,0,0,0);
        numeric.invoke(vars, "time_sys", 1000000d);
        numeric.invoke(vars, "webEnterAt", 1000d);
        checkVariable("webAodHasFrame", 0);
        checkVariable("webFollow", 0);
        checkVariable("webBoot", 1);
        numeric.invoke(vars, "webAodAck", 1d);
        checkVariable("webAodHasFrame", 1);
        checkVariable("webFollow", 1);
        numeric.invoke(vars, "time_sys", 1030000d);
        checkVariable("webLeaseExpired", 0);
        numeric.invoke(vars, "webDrawPending", 1d);
        numeric.invoke(vars, "webDrawSince", 10000d);
        numeric.invoke(vars, "time", 18000d);
        checkVariable("webLeaseExpired", 1);
        numeric.invoke(vars, "webDrawPending", 0d);
        numeric.invoke(vars, "aod_renderAllowed", 0d);
        numeric.invoke(vars, "aod_displayState", 0d);
        check("themeAodState", 1,1,0,0,0,0,0);
        numeric.invoke(vars, "aod_idle", 1d);
        checkVariable("webIdleRunnable", 1);
        check("themeAodState", 1,0,0,0,0,1,1);
        numeric.invoke(vars, "aod_idle", 0d);
        checkVariable("webIdleRunnable", 0);
        numeric.invoke(vars, "aod_displayState", 4d);
        numeric.invoke(vars, "webHostPaused", 1d);
        check("themeAodState", 1,1,4,0,1,0,0);
        string.invoke(vars, "aod_songId", "next");
        check("themeAodState", 1,0,4,0,0,0,0);
        numeric.invoke(vars, "aod_displayState", 1d);
        check("themeAodState", 1,0,1,0,0,0,0);
        numeric.invoke(vars, "aod_displayMode", 0d);
        check("themeAodState", 0,0,1,0,0,0,0);
        numeric.invoke(vars, "aod_generation", 4d);
        numeric.invoke(vars, "aod_serverElapsedMs", 967920787d);
        numeric.invoke(vars, "aod_positionMs", 99207d);
        numeric.invoke(vars, "time", 200000d);
        numeric.invoke(vars, "webRowAt", 198800d);
        check("themeAodFrame", 4,967920787,99207,1200);
    }

    public static void main(String[] args) throws Exception {
        try {
            new ThemeMamlCommands(args[0]).test();
        } catch (AssertionError failure) {
            System.err.println(failure.getMessage());
            System.exit(1);
        }
    }
}
