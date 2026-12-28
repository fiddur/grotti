import io.github.fiddur.grotti.languages.SpokenLanguages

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

val repository = rootDir.resolve("../..")

val spokenLanguages = tasks.register<SpokenLanguages>("spokenLanguages") {
    languages = repository.resolve("languages")
    api = repository.resolve("openapi.json")
    folder = layout.buildDirectory.dir("generated/languages")
}

sourceSets.main {
    kotlin.srcDir(spokenLanguages)
}

dependencies {
    api(project(":api"))
    testImplementation(libs.coroutines.test)
    testImplementation(libs.kotlin.test)
    testImplementation(libs.mockwebserver)
    testImplementation(libs.sqlite.jdbc)
}

tasks.test {
    useJUnitPlatform()
    inputs.dir(repository.resolve("amount-cases"))
    inputs.dir(repository.resolve("merge-cases"))
    systemProperty("repository", repository.path)
}
