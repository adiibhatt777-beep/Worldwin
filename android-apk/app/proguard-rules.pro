-optimizationpasses 5
-allowaccessmodification
-repackageclasses 'w'
-flattenpackagehierarchy 'w'
-overloadaggressively
-renamesourcefileattribute SourceFile
-keepattributes Signature

# Strip all Android debug logging from release APK
-assumenosideeffects class android.util.Log {
    public static boolean isLoggable(java.lang.String, int);
    public static int v(...);
    public static int i(...);
    public static int w(...);
    public static int d(...);
    public static int e(...);
}

-keep class com.worldwin.app.MainActivity { *; }
