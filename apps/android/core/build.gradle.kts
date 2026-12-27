plugins {
    alias(libs.plugins.kotlin.jvm)
    alias(libs.plugins.kotlin.serialization)
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}

dependencies {
    api(project(":api"))
    testImplementation(libs.kotlin.test)
    testImplementation(libs.mockwebserver)
    testImplementation(libs.sqlite.jdbc)
}

tasks.test {
    useJUnitPlatform()
}
