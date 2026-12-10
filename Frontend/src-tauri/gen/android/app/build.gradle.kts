import java.util.Properties
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("rust")
}

val tauriProperties = Properties().apply {
    val propFile = file("tauri.properties")
    if (propFile.exists()) {
        propFile.inputStream().use { load(it) }
    }
}

/*
 * Firma del APK de release (Fase 5 de PLAN_TAURI.md). Las claves nunca se versionan:
 *  - En GitHub Actions: variables de entorno ANDROID_KEYSTORE_PATH, ANDROID_KEYSTORE_PASSWORD,
 *    ANDROID_KEY_ALIAS y ANDROID_KEY_PASSWORD (cargadas desde los secretos del entorno `produccion`).
 *  - En el PC: gen/android/keystore.properties (ignorado por git) con storeFile, storePassword,
 *    keyAlias y keyPassword.
 * Sin ninguna de las dos, el APK de release se genera sin firmar (Android no lo instala).
 */
val firmaRelease: Map<String, String>? = run {
    val desdeEntorno = System.getenv("ANDROID_KEYSTORE_PATH")
    if (!desdeEntorno.isNullOrBlank()) {
        mapOf(
            "storeFile" to desdeEntorno,
            "storePassword" to System.getenv("ANDROID_KEYSTORE_PASSWORD").orEmpty(),
            "keyAlias" to System.getenv("ANDROID_KEY_ALIAS").orEmpty(),
            "keyPassword" to System.getenv("ANDROID_KEY_PASSWORD").orEmpty(),
        )
    } else {
        val archivo = rootProject.file("keystore.properties")
        if (!archivo.exists()) {
            null
        } else {
            val propiedades = Properties().apply { archivo.inputStream().use { load(it) } }
            listOf("storeFile", "storePassword", "keyAlias", "keyPassword")
                .associateWith { propiedades.getProperty(it).orEmpty() }
        }
    }
}

android {
    signingConfigs {
        if (firmaRelease != null) {
            create("release") {
                storeFile = rootProject.file(firmaRelease.getValue("storeFile"))
                storePassword = firmaRelease.getValue("storePassword")
                keyAlias = firmaRelease.getValue("keyAlias")
                keyPassword = firmaRelease.getValue("keyPassword")
            }
        }
    }
    compileSdk = 37
    namespace = "com.cigarreriajj.app"
    defaultConfig {
        manifestPlaceholders["usesCleartextTraffic"] = "false"
        applicationId = "com.cigarreriajj.app"
        minSdk = 24
        targetSdk = 37
        versionCode = tauriProperties.getProperty("tauri.android.versionCode", "1").toInt()
        versionName = tauriProperties.getProperty("tauri.android.versionName", "1.0")
    }
    buildTypes {
        getByName("debug") {
            applicationIdSuffix = ".debug"
            manifestPlaceholders["usesCleartextTraffic"] = "true"
            isDebuggable = true
            isJniDebuggable = true
            isMinifyEnabled = false
            packaging {
                jniLibs.keepDebugSymbols.add("*/arm64-v8a/*.so")
                jniLibs.keepDebugSymbols.add("*/armeabi-v7a/*.so")
                jniLibs.keepDebugSymbols.add("*/x86/*.so")
                jniLibs.keepDebugSymbols.add("*/x86_64/*.so")
            }
        }
        getByName("release") {
            if (firmaRelease != null) {
                signingConfig = signingConfigs.getByName("release")
            }
            optimization {
               enable = true
            }
            proguardFiles(
                *fileTree(".") {
                  include("**/*.pro")
                  exclude("build/**")
                }.files.toTypedArray()
            )
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_1_8
        targetCompatibility = JavaVersion.VERSION_1_8
    }
    buildFeatures {
        buildConfig = true
    }
}

kotlin {
    compilerOptions {
        jvmTarget = JvmTarget.JVM_1_8
    }
}

rust {
    rootDirRel = "../../../"
}

dependencies {
    implementation("androidx.webkit:webkit:1.14.0")
    implementation("androidx.appcompat:appcompat:1.7.1")
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.lifecycle:lifecycle-process:2.10.0")
    testImplementation("junit:junit:4.13.2")
    androidTestImplementation("androidx.test.ext:junit:1.1.4")
    androidTestImplementation("androidx.test.espresso:espresso-core:3.5.0")
}

apply(from = file("tauri.build.gradle.kts"))
