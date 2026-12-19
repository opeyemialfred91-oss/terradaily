package app.terradaily.mobile;

import android.Manifest;
import android.app.AppOpsManager;
import android.app.usage.NetworkStats;
import android.app.usage.NetworkStatsManager;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.net.ConnectivityManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.Process;
import android.provider.Settings;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(
    name = "DeviceTelemetry",
    permissions = {
        @Permission(
            alias = "activity",
            strings = { Manifest.permission.ACTIVITY_RECOGNITION }
        ),
        @Permission(
            alias = "notifications",
            strings = { "android.permission.POST_NOTIFICATIONS" }
        )
    }
)
public class DeviceTelemetryPlugin extends Plugin {

    private static final String PREFS_NAME = "terra_daily_step_prefs";

    private static class AppUsageAccumulator {
        String packageName;
        String name;
        String category;
        long foregroundMs = 0L;
        int launches = 0;
        double foregroundBytes = 0.0;
        double backgroundBytes = 0.0;
        double wifiBytes = 0.0;
        long[] hourlyMs = new long[24];
        double[] hourlyMobileBytes = new double[24];
        long activeSessionStartMs = -1L;

        AppUsageAccumulator(String packageName, String name, String category) {
            this.packageName = packageName;
            this.name = name;
            this.category = category;
        }
    }

    private boolean hasActivityPermission() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            return true;
        }
        return (
            ContextCompat.checkSelfPermission(
                getContext(),
                Manifest.permission.ACTIVITY_RECOGNITION
            ) == PackageManager.PERMISSION_GRANTED
        );
    }

    private boolean hasUsageAccessPermission() {
        Context ctx = getContext();
        AppOpsManager appOps = (AppOpsManager) ctx.getSystemService(Context.APP_OPS_SERVICE);
        if (appOps == null) return false;
        int mode;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            mode = appOps.unsafeCheckOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                ctx.getPackageName()
            );
        } else {
            mode = appOps.checkOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                ctx.getPackageName()
            );
        }
        return mode == AppOpsManager.MODE_ALLOWED;
    }

    private boolean hasNotificationPermission() {
        if (Build.VERSION.SDK_INT < 33) {
            return true;
        }
        return (
            ContextCompat.checkSelfPermission(
                getContext(),
                "android.permission.POST_NOTIFICATIONS"
            ) == PackageManager.PERMISSION_GRANTED
        );
    }

    private boolean hasLocationPermission() {
        Context ctx = getContext();
        return (
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION) ==
                PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_COARSE_LOCATION) ==
                PackageManager.PERMISSION_GRANTED
        );
    }

    @PluginMethod
    public void getPermissionStatus(PluginCall call) {
        SensorManager sm = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
        boolean hasHwSteps = sm != null && sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null;

        JSObject res = new JSObject();
        res.put("platform", "android");
        res.put("activityRecognition", hasActivityPermission() ? "granted" : "prompt");
        res.put("usageAccess", hasUsageAccessPermission() ? "granted" : "prompt");
        res.put("usageAccessSupported", true);
        res.put("notifications", hasNotificationPermission() ? "granted" : "prompt");
        res.put("location", hasLocationPermission() ? "granted" : "prompt");
        res.put("hardwareStepSensorAvailable", hasHwSteps);
        call.resolve(res);
    }

    @PluginMethod
    public void requestActivityPermission(PluginCall call) {
        if (hasActivityPermission()) {
            JSObject res = new JSObject();
            res.put("granted", true);
            res.put("status", "granted");
            call.resolve(res);
            return;
        }
        requestPermissionForAlias("activity", call, "activityPermissionCallback");
    }

    @PermissionCallback
    private void activityPermissionCallback(PluginCall call) {
        boolean granted =
            hasActivityPermission() || getPermissionState("activity") == PermissionState.GRANTED;
        JSObject res = new JSObject();
        res.put("granted", granted);
        res.put("status", granted ? "granted" : "denied");
        call.resolve(res);
    }

    @PluginMethod
    public void openUsageAccessSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
            intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        } catch (Exception ignored) {
            try {
                Intent fallback = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(fallback);
            } catch (Exception ex) {
                call.reject("Unable to open Android Usage Access settings: " + ex.getMessage());
                return;
            }
        }
        JSObject res = new JSObject();
        res.put("opened", true);
        call.resolve(res);
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject res = new JSObject();
            res.put("opened", true);
            call.resolve(res);
        } catch (Exception ex) {
            call.reject("Unable to open App Settings: " + ex.getMessage());
        }
    }

    @PluginMethod
    public void getDailyStepCounter(PluginCall call) {
        if (!hasActivityPermission()) {
            JSObject res = new JSObject();
            res.put("supported", true);
            res.put("permissionGranted", false);
            res.put("steps", 0);
            call.resolve(res);
            return;
        }

        SensorManager sm = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
        Sensor stepSensor = sm != null ? sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) : null;
        if (sm == null || stepSensor == null) {
            JSObject res = new JSObject();
            res.put("supported", false);
            res.put("permissionGranted", true);
            res.put("steps", 0);
            call.resolve(res);
            return;
        }

        final AtomicBoolean completed = new AtomicBoolean(false);
        final Handler mainHandler = new Handler(Looper.getMainLooper());

        final SensorEventListener[] listenerHolder = new SensorEventListener[1];
        SensorEventListener listener = new SensorEventListener() {
            @Override
            public void onSensorChanged(SensorEvent event) {
                if (event.values == null || event.values.length == 0) return;
                if (!completed.compareAndSet(false, true)) return;
                sm.unregisterListener(this);

                long totalSinceBoot = Math.round(event.values[0]);
                String todayKey = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
                SharedPreferences prefs = getContext()
                    .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                String storedDate = prefs.getString("dateKey", "");
                long baseline = prefs.getLong("baseline", -1L);
                long lastTotal = prefs.getLong("lastTotal", 0L);
                long carryOverSteps = prefs.getLong("carryOverSteps", 0L);

                if (!todayKey.equals(storedDate) || baseline < 0L) {
                    baseline = totalSinceBoot;
                    carryOverSteps = 0L;
                } else if (totalSinceBoot < lastTotal) {
                    // Phone rebooted mid-day: preserve steps already counted before reboot
                    carryOverSteps += Math.max(0L, lastTotal - baseline);
                    baseline = totalSinceBoot;
                }

                long todaySteps = Math.max(0L, (totalSinceBoot - baseline) + carryOverSteps);
                prefs
                    .edit()
                    .putString("dateKey", todayKey)
                    .putLong("baseline", baseline)
                    .putLong("lastTotal", totalSinceBoot)
                    .putLong("carryOverSteps", carryOverSteps)
                    .apply();

                JSObject res = new JSObject();
                res.put("supported", true);
                res.put("permissionGranted", true);
                res.put("steps", todaySteps);
                res.put("source", "android_hardware_step_counter");
                call.resolve(res);
            }

            @Override
            public void onAccuracyChanged(Sensor sensor, int accuracy) {}
        };
        listenerHolder[0] = listener;

        boolean registered = sm.registerListener(
            listener,
            stepSensor,
            SensorManager.SENSOR_DELAY_NORMAL
        );
        if (!registered) {
            JSObject res = new JSObject();
            res.put("supported", false);
            res.put("permissionGranted", true);
            res.put("steps", 0);
            call.resolve(res);
            return;
        }

        mainHandler.postDelayed(
            () -> {
                if (completed.compareAndSet(false, true)) {
                    sm.unregisterListener(listenerHolder[0]);
                    SharedPreferences prefs = getContext()
                        .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                    String todayKey = new SimpleDateFormat("yyyy-MM-dd", Locale.US)
                        .format(new Date());
                    long fallbackSteps = 0L;
                    if (todayKey.equals(prefs.getString("dateKey", ""))) {
                        long baseline = prefs.getLong("baseline", 0L);
                        long lastTotal = prefs.getLong("lastTotal", baseline);
                        long carry = prefs.getLong("carryOverSteps", 0L);
                        fallbackSteps = Math.max(0L, (lastTotal - baseline) + carry);
                    }
                    JSObject res = new JSObject();
                    res.put("supported", true);
                    res.put("permissionGranted", true);
                    res.put("steps", fallbackSteps);
                    res.put("source", "android_hardware_step_counter");
                    call.resolve(res);
                }
            },
            1400L
        );
    }

    @PluginMethod
    public void getDailyAppAndDataUsage(PluginCall call) {
        if (!hasUsageAccessPermission()) {
            JSObject denied = new JSObject();
            denied.put("usageAccessGranted", false);
            denied.put("apps", new JSArray());
            denied.put("totalScreenMinutes", 0);
            denied.put("totalMobileDataMb", 0);
            denied.put("totalWifiDataMb", 0);
            call.resolve(denied);
            return;
        }

        Calendar cal = Calendar.getInstance();
        long endMs = cal.getTimeInMillis();
        cal.set(Calendar.HOUR_OF_DAY, 0);
        cal.set(Calendar.MINUTE, 0);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        long startMs = cal.getTimeInMillis();
        String dateKey = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date(endMs));

        Context ctx = getContext();
        PackageManager pm = ctx.getPackageManager();
        UsageStatsManager usm =
            (UsageStatsManager) ctx.getSystemService(Context.USAGE_STATS_SERVICE);
        NetworkStatsManager nsm =
            (NetworkStatsManager) ctx.getSystemService(Context.NETWORK_STATS_SERVICE);

        Map<String, AppUsageAccumulator> accumMap = new HashMap<>();

        if (usm != null) {
            UsageEvents events = usm.queryEvents(startMs, endMs);
            UsageEvents.Event ev = new UsageEvents.Event();
            while (events != null && events.hasNextEvent()) {
                events.getNextEvent(ev);
                String pkg = ev.getPackageName();
                if (pkg == null || pkg.isEmpty()) continue;
                AppUsageAccumulator acc = getOrCreateAcc(accumMap, pm, pkg);
                int type = ev.getEventType();
                long ts = ev.getTimeStamp();

                if (type == UsageEvents.Event.ACTIVITY_RESUMED) {
                    if (acc.activeSessionStartMs < 0L) {
                        acc.activeSessionStartMs = ts;
                        acc.launches += 1;
                    }
                } else if (
                    type == UsageEvents.Event.ACTIVITY_PAUSED ||
                    type == UsageEvents.Event.ACTIVITY_STOPPED
                ) {
                    if (acc.activeSessionStartMs >= 0L && ts > acc.activeSessionStartMs) {
                        long clampedStart = Math.max(startMs, acc.activeSessionStartMs);
                        addDurationAcrossHours(acc, clampedStart, ts);
                    }
                    acc.activeSessionStartMs = -1L;
                }
            }

            // Close any app still open right now up to endMs
            for (AppUsageAccumulator acc : accumMap.values()) {
                if (acc.activeSessionStartMs >= 0L && endMs > acc.activeSessionStartMs) {
                    long clampedStart = Math.max(startMs, acc.activeSessionStartMs);
                    addDurationAcrossHours(acc, clampedStart, endMs);
                    acc.activeSessionStartMs = -1L;
                }
            }
        }

        if (nsm != null) {
            collectNetworkSummary(
                nsm,
                pm,
                accumMap,
                ConnectivityManager.TYPE_MOBILE,
                startMs,
                endMs,
                true
            );
            collectNetworkSummary(
                nsm,
                pm,
                accumMap,
                ConnectivityManager.TYPE_WIFI,
                startMs,
                endMs,
                false
            );
        }

        long[] totalHourlyMs = new long[24];
        double[] totalHourlyMobileBytes = new double[24];
        long totalScreenMs = 0L;
        double totalMobileBytes = 0.0;
        double totalWifiBytes = 0.0;

        List<AppUsageAccumulator> filtered = new ArrayList<>();
        for (AppUsageAccumulator acc : accumMap.values()) {
            long mins = Math.round(acc.foregroundMs / 60000.0);
            double mobMb = (acc.foregroundBytes + acc.backgroundBytes) / (1024.0 * 1024.0);
            double wifiMb = acc.wifiBytes / (1024.0 * 1024.0);
            if (mins < 1 && mobMb < 0.2 && wifiMb < 0.5) continue;
            filtered.add(acc);
            totalScreenMs += acc.foregroundMs;
            totalMobileBytes += acc.foregroundBytes + acc.backgroundBytes;
            totalWifiBytes += acc.wifiBytes;
            for (int h = 0; h < 24; h++) {
                totalHourlyMs[h] += acc.hourlyMs[h];
                totalHourlyMobileBytes[h] += acc.hourlyMobileBytes[h];
            }
        }

        Collections.sort(
            filtered,
            (a, b) -> {
                int timeCmp = Long.compare(b.foregroundMs, a.foregroundMs);
                if (timeCmp != 0) return timeCmp;
                return Double.compare(
                    b.foregroundBytes + b.backgroundBytes,
                    a.foregroundBytes + a.backgroundBytes
                );
            }
        );

        JSArray appsJson = new JSArray();
        int limit = Math.min(filtered.size(), 60);
        for (int i = 0; i < limit; i++) {
            AppUsageAccumulator acc = filtered.get(i);
            JSObject item = new JSObject();
            item.put("appId", acc.packageName.replace('.', '_'));
            item.put("packageName", acc.packageName);
            item.put("name", acc.name);
            item.put("category", acc.category);
            item.put("screenMinutes", Math.max(0, Math.round(acc.foregroundMs / 60000.0)));
            item.put(
                "foregroundDataMb",
                round1(acc.foregroundBytes / (1024.0 * 1024.0))
            );
            item.put(
                "backgroundDataMb",
                round1(acc.backgroundBytes / (1024.0 * 1024.0))
            );
            item.put("wifiDataMb", round1(acc.wifiBytes / (1024.0 * 1024.0)));
            item.put("launches", acc.launches);

            JSArray hMin = new JSArray();
            JSArray hData = new JSArray();
            for (int h = 0; h < 24; h++) {
                hMin.put(Math.round(acc.hourlyMs[h] / 60000.0));
                hData.put(round1(acc.hourlyMobileBytes[h] / (1024.0 * 1024.0)));
            }
            item.put("hourlyMinutes", hMin);
            item.put("hourlyDataMb", hData);
            appsJson.put(item);
        }

        JSArray totalHMin = new JSArray();
        JSArray totalHData = new JSArray();
        for (int h = 0; h < 24; h++) {
            totalHMin.put(Math.round(totalHourlyMs[h] / 60000.0));
            totalHData.put(round1(totalHourlyMobileBytes[h] / (1024.0 * 1024.0)));
        }

        JSObject out = new JSObject();
        out.put("usageAccessGranted", true);
        out.put("dateKey", dateKey);
        out.put("totalScreenMinutes", Math.min(1440, Math.round(totalScreenMs / 60000.0)));
        out.put("totalMobileDataMb", round1(totalMobileBytes / (1024.0 * 1024.0)));
        out.put("totalWifiDataMb", round1(totalWifiBytes / (1024.0 * 1024.0)));
        out.put("hourlyScreenMinutes", totalHMin);
        out.put("hourlyMobileDataMb", totalHData);
        out.put("apps", appsJson);
        call.resolve(out);
    }

    private void collectNetworkSummary(
        NetworkStatsManager nsm,
        PackageManager pm,
        Map<String, AppUsageAccumulator> accumMap,
        int networkType,
        long startMs,
        long endMs,
        boolean isMobile
    ) {
        try {
            NetworkStats stats = nsm.querySummary(networkType, null, startMs, endMs);
            if (stats == null) return;
            NetworkStats.Bucket bucket = new NetworkStats.Bucket();
            Calendar cal = Calendar.getInstance();
            while (stats.hasNextBucket()) {
                stats.getNextBucket(bucket);
                int uid = bucket.getUid();
                if (uid < 10000) continue; // Skip kernel/root low-level system buckets
                double bytes = (double) (bucket.getRxBytes() + bucket.getTxBytes());
                if (bytes <= 0) continue;

                String[] pkgs = pm.getPackagesForUid(uid);
                if (pkgs == null || pkgs.length == 0) continue;
                String pkg = pkgs[0];
                AppUsageAccumulator acc = getOrCreateAcc(accumMap, pm, pkg);

                if (isMobile) {
                    if (bucket.getState() == NetworkStats.Bucket.STATE_FOREGROUND) {
                        acc.foregroundBytes += bytes;
                    } else {
                        acc.backgroundBytes += bytes;
                    }
                    long midMs = (bucket.getStartTimeStamp() + bucket.getEndTimeStamp()) / 2L;
                    cal.setTimeInMillis(Math.max(startMs, Math.min(endMs, midMs)));
                    int hour = Math.max(0, Math.min(23, cal.get(Calendar.HOUR_OF_DAY)));
                    acc.hourlyMobileBytes[hour] += bytes;
                } else {
                    acc.wifiBytes += bytes;
                }
            }
            stats.close();
        } catch (Exception ignored) {
            // Some OEMs require subscriberId on older Android < 10
        }
    }

    private void addDurationAcrossHours(
        AppUsageAccumulator acc,
        long startMs,
        long endMs
    ) {
        if (endMs <= startMs) return;
        acc.foregroundMs += (endMs - startMs);
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(startMs);
        long cursor = startMs;
        while (cursor < endMs) {
            int hour = Math.max(0, Math.min(23, cal.get(Calendar.HOUR_OF_DAY)));
            cal.set(Calendar.MINUTE, 59);
            cal.set(Calendar.SECOND, 59);
            cal.set(Calendar.MILLISECOND, 999);
            long hourEnd = Math.min(endMs, cal.getTimeInMillis() + 1L);
            acc.hourlyMs[hour] += Math.max(0L, hourEnd - cursor);
            cursor = hourEnd;
            cal.setTimeInMillis(cursor);
        }
    }

    private AppUsageAccumulator getOrCreateAcc(
        Map<String, AppUsageAccumulator> accumMap,
        PackageManager pm,
        String pkg
    ) {
        AppUsageAccumulator existing = accumMap.get(pkg);
        if (existing != null) return existing;

        String label = pkg;
        String category = inferCategory(pkg, null);
        try {
            ApplicationInfo info = pm.getApplicationInfo(pkg, 0);
            CharSequence cs = pm.getApplicationLabel(info);
            if (cs != null && cs.length() > 0) {
                label = cs.toString();
            }
            category = inferCategory(pkg, info);
        } catch (Exception ignored) {}

        AppUsageAccumulator created = new AppUsageAccumulator(pkg, label, category);
        accumMap.put(pkg, created);
        return created;
    }

    private String inferCategory(String pkg, ApplicationInfo info) {
        String lower = pkg.toLowerCase(Locale.US);
        if (
            lower.contains("whatsapp") ||
            lower.contains("telegram") ||
            lower.contains("messenger") ||
            lower.contains("signal") ||
            lower.contains("messages") ||
            lower.contains("discord")
        ) return "Messaging";
        if (
            lower.contains("instagram") ||
            lower.contains("tiktok") ||
            lower.contains("musically") ||
            lower.contains("facebook") ||
            lower.contains("twitter") ||
            lower.contains("reddit") ||
            lower.contains("snapchat") ||
            lower.contains("threads")
        ) return "Social";
        if (
            lower.contains("youtube") ||
            lower.contains("netflix") ||
            lower.contains("spotify") ||
            lower.contains("twitch") ||
            lower.contains("primevideo") ||
            lower.contains("disney") ||
            lower.contains("music")
        ) return "Streaming";
        if (
            lower.contains("maps") ||
            lower.contains("waze") ||
            lower.contains("uber") ||
            lower.contains("bolt")
        ) return "Navigation";
        if (
            lower.contains("strava") ||
            lower.contains("fitness") ||
            lower.contains("health") ||
            lower.contains("terradaily") ||
            lower.contains("nike") ||
            lower.contains("garmin")
        ) return "Fitness";

        if (info != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            switch (info.category) {
                case ApplicationInfo.CATEGORY_GAME:
                    return "Gaming";
                case ApplicationInfo.CATEGORY_AUDIO:
                case ApplicationInfo.CATEGORY_VIDEO:
                    return "Streaming";
                case ApplicationInfo.CATEGORY_SOCIAL:
                    return "Social";
                case ApplicationInfo.CATEGORY_MAPS:
                    return "Navigation";
                case ApplicationInfo.CATEGORY_PRODUCTIVITY:
                    return "Productivity";
                default:
                    break;
            }
        }
        return "Utilities";
    }

    private double round1(double val) {
        return Math.round(val * 10.0) / 10.0;
    }
}
