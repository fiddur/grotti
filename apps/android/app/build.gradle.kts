import io.github.fiddur.grotti.languages.AndroidTexts
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.compose.compiler)
    alias(libs.plugins.kotlin.serialization)
}

val packageJson = providers.fileContents(rootProject.layout.projectDirectory.file("../../package.json")).asText.get()
val grottiVersion = providers.gradleProperty("grottiVersion")
    .orElse(providers.environmentVariable("GROTTI_VERSION"))
    .orNull
    ?: Regex(""""version":\s*"(\d+\.\d+\.\d+)"""").find(packageJson)!!.groupValues[1]
val (major, minor, patch) = grottiVersion.split(".").map(String::toInt)

android {
    namespace = "io.github.fiddur.grotti"
    compileSdk {
        version = release(37) { minorApiLevel = 2 }
    }

    defaultConfig {
        applicationId = "io.github.fiddur.grotti"
        minSdk = 26
        targetSdk = 36
        versionCode = major * 10_000_000 + minor * 100_000 + patch
        versionName = grottiVersion
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        buildConfigField("String", "PLAIN_HOSTS", "\"\"")
        buildConfigField("boolean", "CHANGES_WITHIN_VERSION", "false")
    }

    signingConfigs {
        create("test") {
            storeFile = file("../test.p12")
            storePassword = "grotti-test"
            keyAlias = "test"
            keyPassword = "grotti-test"
        }
    }

    buildTypes {
        create("develop") {
            initWith(getByName("release"))
            applicationIdSuffix = ".develop"
            signingConfig = signingConfigs.getByName("test")
            buildConfigField("String", "PLAIN_HOSTS", "\"10.0.2.2,localhost\"")
            buildConfigField("boolean", "CHANGES_WITHIN_VERSION", "true")
            matchingFallbacks += "release"
        }
    }
    testBuildType = "develop"

    buildFeatures {
        buildConfig = true
        compose = true
    }

    androidResources {
        generateLocaleConfig = true
    }

    bundle {
        language { enableSplit = false }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    lint {
        warningsAsErrors = true
        disable += setOf("AndroidGradlePluginVersion", "GradleDependency", "NewerVersionAvailable", "OldTargetApi")
    }
}

val androidTexts = tasks.register<AndroidTexts>("androidTexts") {
    val repository = rootDir.resolve("../..")
    languages = repository.resolve("languages")
    api = repository.resolve("openapi.json")
    arguments = rootDir.resolve("arguments.json")
    sources = file("src/main")
}

androidComponents {
    beforeVariants(selector().withBuildType("debug")) { it.enable = false }
    onVariants { it.sources.res?.addGeneratedSourceDirectory(androidTexts, AndroidTexts::folder) }
}

kotlin {
    compilerOptions {
        jvmTarget = JvmTarget.JVM_17
        allWarningsAsErrors = true
    }
}

dependencies {
    implementation(project(":core"))
    implementation(platform(libs.compose.bom))
    implementation(libs.activity.compose)
    implementation(libs.browser)
    implementation(libs.compose.foundation)
    implementation(libs.compose.material3)
    implementation(libs.compose.ui)
    implementation(libs.core.ktx)
    implementation(libs.coroutines.android)
    implementation(libs.exifinterface)
    implementation(libs.lifecycle.compose)
    implementation(libs.lifecycle.viewmodel)
    implementation(libs.navigation.compose)
    implementation(libs.zxing)
    androidTestImplementation(platform(libs.compose.bom))
    androidTestImplementation(libs.compose.test)
    androidTestImplementation(libs.mockwebserver)
    androidTestImplementation(libs.test.ext)
    androidTestImplementation(libs.test.runner)
}
