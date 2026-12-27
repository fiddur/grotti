plugins {
    alias(libs.plugins.kotlin.jvm)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.openapi.generator)
}

val generated = layout.buildDirectory.dir("generated/openapi")

openApiGenerate {
    generatorName = "kotlin"
    library = "jvm-okhttp4"
    inputSpec = rootDir.resolve("../../openapi.json")
    outputDir = generated
    packageName = "io.github.fiddur.grotti.api"
    typeMappings = mapOf("number" to "kotlin.Double")
    cleanupOutput = true
    configOptions = mapOf(
        "dateLibrary" to "string",
        "enumPropertyNaming" to "UPPERCASE",
        "enumUnknownDefaultCase" to "true",
        "omitGradleWrapper" to "true",
        "serializationLibrary" to "kotlinx_serialization",
        "useCoroutines" to "true",
    )
    globalProperties = mapOf(
        "apis" to "",
        "models" to "",
        "supportingFiles" to "",
        "apiDocs" to "false",
        "apiTests" to "false",
        "modelDocs" to "false",
        "modelTests" to "false",
    )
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

sourceSets.main {
    kotlin.srcDir(tasks.openApiGenerate.map { generated.get().dir("src/main/kotlin") })
}

dependencies {
    api(libs.coroutines.core)
    api(libs.okhttp)
    api(libs.serialization.json)
    testImplementation(libs.kotlin.test)
    testImplementation(libs.mockwebserver)
}

tasks.test {
    useJUnitPlatform()
}
